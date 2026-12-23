from datetime import UTC, datetime
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from app.lib.jobs_scraper.rules import matches_role
from app.lib.scraping.discovery import normalize_job_url, prepare_documents
from app.modules.jobs_scraper.schemas import (
    DEFAULT_JOB_SCRAPER_CONFIG,
    Listing,
    ScanRequest,
)
from app.modules.jobs_scraper.service import scan_jobs


class DiscoveryTest(IsolatedAsyncioTestCase):
    def test_common_role_spellings_and_partial_search_errors(self):
        self.assertTrue(
            matches_role("Mid Full-Stack Developer", "Full Stack Developer")
        )
        self.assertTrue(matches_role("Fullstack Engineer", "Full Stack Engineer"))
        self.assertFalse(matches_role("Full Stack Designer", "Full Stack Engineer"))
        prepared = prepare_documents(
            ScanRequest(
                config=DEFAULT_JOB_SCRAPER_CONFIG,
                discovery="codex",
                failed_sources=["LinkedIn"],
            )
        )
        messages = {i.source: i.message for i in prepared.source_issues}
        self.assertIn("failed", messages["LinkedIn"])
        self.assertIn("No individual", messages["JobStreet"])

    def test_only_individual_jobs_on_the_selected_board(self):
        for url in (
            "https://onlinejobs.ph.example.com/jobseekers/job/developer-123",
            "https://www.onlinejobs.ph/jobseekers/jobsearch",
            "https://www.onlinejobs.ph/jobseekers/job/developer",
            "https://www.onlinejobs.ph/jobseekers/job/a%2fb-123",
            "https://user@www.onlinejobs.ph/jobseekers/job/developer-123",
            "https://ph.jobstreet.com/job/123",
        ):
            self.assertEqual(normalize_job_url(url, "OnlineJobs.ph"), "")

    def test_google_import_deduplicates_and_keeps_the_longer_excerpt(self):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="google",
            search_text=(
                "https://www.linkedin.com/jobs/view/123?tracking=1\nShort\n"
                "https://ph.linkedin.com/jobs/view/developer-123#details\nLonger excerpt\n"
                "https://ph.jobstreet.com/job/123\nDeveloper\n"
                "https://onlinejobs.ph/jobseekers/job/developer-456\nDeveloper\n"
                "https://example.com/job/123\nUnrelated"
            ),
        )
        prepared = prepare_documents(request)
        self.assertEqual(len(prepared.documents), 3)
        self.assertEqual(prepared.documents[0].content, "Longer excerpt")
        self.assertEqual(
            prepared.documents[0].url,
            "https://www.linkedin.com/jobs/view/developer-123",
        )
        self.assertFalse(prepared.source_issues)

    def test_disabled_sources_and_malformed_links(self):
        config = DEFAULT_JOB_SCRAPER_CONFIG.model_copy(update={"sources": ["LinkedIn"]})
        inputs = {
            "config": config,
            "listings": [
                {"url": "https://ph.jobstreet.com/job/123", "content": "Developer"},
                {"url": "https://[broken", "content": "Developer"},
            ],
        }
        prepared = prepare_documents(ScanRequest(discovery="codex", **inputs))
        self.assertFalse(prepared.documents)
        self.assertEqual(
            [issue.source for issue in prepared.source_issues], ["LinkedIn"]
        )
        with self.assertRaises(ValueError):
            prepare_documents(ScanRequest(**inputs))
        with self.assertRaises(ValueError):
            prepare_documents(
                ScanRequest(config=config, discovery="google", search_text="no links")
            )

    async def test_all_extractors_keep_search_snippets_unconfirmed(self):
        facts = {
            "title": "Junior Software Engineer",
            "company": "Example",
            "country": "Philippines",
            "location": "Manila",
            "level": "Junior",
            "work_mode": "Hybrid",
            "posted_text": "1 hour ago",
        }
        listing = {
            "url": "https://ph.jobstreet.com/job/123",
            "content": "Title: Junior Software Engineer\nCompany: Example\n"
            "Location: Manila, Philippines\nHybrid React\nPosted: 1 hour ago",
        }
        now = datetime(2026, 12, 23, 8, tzinfo=UTC)
        with patch(
            "app.modules.jobs_scraper.strategies.extract_cloudflare_json",
            new=AsyncMock(return_value=facts),
        ) as llm:
            for mode in ("rule-based", "agentic", "llm-based"):
                request = ScanRequest(
                    mode=mode,
                    discovery="codex",
                    config=DEFAULT_JOB_SCRAPER_CONFIG,
                    listings=[listing],
                )
                result = await scan_jobs(request, now, evidence=[facts])
                self.assertTrue(result.search_results)
                self.assertFalse(result.jobs)
                self.assertEqual(len(result.source_issues), 3)
            llm.assert_awaited_once()
        full = await scan_jobs(
            ScanRequest(config=DEFAULT_JOB_SCRAPER_CONFIG, listings=[listing]), now
        )
        self.assertFalse(full.search_results)
        self.assertEqual(full.jobs[0].classification, "MATCH")

    async def test_enrichment_keeps_update_dates_distinct_and_fills_missing_facts(self):
        now = datetime(2026, 12, 23, 8, tzinfo=UTC)
        listing = {
            "url": "https://www.onlinejobs.ph/jobseekers/job/test-123",
            "content": "Title: Full Stack Developer\nEmployment type: Full Time\nUpdated: Dec 3, 2026\nRemote-friendly setup. Build with React, Vue.js, Flask and AWS.",
        }
        for mode in ("rule-based", "agentic"):
            request = ScanRequest(
                config=DEFAULT_JOB_SCRAPER_CONFIG,
                mode=mode,
                discovery="codex",
                listings=[listing],
            )
            evidence = [
                {
                    "title": "Full Stack Developer",
                    "postedText": "Dec 3, 2026",
                    "workMode": "",
                    "company": "",
                    "location": "",
                    "country": "",
                    "level": "",
                }
            ]
            self.assertFalse((await scan_jobs(request, now, evidence=evidence)).jobs)
            listing["content"] += "\nPosted: December 23, 2026"
            request = request.model_copy(update={"listings": [Listing(**listing)]})
            job = (await scan_jobs(request, now, evidence=evidence)).jobs[0]
            listing["content"] = listing["content"].split("\nPosted:")[0]
            self.assertEqual(job.work_mode, "Remote")
            self.assertEqual(job.employment_type, "Full Time")
            self.assertEqual(job.listing_updated_date, "2026-12-03")
            self.assertEqual(job.posted_date, "2026-12-23")
            self.assertEqual(job.company, "Unknown")
            self.assertTrue(
                {"React", "Vue.js", "Flask", "AWS"}.issubset(job.matched_skills)
            )

    async def test_linkedin_headline_and_explicit_posting_date(self):
        listing = {
            "url": "https://www.linkedin.com/jobs/view/123",
            "content": "Title: Example hiring Junior Software Engineer in Manila, Philippines | LinkedIn\nPosted: December 23, 2026\nHybrid React",
        }
        result = await scan_jobs(
            ScanRequest(config=DEFAULT_JOB_SCRAPER_CONFIG, listings=[listing]),
            datetime(2026, 12, 23, 8, tzinfo=UTC),
        )
        job = result.jobs[0]
        self.assertEqual(job.title, "Junior Software Engineer")
        self.assertEqual(job.company, "Example")
        self.assertEqual(job.location, "Manila, Philippines")
        self.assertEqual(job.posted_date, "2026-12-23")

    async def test_only_explicit_today_in_manila_including_midnight(self):
        now = datetime.fromisoformat("2026-12-24T00:15:00+08:00")
        labels = [
            "Posted: 2026-12-23",
            "Updated: 2026-12-24",
            "Posted: 10 minutes ago",
            "Posted: 2026-12-23T16:00:00Z",
            "Posted: 2026-12-24T01:00:00+08:00",
            "Posted: December 24, 2026",
            "Posted: 2026-12-23T15:59:59Z",
            "Unknown",
            "Posted: 2026-12-24\nPosted: 2026-11-10",
            "Posted: Updated 2026-12-24",
        ]
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            listings=[
                Listing(
                    url=f"https://ph.jobstreet.com/job/{i}",
                    content=f"Title: Software Engineer\n{label}",
                )
                for i, label in enumerate(labels)
            ],
        )
        result = await scan_jobs(request, now)
        self.assertEqual({job.source_job_id for job in result.jobs}, {"3", "5"})

    async def test_html_and_jsonld_combine_with_agent_failures_without_fetching_links(
        self,
    ):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            failed_sources=["LinkedIn"],
            alert_html=[
                """
            <script type="application/ld+json">{"@type":"JobPosting","url":"https://ph.jobstreet.com/job/23","title":"Software Engineer","datePosted":"2026-12-24"}</script>
            <article><a href="https://www.linkedin.com/jobs/view/42">Software Engineer</a><time itemprop="datePosted" datetime="2026-12-24">Today</time></article>
            <article><a href="https://ph.jobstreet.com/job/44">Software Engineer</a><time datetime="2026-12-24">Updated</time></article>
            """
            ],
            listings=[
                Listing(
                    url="https://ph.jobstreet.com/job/23",
                    content="Title: Software Engineer",
                )
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-24T00:15:00+08:00")
        )
        self.assertEqual({job.source_job_id for job in result.jobs}, {"23", "42"})
