from unittest import TestCase

from app.lib.scraping.listings import merge_listing_text, parse_listing
from app.modules.jobs_scraper.schemas import JobDocument


class ListingTest(TestCase):
    def test_late_date_conflicts_and_enrichment_survive_long_duplicate_descriptions(
        self,
    ):
        text = merge_listing_text(
            "Title: Developer\nPosted: 2026-12-26\n" + "A" * 8400,
            "B" * 3000 + "\nListed on 25 Dec 2026\nJob Location: Cebu\nSkills: Ruby",
        )
        self.assertLessEqual(len(text), 8500)
        for line in (
            "Posted: 2026-12-26",
            "Listed on 25 Dec 2026",
            "Job Location: Cebu",
            "Skills: Ruby",
        ):
            self.assertIn(line, text)

    def test_parses_common_detail_label_variants(self) -> None:
        facts = parse_listing(
            JobDocument(
                source="LinkedIn",
                url="https://www.linkedin.com/jobs/view/123",
                content=(
                    "Job Title: Senior Backend Engineer\n"
                    "Company Name: Example Corp\n"
                    "Job Location: Makati, Philippines\n"
                    "Country/Region: Philippines\n"
                    "Seniority Level: Senior\n"
                    "Workplace Type: Hybrid"
                ),
            )
        )

        self.assertEqual(facts.title, "Senior Backend Engineer")
        self.assertEqual(facts.company, "Example Corp")
        self.assertEqual(facts.location, "Makati, Philippines")
        self.assertEqual(facts.country, "Philippines")
        self.assertEqual(facts.level, "Senior")
        self.assertEqual(facts.work_mode, "Hybrid")
