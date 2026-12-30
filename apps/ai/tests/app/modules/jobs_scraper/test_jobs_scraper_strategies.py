from datetime import datetime
from unittest import TestCase

from app.lib.scraping.listings import parse_listing
from app.modules.jobs_scraper.schemas import JobDocument
from app.modules.jobs_scraper.strategies import _candidate


class JobsScraperStrategiesTest(TestCase):
    def test_reads_title_and_end_of_long_description_without_company_metadata(self):
        document = JobDocument(
            source="JobStreet",
            url="https://ph.jobstreet.com/job/123",
            content=(
                "Title: Senior NextJS Developer\nCompany: Java\n"
                + "Build and maintain software for customers. " * 600
                + "\nDeploy to K8s with GitHub Actions."
            ),
        )
        candidate = _candidate(
            parse_listing(document),
            document,
            datetime.fromisoformat("2026-12-26T12:00:00+08:00"),
            search_results=True,
        )
        self.assertEqual(
            candidate.matched_skills, ["Next.js", "Kubernetes", "GitHub Actions"]
        )
        self.assertNotIn("K8s", candidate.summary)

    def test_jobstreet_detail_enrichment_keeps_fields_and_listed_date(self) -> None:
        document = JobDocument(
            source="JobStreet",
            url="https://ph.jobstreet.com/job/123",
            content=(
                "Job Title: Frontend Developer\n"
                "Listed on: 2026-12-26\n"
                "Job Location: Cebu City, Philippines\n"
                "Company Name: Scratch\n"
                "Workplace type: Hybrid\n"
                "Seniority Level: Mid-level\n"
                "Build web applications with React and JavaScript."
            ),
        )
        facts = parse_listing(document)
        candidate = _candidate(
            facts,
            document,
            datetime.fromisoformat("2026-12-26T12:00:00+08:00"),
            search_results=False,
        )

        self.assertEqual(facts.title, "Frontend Developer")
        self.assertEqual(facts.company, "Scratch")
        self.assertEqual(facts.location, "Cebu City, Philippines")
        self.assertEqual(facts.level, "Mid-level")
        self.assertEqual(facts.work_mode, "Hybrid")
        self.assertEqual(candidate.posted_date, "2026-12-26")
        self.assertEqual(candidate.matched_skills, ["React", "JavaScript"])
        self.assertEqual(
            candidate.summary, "Build web applications with React and JavaScript."
        )

    def test_direct_listing_relative_post_time_anchors_to_scan_time(self) -> None:
        document = JobDocument(
            source="LinkedIn",
            url="https://www.linkedin.com/jobs/view/456",
            content=(
                "Title: Frontend Developer\n"
                "Company: Example\n"
                "Country: Philippines\n"
                "Location: Manila\n"
                "Seniority: Mid\n"
                "Work mode: Remote\n"
                "Posted: 3 hours ago\n"
                "Build web applications with React."
            ),
        )
        candidate = _candidate(
            parse_listing(document),
            document,
            datetime.fromisoformat("2026-12-26T12:00:00+08:00"),
            search_results=False,
        )

        self.assertEqual(candidate.posted_date, "2026-12-26")
        self.assertEqual(candidate.posted_at, "2026-12-26T09:00:00+08:00")
