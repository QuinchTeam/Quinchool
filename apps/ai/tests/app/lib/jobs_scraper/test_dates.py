from datetime import datetime
from unittest import TestCase

from app.lib.jobs_scraper.dates import listing_dates

NOW = datetime.fromisoformat("2026-12-26T12:00:00+08:00")


class ListingDatesTest(TestCase):
    def test_real_date_fields_keep_distinct_meanings(self):
        for label, kind, shape in (
            ('"datePosted": "2026-12-25T16:04:32Z"', "posted", "timestamp"),
            ("Listing Date: 2026-12-26", "posted", "iso"),
            ("Created at: Dec 26th, 2026 9:15 AM PHT", "created", "timestamp"),
            ("created_at: 1798243200000", "created", "epoch"),
            ("DATE UPDATED\nDec 26, 2026", "updated", "named"),
            ("dateModified: 26/12/2026", "updated", "numeric"),
            ("Manila • Updated on 26 December 2026", "updated", "named"),
        ):
            with self.subTest(label=label):
                evidence = listing_dates(label, NOW)
                self.assertEqual(
                    (evidence.outcome, evidence.kind, evidence.shape),
                    ("confirmed", kind, shape),
                )
                self.assertEqual(getattr(evidence, kind), "2026-12-26")
                if kind != "posted":
                    self.assertIsNone(evidence.posted)
                    self.assertIsNone(evidence.posted_at)

    def test_untrusted_times_cannot_certify_a_post(self):
        for text, outcome in (
            ("Posting age: 1h ago", "no-snapshot"),
            ("Posted: 1h ago | Snapshot: 2026-12-26", "invalid-snapshot"),
            (
                "Update age: Today | Snapshot: 2026-12-26T14:00:00+08:00",
                "invalid-snapshot",
            ),
            (
                "Posted: 2h ago | Snapshot: 2026-12-26T02:40:00+08:00",
                "crosses-midnight",
            ),
            ("Posted: 2026-12-26T23:59:59+08:00", "future"),
            ("Created: 2026-12-15\nUpdated: 2026-12-26", "confirmed"),
            ("Posted: 2026-12-19\nCreated: 2026-12-26", "outside-window"),
            ("Posted: 2026-12-26\nListed on: Dec 24, 2026", "conflict"),
            ("Posted: 2026-02-29", "invalid"),
            ("Updated: 01/03/2026", "invalid"),
            ("Posted: 7 days ago\nUpdated: 2026-12-26", "outside-window"),
            ("Posted: 30d+ ago\nUpdated: 2026-12-26", "outside-window"),
            (
                "Posting age: 8 days ago | Snapshot: 2026-12-26T02:40:00+08:00",
                "outside-window",
            ),
            ("Posted: yesterday\nUpdated: 2026-12-26", "confirmed"),
            ("Apply by: 2026-12-26", "unlabeled"),
        ):
            with self.subTest(text=text):
                self.assertEqual(listing_dates(text, NOW).outcome, outcome)

    def test_seven_philippine_calendar_days_and_unverified_leads(self):
        for label in ("2026-12-20", "2026-12-19T16:00:00Z", "2026-12-25"):
            self.assertEqual(
                listing_dates("Posted: " + label, NOW).outcome, "confirmed"
            )
        for label in ("2026-12-19T15:59:59Z", "7d ago", "1 week ago"):
            self.assertEqual(
                listing_dates("Posted: " + label, NOW).outcome, "outside-window"
            )
        date = listing_dates("Posted: 3h ago", NOW)
        self.assertIsNone(date.posted)
        self.assertEqual(date.posted_text, "3h ago")
        self.assertEqual(
            listing_dates("Posted: yesterday", NOW, direct=True).posted, "2026-12-25"
        )
        self.assertEqual(
            listing_dates("Posted: 2026-12-25\nUpdated: 2026-12-26", NOW).kind, "posted"
        )

    def test_same_snapshot_ages_only_establish_the_day(self):
        for phrase in (
            "3h ago",
            "3h",
            "3 oras nakalipas",
            "an hour ago",
            "just now",
            "Today",
        ):
            with self.subTest(phrase=phrase):
                date = listing_dates(
                    f"Posting age: {phrase} | Snapshot: 2026-12-26T10:00:00+08:00", NOW
                )
                self.assertEqual(date.posted, "2026-12-26")
                self.assertIsNone(date.posted_at)
                self.assertEqual(date.counts["anchoredAgeCount"], 1)
        self.assertEqual(
            listing_dates("Posting age: 3h ago", NOW).counts["oldestAgeMinutes"], 180
        )

    def test_calendar_day_wins_over_a_matching_detail_age_without_inventing_time(self):
        age = "Posting age: 3 hours ago | Snapshot: 2026-12-26T10:00:00+08:00"
        day = "Posted: 2026-12-26"
        for text in (f"{age}\n{day}", f"{day}\n{age}"):
            date = listing_dates(text, NOW)
            self.assertEqual(date.outcome, "confirmed")
            self.assertEqual(date.posted_text, "2026-12-26")
            self.assertIsNone(date.posted_at)
        self.assertEqual(
            listing_dates(f"{age}\nPosted: 2026-12-25", NOW).outcome, "conflict"
        )

    def test_direct_input_never_promotes_profile_activity_or_a_job_update_to_posted(
        self,
    ):
        data = listing_dates(
            "Last active 3h ago\nUpdated: 2 hours ago", NOW, direct=True
        )
        self.assertIsNone(data.posted)
        self.assertEqual(data.updated, "2026-12-26")
        self.assertEqual(data.counts["relativeAgeCount"], 1)
