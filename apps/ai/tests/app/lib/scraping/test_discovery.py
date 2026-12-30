from datetime import UTC, datetime
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

from app.lib.jobs_scraper.rules import is_developer_job
from app.lib.scraping.discovery import normalize_job_url, prepare_documents
from app.modules.jobs_scraper.schemas import (
    DEFAULT_JOB_SCRAPER_CONFIG,
    JobScraperConfig,
    Listing,
    ScanRequest,
)
from app.modules.jobs_scraper.service import scan_jobs


class DiscoveryTest(IsolatedAsyncioTestCase):
    def setUp(self):
        self.enterContext(
            patch(
                "app.modules.jobs_scraper.service.read_listing_pages",
                new=AsyncMock(return_value=({}, [])),
            )
        )

    def test_common_role_spellings_and_partial_search_errors(self):
        for title in (
            "Mid Full-Stack Developer",
            "Fullstack Engineer",
            "Senior AI Engineer",
            "Forward Deployed Engineer",
            "Frontend Engineer",
            "Backend Engineer",
            "Programmer",
        ):
            self.assertTrue(is_developer_job(title))
        self.assertFalse(is_developer_job("Business Developer"))
        self.assertFalse(is_developer_job("Technical Recruiter"))
        self.assertFalse(
            is_developer_job(
                "Paid Ads & Performance Marketing Specialist", "We build websites."
            )
        )
        self.assertTrue(is_developer_job("Product Engineer", "Build web applications"))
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

    def test_pasted_and_merged_listings_keep_late_technology_evidence(self):
        url = "https://ph.jobstreet.com/job/123"
        title = "Title: Senior Developer"
        body = "Build software. " * 1500 + "Experience with PostgreSQL."
        for request in [
            ScanRequest(
                config=DEFAULT_JOB_SCRAPER_CONFIG,
                discovery="google",
                search_text=f"{url}\n{title}\n{body}",
            ),
            ScanRequest(
                config=DEFAULT_JOB_SCRAPER_CONFIG,
                discovery="automatic",
                listings=[
                    Listing(url=url, content=title),
                    Listing(url=url, content=body),
                ],
            ),
        ]:
            documents = prepare_documents(request).documents
            self.assertEqual(len(documents), 1)
            self.assertIn("PostgreSQL", documents[0].content)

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

    def test_jobstreet_apply_links_normalize_to_individual_listings(self):
        self.assertEqual(
            normalize_job_url("https://ph.jobstreet.com/job/123/apply/", "JobStreet"),
            "https://ph.jobstreet.com/job/123",
        )
        for url in (
            "https://sg.jobstreet.com/job/123",
            "https://jobstreet.com/job/123",
            "https://other.ph.jobstreet.com/job/123",
            "https://ph.jobstreet.com/job/123/application",
            "https://ph.jobstreet.com/job/123/apply/extra",
            "https://ph.jobstreet.com/job/123/apply-now",
        ):
            self.assertEqual(normalize_job_url(url, "JobStreet"), "")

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
                [lead] = result.jobs
                self.assertIsNone(lead.posted_at)
                self.assertIsNone(lead.posted_date)
                self.assertEqual(lead.classification, "POTENTIAL")
                self.assertEqual(len(result.source_issues), 2)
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
            "content": "Title: Full Stack Developer\nLocation: Cebu\nEmployment type: Full Time\nUpdated: Dec 3, 2026\nRemote-friendly setup. Build with React, Vue.js, Flask and AWS.",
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

    async def test_unverified_locations_survive_and_skills_ignore_preferences(
        self,
    ):
        config = JobScraperConfig.model_validate(
            {
                "sources": ["LinkedIn"],
                "requiredTechnologies": ["PersonalDB"],
                "excludedTechnologies": ["Java"],
                "excludedLevels": ["Senior"],
            }
        )
        self.assertEqual(config.model_dump(), {"sources": ["LinkedIn"]})
        request = ScanRequest(
            config=config,
            discovery="automatic",
            listings=[
                Listing(
                    url=f"https://ph.linkedin.com/jobs/view/{i}",
                    content=f"Title: Senior AI Engineer\nPosted: 2026-12-24\n{location}\nOnsite. Next JS, ReactJS, Node.js, PersonalDB, Java, C++, NoSQL\nSkills: CustomDB; ReactJS",
                )
                for i, location in enumerate(
                    [
                        "Location: Taguig",
                        "Country: Canada",
                        "Remote",
                        "Open to applicants in the Philippines",
                        "Company: Philippines Corp",
                    ]
                )
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-24T10:30:00+08:00")
        )
        self.assertEqual({j.source_job_id for j in result.jobs}, {"0", "2", "3", "4"})
        for job in result.jobs:
            self.assertEqual(
                job.country,
                "Philippines" if job.source_job_id in {"0", "3"} else "Unknown",
            )
            self.assertEqual(job.level, "Senior")
            self.assertEqual(job.work_mode, "Onsite")
            self.assertEqual(job.classification, "POTENTIAL")
            self.assertTrue(
                {
                    "React",
                    "Node.js",
                    "Next.js",
                    "CustomDB",
                    "Java",
                    "C++",
                    "NoSQL",
                }.issubset(job.matched_skills)
            )
            self.assertNotIn("SQL", job.matched_skills)
            self.assertNotIn("JavaScript", job.matched_skills)
            self.assertNotIn("PersonalDB", job.matched_skills)
            self.assertNotIn("ReactJS", job.matched_skills)

    async def test_nationwide_jobs_use_philippine_dates_and_keep_location_evidence(
        self,
    ):
        rows = [
            ("ph.jobstreet.com/job/1", "Location: Remote"),
            ("ph.jobstreet.com/job/2", "Location: Puerto Princesa, Palawan"),
            ("ph.jobstreet.com/job/3", "Location: Singapore"),
            ("ph.jobstreet.com/job/4", "Country: US"),
            ("www.linkedin.com/jobs/view/5", "Location: Lapu-Lapu City"),
            ("ph.linkedin.com/jobs/view/6", "Location: Butuan, Caraga"),
            ("www.linkedin.com/jobs/view/7", "Location: Remote"),
            ("www.onlinejobs.ph/jobseekers/job/dev-8", "Location: Bataan"),
        ]
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            listings=[
                Listing(
                    url=f"https://{path}",
                    content=f"Title: Developer\n{place}\nPosted: 2026-12-26T16:00:00Z",
                )
                for path, place in rows
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-27T00:15:00+08:00")
        )
        self.assertEqual(
            {j.source_job_id for j in result.jobs}, {"1", "2", "5", "6", "7", "8"}
        )
        for job in result.jobs:
            self.assertEqual(
                job.country, "Unknown" if job.source_job_id == "7" else "Philippines"
            )
            self.assertEqual(job.posted_date, "2026-12-27")

    async def test_title_and_individual_link_survive_an_empty_detail_response(self):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            listings=[
                Listing(
                    url="https://ph.linkedin.com/jobs/view/27",
                    content="Title: Backend Engineer",
                ),
                Listing(
                    url="https://ph.linkedin.com/jobs/view/28",
                    content="Location: Manila\nPosted: 2026-12-23",
                ),
                Listing(
                    url="https://ph.linkedin.com/jobs/search",
                    content="Title: Backend Engineer",
                ),
            ],
        )
        result = await scan_jobs(request, datetime(2026, 12, 23, 8, tzinfo=UTC))
        [job] = result.jobs
        self.assertEqual(job.url, "https://www.linkedin.com/jobs/view/27")
        self.assertEqual(job.title, "Backend Engineer")
        self.assertEqual(job.country, "Unknown")
        self.assertEqual(job.classification, "POTENTIAL")
        self.assertIsNone(job.posted_date)
        self.assertIn("detail page was unavailable", " ".join(job.review_reasons))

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

    async def test_accepts_the_week_and_undated_leads_across_philippine_midnight(self):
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
            "Posted: 2026-12-17T16:00:00Z",
            "Posted: 2026-12-17T15:59:59Z",
        ]
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            listings=[
                Listing(
                    url=f"https://ph.jobstreet.com/job/{i}",
                    content=f"Title: Software Engineer\nLocation: Manila\n{label}",
                )
                for i, label in enumerate(labels)
            ],
        )
        result = await scan_jobs(request, now)
        jobs = {job.source_job_id: job for job in result.jobs}
        self.assertEqual(set(jobs), {"0", "1", "2", "3", "5", "6", "7", "8", "9", "10"})
        self.assertEqual(jobs["10"].posted_date, "2026-12-18")
        self.assertIsNone(jobs["2"].posted_date)
        self.assertIsNone(jobs["8"].posted_date)
        self.assertIn("2026-11-10", jobs["8"].description)
        [stale] = result.expired_postings
        self.assertEqual(stale.posted_date, "2026-12-17")
        self.assertEqual(stale.url, "https://ph.jobstreet.com/job/11")

    async def test_html_and_jsonld_combine_with_agent_failures_without_fetching_links(
        self,
    ):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            failed_sources=["LinkedIn"],
            alert_html=[
                """
            <script type="application/ld+json">{"@type":"JobPosting","url":"https://ph.jobstreet.com/job/23","title":"Software Engineer","datePosted":"2026-12-24","jobLocation":{"address":{"addressCountry":"PH"}}}</script>
            <article><a href="https://www.linkedin.com/jobs/view/42">Software Engineer</a><span class="location">Pasig</span><time itemprop="datePosted" datetime="2026-12-24">Today</time></article>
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
        self.assertEqual({job.source_job_id for job in result.jobs}, {"23", "42", "44"})

    async def test_publication_labels_and_snapshot_bound_ages(self):
        now = datetime.fromisoformat("2026-12-24T10:30:00+08:00")
        labels = [
            "Listed on 24 December 2026",
            '"datePosted": "2026-12-23T17:40:00Z"',
            "Published on: Dec 24, 2026",
            "Posting age: 45 minuto nakalipas | Snapshot: 2026-12-24T09:25:00+08:00",
            "Posting age: 2h ago | Snapshot: 2026-12-24T09:00:00+08:00",
            "Posting age: 2h ago | Snapshot: 2026-12-24T02:45:00+08:00",
            "Posting age: 20 minutes ago | Snapshot: 2026-11-24T12:00:00Z",
            "Posting age: 1h ago | Snapshot: 2026-12-24",
            "Posting age: 1h ago | Snapshot: 2026-12-24T12:00:00+08:00",
            "DATE UPDATED\nDec 24, 2026",
            "Reposted on 24 December 2026",
            "Posted: 2 hours ago | Apply by 24 December 2026",
            "Listed on 12/24/2026",
            "Date posted:\n24 Dec 2026",
        ]
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            listings=[
                Listing(
                    url=f"https://ph.linkedin.com/jobs/view/developer-{i}",
                    content=f"Title: Developer\nCountry: PH\n{label}",
                )
                for i, label in enumerate(labels)
            ],
        )
        result = await scan_jobs(request, now)
        self.assertEqual(
            {j.source_job_id for j in result.jobs},
            {str(i) for i in range(len(labels)) if i != 6},
        )
        self.assertTrue(
            all(
                j.posted_date == "2026-12-24"
                for j in result.jobs
                if j.source_job_id in {"0", "1", "2", "3", "4", "12", "13"}
            )
        )
        updated = next(j for j in result.jobs if j.source_job_id == "9")
        self.assertIsNone(updated.posted_date)
        self.assertEqual(updated.listing_updated_date, "2026-12-24")
        self.assertTrue(
            all(not j.posted_at for j in result.jobs if j.source_job_id in {"3", "4"})
        )
        for job in result.jobs:
            if job.source_job_id in {"5", "7", "8", "10", "11"}:
                self.assertIsNone(job.posted_date)
                self.assertEqual(job.classification, "POTENTIAL")

    async def test_saved_individual_pages_use_board_metadata_and_keep_updates_separate(
        self,
    ):
        pages = [
            (
                "https://ph.linkedin.com/jobs/view/developer-123",
                '<time class="posted-time-ago__text" datetime="2026-12-24">1h ago</time>',
            ),
            (
                "https://ph.jobstreet.com/job/124",
                '<time data-automation="job-detail-date" datetime="2026-12-24">2h ago</time>',
            ),
            (
                "https://www.onlinejobs.ph/jobseekers/job/developer-125",
                "<h3>DATE POSTED</h3><p>Dec 24, 2026</p>",
            ),
            (
                "https://www.onlinejobs.ph/jobseekers/job/developer-126",
                "<h3>DATE UPDATED</h3><p>Dec 24, 2026</p>",
            ),
        ]
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            alert_html=[
                f'<link rel="canonical" href="{link}"><h1>Developer</h1><span itemprop="jobLocation">Cebu</span>{body}'
                for link, body in pages
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-24T10:30:00+08:00")
        )
        self.assertEqual(
            {j.source_job_id for j in result.jobs}, {"123", "124", "125", "126"}
        )
        updated = next(j for j in result.jobs if j.source_job_id == "126")
        self.assertIsNone(updated.posted_date)
        self.assertEqual(updated.listing_updated_date, "2026-12-24")

    async def test_missing_date_export_can_supply_the_location_for_an_indexed_id(self):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            alert_html=[
                (
                    '<article><a href="https://ph.jobstreet.com/job/805">Web Developer</a>'
                    '<span data-automation="jobLocation">Cebu City</span>'
                    "<p>Build APIs using Python and Ruby.</p></article>"
                )
            ],
            listings=[
                Listing(
                    url=f"https://ph.jobstreet.com/job/{job_id}",
                    content="Title: Web Developer\nCreated: 2026-12-24",
                )
                for job_id in ("805", "806")
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-24T10:30:00+08:00")
        )
        jobs = {job.source_job_id: job for job in result.jobs}
        self.assertEqual(set(jobs), {"805", "806"})
        self.assertEqual(jobs["806"].location, "Unknown")
        job = jobs["805"]
        self.assertEqual(job.location, "Cebu City")
        self.assertIn("Python", job.matched_skills)
        self.assertEqual(job.listing_created_date, "2026-12-24")
        self.assertIsNone(job.posted_date)

    def test_jobstreet_cards_use_spare_slots_when_other_boards_are_empty(self):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            providers=["codex"],
            scanned_at=datetime.fromisoformat("2026-12-29T15:23:00+08:00"),
        )
        cards = {
            ("JobStreet", str(i)): Listing(
                url=f"https://ph.jobstreet.com/job/{i}",
                content="Title: Senior Full-Stack Developer\nPosted: 2026-12-29",
            )
            for i in range(45)
        }
        prepared = prepare_documents(request, cards)
        self.assertEqual(len(prepared.documents), 45)
        self.assertEqual(
            {doc.url for doc in prepared.documents},
            {card.url for card in cards.values()},
        )

    def test_full_linkedin_queue_keeps_a_live_job_over_equally_dated_snippets(self):
        base = "https://www.linkedin.com/jobs/view/"
        content = "Title: Developer\nLocation: Cebu\nPosted: 2026-12-27"
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            providers=["codex"],
            scanned_at=datetime.fromisoformat("2026-12-27T14:00:00+08:00"),
            listings=[
                Listing(url=prefix + str(i), content=content)
                for prefix in (
                    base,
                    "https://ph.jobstreet.com/job/",
                    "https://www.onlinejobs.ph/jobseekers/job/dev-",
                )
                for i in range(30)
            ],
        )
        live = Listing(url=base + "31", content=content + "\nBuild Python APIs.")
        old = Listing(url=base + "32", content=content.replace("12-27", "12-26"))
        prepared = prepare_documents(
            request, {("LinkedIn", "31"): live, ("LinkedIn", "32"): old}
        )
        self.assertEqual(len(prepared.documents), 90)
        self.assertEqual(
            sum(doc.source == "LinkedIn" for doc in prepared.documents), 30
        )
        self.assertIn(live.content, [doc.content for doc in prepared.documents])
        self.assertNotIn(old.url, [doc.url for doc in prepared.documents])

    async def test_undetermined_locations_do_not_crowd_out_a_verified_link(self):
        request = ScanRequest(
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            discovery="automatic",
            alert_html=[
                "".join(
                    f'<article><a href="https://ph.linkedin.com/jobs/view/{i}">Developer</a>'
                    '<time itemprop="datePosted" datetime="2026-12-24">Today</time></article>'
                    for i in range(30)
                )
            ],
            listings=[
                Listing(
                    url="https://ph.linkedin.com/jobs/view/999",
                    content="Title: Developer\nJob Location: Cebu\nListed on 24 December 2026",
                )
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-24T10:30:00+08:00")
        )
        self.assertEqual(len(result.jobs), 30)
        self.assertEqual(result.jobs[0].source_job_id, "999")

    async def test_old_alerts_do_not_crowd_out_a_verified_link(self):
        listings = [
            Listing(
                url=f"https://ph.jobstreet.com/job/{i}",
                content="Title: Developer\nPosted: 2026-11-10",
            )
            for i in range(30)
        ]
        listings.append(
            Listing(
                url="https://ph.jobstreet.com/job/999",
                content="Title: Developer\nLocation: Makati\nListed on 24 December 2026",
            )
        )
        result = await scan_jobs(
            ScanRequest(
                config=DEFAULT_JOB_SCRAPER_CONFIG,
                discovery="automatic",
                listings=listings,
            ),
            datetime.fromisoformat("2026-12-24T10:30:00+08:00"),
        )
        self.assertEqual([j.source_job_id for j in result.jobs], ["999"])
