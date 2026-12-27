import json
from collections import Counter
from datetime import datetime
from unittest import TestCase

from app.lib.jobs_scraper.dates import listing_dates
from app.lib.scraping.alerts import alert_listings, listing_page


class ListingPageTest(TestCase):
    def test_onlinejobs_plain_export_uses_matching_heading_and_title_id(self):
        html = """
        <title>Full Stack Developer 1756569 - OnlineJobs.ph</title>
        <h1 class="job__title" data-jobid="1756569">Full Stack Developer</h1>
        <h3>DATE UPDATED</h3><p>Dec 17, 2026</p>
        """
        [listing] = alert_listings(html)
        self.assertEqual(
            listing.url, "https://www.onlinejobs.ph/jobseekers/job/1756569"
        )
        self.assertIn("Updated: Dec 17, 2026", listing.content)
        self.assertNotIn("Posted:", listing.content)
        self.assertEqual(list(alert_listings(html.replace("1756569", "2", 1))), [])
        self.assertEqual(
            listing_page(html, "https://www.onlinejobs.ph/jobseekers/job/2", None), ""
        )

    def test_linkedin_unlabeled_age_needs_the_job_header_and_snapshot(self):
        url = "https://www.linkedin.com/jobs/view/815"
        stamp = "2026-12-26T15:00:00+08:00"
        html = """
        <h1>Software Engineer- Work From Home</h1>
        <p><span>Calabarzon, Philippines</span><span> · </span>
          <span><strong>3 hours ago</strong></span><span> · </span>
          <span>15 applicants</span></p>
        <p><span><strong>5 minutes ago</strong></span></p>
        """
        text = listing_page(html, url, stamp)
        self.assertIn("Location: Calabarzon, Philippines", text)
        self.assertIn(f"Posting age: 3 hours ago | Snapshot: {stamp}", text)
        self.assertNotIn("5 minutes", text)
        self.assertNotIn("Snapshot:", listing_page(html, url, None))
        for change in ("Reposted 3 hours ago", "Updated 3 hours ago"):
            text = listing_page(html.replace("3 hours ago", change), url, stamp)
            self.assertNotIn("Posting age:", text)

    def test_jobstreet_plain_span_keeps_location_and_age(self):
        html = """
        <h1 data-automation="job-detail-title">AI Engineer</h1>
        <span data-automation="job-detail-location"><a>Manila City, Metro Manila</a></span>
        <span>Posted 3d ago</span>
        """
        stamp = "2026-12-26T15:00:00+08:00"
        text = listing_page(html, "https://ph.jobstreet.com/job/96444885", stamp)
        self.assertIn(f"Posting age: 3d ago | Snapshot: {stamp}", text)
        self.assertIn("Location: Manila City, Metro Manila", text)

    def test_partial_record_can_fill_the_date_of_a_known_search_result(self):
        html = """
        <script type="application/json">{"jobId":123,"listingDate":"2026-12-26"}</script>
        """
        self.assertEqual(
            listing_page(html, "https://ph.jobstreet.com/job/123", None),
            "Posted: 2026-12-26",
        )
        self.assertEqual(
            listing_page(html, "https://ph.jobstreet.com/job/456", None), ""
        )

    def test_embedded_job_data_works_without_a_rendered_heading(self):
        url = "https://ph.jobstreet.com/job/123"
        html = """
        <script type="application/json">
          {"job":{"jobId":123,"jobTitle":"Cloud Engineer","jobLocation":"Manila",
                  "listingDate":"2026-12-26","companyName":"Acme",
                  "jobDescription":"<p>Build Kubernetes services.</p>"},
           "related":{"jobId":124,"title":"Wrong","listingDate":"2026-12-25"},
           "conflict":{"jobId":123,"url":"/job/125",
                       "title":"Wrong","listingDate":"2026-12-24"}}
        </script>
        """
        counts: Counter[str] = Counter()
        text = listing_page(html, url, None, counts)
        self.assertIn("Title: Cloud Engineer", text)
        self.assertIn("Location: Manila", text)
        self.assertIn("Company: Acme", text)
        self.assertIn("Build Kubernetes services.", text)
        self.assertIn("Posted: 2026-12-26", text)
        self.assertNotIn("Wrong", text)
        self.assertEqual(counts["embeddedDateCount"], 1)

    def test_only_requested_job_contributes_markup_and_metadata(self):
        url = "https://ph.jobstreet.com/job/815"
        html = """
        <link rel="canonical" href="/job/815">
        <meta property="og:url" content="/job/815?track=x">
        <script type="application/ld+json">[
          {"@type":"JobPosting","url":"/job/816","title":"Wrong",
           "datePosted":"2026-12-25","jobLocation":{"address":{"addressCountry":"US"}}},
          {"@type":"JobPosting","url":"/job/815","title":"Platform Engineer",
           "datePosted":"2026-12-26","hiringOrganization":{"name":"Acme"},
           "jobLocation":{"address":{"addressCountry":"PH","addressLocality":"Cebu"}}}
        ]</script>
        <h1>Platform Engineer</h1>
        <div data-automation="jobAdDetails">Build platform services in Rust.</div>
        <div class="similar-jobs">Posted: 2026-12-24</div>
        <article><a href="/job/817">Another developer</a>
          <time itemprop="datePosted" datetime="2026-12-23"></time></article>
        """
        text = listing_page(html, url, None)
        self.assertIn("Posted: 2026-12-26", text)
        self.assertIn("Location: Cebu", text)
        self.assertIn("Company: Acme", text)
        self.assertIn("Build platform services in Rust.", text)
        self.assertNotIn("Wrong", text)
        self.assertNotIn("Country: US", text)
        self.assertEqual(text.count("Posted:"), 1)
        self.assertEqual(
            listing_page(html.replace("815?track", "816?track"), url, None), ""
        )

    def test_full_page_retains_long_description_and_explicit_foreign_location(self):
        job = {
            "@type": "JobPosting",
            "title": "Backend Engineer",
            "description": "<p>" + "Build APIs. " * 1000 + "Knowledge of Kafka.</p>",
            "jobLocation": {
                "address": {"addressCountry": "SG", "addressLocality": "Singapore"}
            },
        }
        data = json.dumps({"@graph": [job]})
        html = f'<script type="application/ld+json">{data}</script>'
        text = listing_page(html, "https://ph.jobstreet.com/job/815", None)
        self.assertIn("Country: SG", text)
        self.assertIn("Location: Singapore", text)
        self.assertIn("Knowledge of Kafka.", text)
        self.assertLessEqual(len(text), 30_000)

    def test_ambiguous_anonymous_postings_and_login_pages_supply_no_facts(self):
        url = "https://ph.jobstreet.com/job/815"
        posting = """<script type="application/ld+json">
        {"@type":"JobPosting","title":"Developer","datePosted":"2026-12-26"}
        </script>"""
        self.assertEqual(listing_page(posting * 2, url, None), "")
        self.assertEqual(
            listing_page("<h1>Sign in</h1><p>Posted: 2026-12-26</p>", url, None), ""
        )

    def test_onlinejobs_overview_keeps_paragraphs_and_update_label_separate(self):
        html = """
        <h1>Frontend Engineer</h1>
        <h3>TYPE OF WORK</h3><p>Full Time</p>
        <h3>DATE UPDATED</h3><p>Dec 26, 2026</p>
        <h2>JOB OVERVIEW</h2><p>Open to applicants in the Philippines.</p>
        <p>Build sites with Vue.</p>
        <h3>SKILLS REQUIRED</h3><p>JavaScript</p>
        """
        text = listing_page(
            html, "https://www.onlinejobs.ph/jobseekers/job/dev-5", None
        )
        self.assertIn("Updated: Dec 26, 2026", text)
        self.assertNotIn("Posted:", text)
        self.assertIn("Employment type: Full Time", text)
        self.assertIn("Open to applicants in the Philippines.", text)
        self.assertIn("Build sites with Vue.", text)
        self.assertIn("Skills: JavaScript", text)

    def test_linkedin_metadata_and_relative_age_stay_with_the_page(self):
        html = """
        <h1>Software Engineer</h1>
        <a class="topcard__org-name-link">Acme</a>
        <span class="topcard__flavor--bullet">Makati, Philippines</span>
        <span class="posted-time-ago__text">3 hours ago</span>
        <div class="show-more-less-html__markup">Build React apps.</div>
        <li class="description__job-criteria-item">
          <h3 class="description__job-criteria-subheader">Seniority level</h3>
          <span class="description__job-criteria-text">Entry level</span>
        </li>
        """
        snapshot = "2026-12-26T12:00:00+08:00"
        text = listing_page(html, "https://www.linkedin.com/jobs/view/815", snapshot)
        self.assertIn(f"Posting age: 3 hours ago | Snapshot: {snapshot}", text)
        self.assertIn("Company: Acme", text)
        self.assertIn("Location: Makati, Philippines", text)
        self.assertIn("Seniority Level: Entry level", text)
        self.assertIn("Build React apps.", text)


class AlertJsonLdTest(TestCase):
    def test_navigation_does_not_spend_jobstreet_card_limit(self):
        html = (
            '<li><a href="/search">Search</a></li>' * 120
            + """
        <article data-job-id="123"><h3><a href="/job/123?ref=jobs">Developer</a></h3>
          <span data-automation="jobLocation">Manila</span></article>
        <article data-job-id="456"><a href="/job/999">Wrong ID</a><p>Posted today</p></article>
        <script>
          window.SEEK_REDUX_DATA = {"results":{"results":{"jobs":[
            {"id":"456","listingDate":"2026-12-24T09:00:00Z"},
            {"id":"123","listingDate":"2026-12-26T02:01:00Z"}
          ]}}};
          window.SEEK_APP_CONFIG = {};
        </script>
        """
        )
        [card] = alert_listings(
            html, page_url="https://ph.jobstreet.com/developer-jobs"
        )
        self.assertEqual(card.url, "https://ph.jobstreet.com/job/123")
        self.assertIn("Posted: 2026-12-26T02:01:00Z", card.content)
        self.assertNotIn("2026-12-24", card.content)

    def test_onlinejobs_card_retains_posting_time_and_job_type(self):
        html = """
        <div class="jobpost-cat-box"><a href="/jobseekers/job/dev-5">
          <h4>Developer <span class="badge">Full Time</span></h4>
          <p>Posted on 2026-12-26 09:58:32</p>
          <div class="desc">Build web applications.</div>
        </a></div>
        """
        [card] = alert_listings(
            html, page_url="https://www.onlinejobs.ph/jobseekers/jobsearch"
        )
        self.assertIn("Title: Developer\n", card.content)
        self.assertIn("Employment type: Full Time", card.content)
        self.assertIn("Posted: 2026-12-26 09:58:32", card.content)
        self.assertIn("Build web applications.", card.content)

    def test_single_job_posting_jsonld_objects_are_kept(self):
        html = """
        <script type="application/ld+json">
          {"@type":"JobPosting","url":"https://ph.jobstreet.com/job/101",
           "title":"Software Engineer","datePosted":"2026-12-26"}
        </script>
        <script type="application/ld+json">
          {"@type":["Thing","JobPosting"],
           "url":"https://www.linkedin.com/jobs/view/202",
           "title":"Backend Engineer","datePosted":"2026-12-26",
           "employmentType":["FULL_TIME","CONTRACTOR"],
           "skills":["<b>Python</b>","React"],
           "description":"<p>Build APIs</p>"}
        </script>
        <script type="application/ld+json">
          {"@graph":{"@type":"JobPosting",
           "url":"https://www.onlinejobs.ph/jobseekers/job/303",
           "title":"Frontend Engineer","datePosted":"2026-12-26"}}
        </script>
        """

        listings = list(alert_listings(html))

        self.assertEqual(
            [(listing.url, listing.content.splitlines()[0]) for listing in listings],
            [
                (
                    "https://ph.jobstreet.com/job/101",
                    "Title: Software Engineer",
                ),
                (
                    "https://www.linkedin.com/jobs/view/202",
                    "Title: Backend Engineer",
                ),
                (
                    "https://www.onlinejobs.ph/jobseekers/job/303",
                    "Title: Frontend Engineer",
                ),
            ],
        )
        self.assertIn("Employment type: FULL_TIME; CONTRACTOR", listings[1].content)
        self.assertIn("Skills: Python; React", listings[1].content)
        self.assertIn("Build APIs", listings[1].content)
        self.assertNotIn("<b>", listings[1].content)
        self.assertNotIn("<p>", listings[1].content)

    def test_linkedin_div_job_cards_are_extracted(self):
        html = """
        <div class="job-search-card">
          <a href="https://example.org/company">Example company</a>
          <a href="https://[broken">Broken link</a>
          <a href="http://www.linkedin.com/jobs/view/405">Insecure link</a>
          <a href="https://www.linkedin.com/jobs/view/404">SWE</a>
          <a href="https://ph.linkedin.com/jobs/view/developer-404?tracking=1">Apply now</a>
          <span class="job-search-card__location">Manila</span>
          <time class="posted-time-ago__text" datetime="2026-12-26">Today</time>
        </div>
        """

        listings = list(alert_listings(html))

        self.assertEqual(len(listings), 1)
        self.assertEqual(listings[0].url, "https://www.linkedin.com/jobs/view/404")
        self.assertIn("Title: SWE", listings[0].content)
        self.assertIn("Posted: 2026-12-26", listings[0].content)
        self.assertIn("Location: Manila", listings[0].content)

    def test_linkedin_time_can_show_the_utc_day_before_the_philippine_day(self):
        stamp = "2026-12-27T06:23:19+00:00"
        now = datetime.fromisoformat(stamp)
        html = """
        <li><a href="https://www.linkedin.com/jobs/view/developer-101">Developer</a>
          <time class="job-search-card__listdate--new" datetime="2026-12-26">13 hours ago</time>
        </li>
        """
        [card] = alert_listings(html, captured_at=stamp)
        self.assertIn("LinkedIn card date: 2026-12-26", card.content)
        dates = listing_dates(card.content, now)
        self.assertEqual(dates.outcome, "confirmed")
        self.assertEqual(dates.posted, "2026-12-27")
        self.assertIsNone(dates.posted_at)
        for variant, capture in (
            (html, None),
            (html.replace("13 hours", "14 hours"), stamp),
            (html.replace("2026-12-26", "2026-12-25"), stamp),
            (html.replace("13 hours", "2 hours"), stamp),
            (
                html.replace("job-search-card__listdate--new", "posted-time-ago__text"),
                stamp,
            ),
            (
                html.replace(
                    "www.linkedin.com/jobs/view/developer-101",
                    "ph.jobstreet.com/job/101",
                ),
                stamp,
            ),
            (html.replace("</li>", "<p>Posted: 2026-12-26</p></li>"), stamp),
        ):
            with self.subTest(html=variant, capture=capture):
                [other] = alert_listings(variant, captured_at=capture)
                self.assertNotEqual(
                    listing_dates(other.content, now).posted, "2026-12-27"
                )

    def test_linkedin_search_dates_stay_with_their_own_card(self):
        stamp = "2026-12-27T12:00:00+08:00"
        html = """
        <li><div class="job-search-card">
          <a href="/jobs/view/developer-101">Developer</a>
          <span class="job-search-card__location">Taguig</span>
          <time class="job-search-card__listdate--new" datetime="2026-12-27">2 hours ago</time>
          <time itemprop="validThrough" datetime="2027-01-10">Apply by January 10</time>
        </div></li>
        <li><div class="job-search-card">
          <a href="/jobs/view/engineer-102">Engineer</a>
          <span class="job-search-card__location">Manila</span>
          <time class="job-search-card__listdate" datetime="2026-12-26">1 day ago</time>
          <time datetime="2026-12-24">Other date</time>
        </div></li>
        """
        first, second = alert_listings(
            html, page_url="https://www.linkedin.com/jobs/search/", captured_at=stamp
        )
        self.assertEqual(first.url, "https://www.linkedin.com/jobs/view/developer-101")
        self.assertIn("Location: Taguig", first.content)
        self.assertIn("Posted: 2026-12-27", first.content)
        self.assertIn(f"Posting age: 2 hours ago | Snapshot: {stamp}", first.content)
        self.assertNotIn("2027-01-10", first.content)
        self.assertIn("Location: Manila", second.content)
        self.assertIn("Posted: 2026-12-26", second.content)
        self.assertNotIn("2026-12-24", second.content)
        self.assertNotIn("2 hours ago", second.content)

    def test_linkedin_wrappers_do_not_count_toward_the_card_limit(self):
        html = "".join(
            f'<li><div class="job-search-card"><a href="/jobs/view/{n}">Developer</a>'
            '<span class="job-search-card__location">Manila</span></div></li>'
            for n in range(1, 102)
        )
        cards = list(
            alert_listings(html, page_url="https://www.linkedin.com/jobs/search/")
        )
        self.assertEqual(len(cards), 100)
        self.assertEqual(cards[-1].url, "https://www.linkedin.com/jobs/view/100")

    def test_detail_never_borrows_date_from_a_discarded_card(self):
        html = """
        <link rel="canonical" href="https://www.linkedin.com/jobs/view/401">
        <h1>Frontend Developer</h1>
        <article>
          <a href="http://www.linkedin.com/jobs/view/402">Other Engineer</a>
          <time itemprop="datePosted" datetime="2026-12-26">Today</time>
        </article>
        """
        [listing] = alert_listings(html)
        self.assertEqual(listing.url, "https://www.linkedin.com/jobs/view/401")
        self.assertEqual(listing.content, "Title: Frontend Developer")

    def test_card_preserves_split_labels_and_conflicting_days_for_grading(self):
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/403">Web Developer</a>
          <span>Date Posted:</span><span>Dec 26, 2026</span>
          <span>Listed on 25 December 2026</span>
        </article>
        """
        [listing] = alert_listings(html)
        self.assertIn("Posted: Dec 26, 2026", listing.content)
        self.assertIn("Posted: 25 December 2026", listing.content)

    def test_partial_structured_export_keeps_valid_links_and_reports_missing_fields(
        self,
    ):
        html = """
        <link rel="canonical" href="https://ph.jobstreet.com/search">
        <script type="application/ld+json">{bad}</script>
        <script type="application/ld+json">[
          {"@type":"JobPosting","url":"/job/406","title":"Developer","datePosted":"2026-12-26"},
          {"@type":"JobPosting","url":"/job/407","title":"Developer","dateModified":"2026-12-26"},
          {"@type":"JobPosting","url":"/job/408","datePosted":"2026-12-26"}
        ]</script>
        """
        counts: Counter[str] = Counter()
        [listing, updated] = alert_listings(html, counts)
        self.assertEqual(listing.url, "https://ph.jobstreet.com/job/406")
        self.assertEqual(updated.url, "https://ph.jobstreet.com/job/407")
        self.assertIn("Updated: 2026-12-26", updated.content)
        self.assertEqual(counts["malformedJsonCount"], 1)
        self.assertEqual(counts["missingTitleCount"], 1)
        self.assertEqual(counts["missingDateCount"], 0)

    def test_structured_fields_survive_a_long_description(self):
        job = {
            "@type": "JobPosting",
            "url": "https://ph.jobstreet.com/job/505",
            "title": "Software Engineer",
            "datePosted": "2026-12-26",
            "skills": ["Python", "React"],
            "description": "Build software. " * 500,
        }
        listings = list(
            alert_listings(
                '<script type="application/ld+json">' + json.dumps(job) + "</script>"
            )
        )

        self.assertEqual(len(listings), 1)
        self.assertIn("Skills: Python; React", listings[0].content)
        self.assertIn("Build software.", listings[0].content)

    def test_nested_item_list_keeps_postings_and_dates_separate(self):
        data = {
            "@type": "ItemList",
            "itemListElement": [
                {
                    "@type": "ListItem",
                    "item": {
                        "@type": "JobPosting",
                        "url": "https://ph.jobstreet.com/job/601",
                        "title": "First Engineer",
                        "datePosted": "2026-12-26",
                    },
                },
                {
                    "@type": "ListItem",
                    "item": {
                        "@type": ["Thing", "JobPosting"],
                        "url": "https://ph.jobstreet.com/job/602",
                        "title": "Second Engineer",
                        "datePosted": "2026-12-25",
                    },
                },
            ],
        }
        html = '<script type="application/ld+json">' + json.dumps(data) + "</script>"

        listings = list(alert_listings(html))

        self.assertEqual(
            [(listing.url, listing.content.splitlines()[1]) for listing in listings],
            [
                ("https://ph.jobstreet.com/job/601", "Posted: 2026-12-26"),
                ("https://ph.jobstreet.com/job/602", "Posted: 2026-12-25"),
            ],
        )

    def test_nested_item_list_without_url_does_not_borrow_canonical(self):
        html = """
        <link rel="canonical" href="https://ph.jobstreet.com/job/699">
        <h1>One nested job</h1>
        <script type="application/ld+json">
          {"@type":"ItemList","itemListElement":[{"@type":"JobPosting",
           "title":"Nested Engineer","datePosted":"2026-12-26"}]}
        </script>
        """

        [page] = alert_listings(html)
        self.assertEqual(page.url, "https://ph.jobstreet.com/job/699")
        self.assertEqual(page.content, "Title: One nested job")

    def test_action_link_keeps_heading_and_nested_skill_list(self):
        html = """
        <article class="job-search-card">
          <h2>Platform Engineer</h2>
          <a href="https://ph.jobstreet.com/job/701">Apply now</a>
          <time data-automation="jobListingDate" datetime="2026-12-26">Today</time>
          <ul itemprop="skills"><li>Python</li><li>Docker</li></ul>
        </article>
        """

        listings = list(alert_listings(html))

        self.assertEqual(len(listings), 1)
        self.assertIn("Title: Platform Engineer", listings[0].content)
        self.assertIn("Skills: Python Docker", listings[0].content)

    def test_relative_job_link_uses_valid_board_canonical_origin(self):
        html = """
        <link rel="canonical" href="https://ph.jobstreet.com/search">
        <div class="job-search-card">
          <a href="/job/702/apply">Software Engineer</a>
          <time data-automation="jobListingDate" datetime="2026-12-26">Today</time>
        </div>
        """

        listings = list(alert_listings(html))

        self.assertEqual(len(listings), 1)
        self.assertEqual(listings[0].url, "https://ph.jobstreet.com/job/702")

    def test_ambiguous_card_is_skipped_but_update_only_card_is_kept(self):
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/703">First Engineer</a>
          <a href="https://ph.jobstreet.com/job/704">Second Engineer</a>
          <time data-automation="jobListingDate" datetime="2026-12-26">Today</time>
        </article>
        <article>
          <a href="https://ph.jobstreet.com/job/705">Third Engineer</a>
          <span class="updated-date">Updated December 26, 2026</span>
        </article>
        """
        counts: Counter[str] = Counter()

        listings = list(alert_listings(html, counts))

        self.assertEqual(len(listings), 1)
        self.assertEqual(listings[0].url, "https://ph.jobstreet.com/job/705")
        self.assertIn("Updated: December 26, 2026", listings[0].content)
        self.assertEqual(counts["ambiguousCardCount"], 1)
        self.assertEqual(counts["missingDateCount"], 0)

    def test_detail_metadata_stays_with_its_canonical_listing(self):
        html = """
        <link rel="canonical" href="https://www.linkedin.com/jobs/view/706">
        <h1>Senior Software Engineer</h1>
        <time class="posted-time-ago__text" datetime="2026-12-26">Today</time>
        <a class="topcard__org-name-link">Example Inc.</a>
        <div data-automation="jobDetailWorkType">Full-time</div>
        <span itemprop="skills">Python</span>
        <article>
          <a href="https://www.linkedin.com/jobs/view/707">Other Engineer</a>
          <time class="posted-time-ago__text" datetime="2026-12-25">Yesterday</time>
        </article>
        """

        listings = list(alert_listings(html))
        by_url = {listing.url: listing.content for listing in listings}
        detail = by_url["https://www.linkedin.com/jobs/view/706"]

        self.assertIn("https://www.linkedin.com/jobs/view/706", by_url)
        self.assertIn("Posted: 2026-12-26", detail)
        self.assertIn("Company: Example Inc.", detail)
        self.assertIn("Employment type: Full-time", detail)
        self.assertIn("Skills: Python", detail)
        self.assertIn("https://www.linkedin.com/jobs/view/707", by_url)
        self.assertIn(
            "Posted: 2026-12-25", by_url["https://www.linkedin.com/jobs/view/707"]
        )

    def test_created_and_updated_jsonld_dates_are_independently_eligible(self):
        jobs = [
            {
                "@type": "JobPosting",
                "url": "https://ph.jobstreet.com/job/801",
                "title": "Created Engineer",
                "dateCreated": "2026-12-25",
            },
            {
                "@type": "JobPosting",
                "url": "https://ph.jobstreet.com/job/802",
                "title": "Updated Engineer",
                "dateModified": "2026-12-26",
            },
        ]
        html = '<script type="application/ld+json">' + json.dumps(jobs) + "</script>"

        listings = list(alert_listings(html))
        by_url = {listing.url: listing.content for listing in listings}

        self.assertIn("Created: 2026-12-25", by_url["https://ph.jobstreet.com/job/801"])
        self.assertIn("Updated: 2026-12-26", by_url["https://ph.jobstreet.com/job/802"])

    def test_itemprops_and_explicit_updated_labels_keep_conflicts(self):
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/803">Web Engineer</a>
          <time itemprop="datePosted" datetime="2026-12-26"></time>
          <time itemprop="dateCreated" datetime="2026-12-25"></time>
          <time itemprop="dateModified" datetime="2026-12-24"></time>
          <span>DATE UPDATED:</span><span>December 23, 2026</span>
        </article>
        """

        [listing] = alert_listings(html)

        self.assertIn("Posted: 2026-12-26", listing.content)
        self.assertIn("Created: 2026-12-25", listing.content)
        self.assertIn("Updated: 2026-12-24", listing.content)
        self.assertIn("Updated: December 23, 2026", listing.content)

    def test_relative_dates_require_snapshot_and_keep_their_kind(self):
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/804">Full Stack Engineer</a>
          <time class="posted-time-ago__text">3 hours ago</time>
          <time itemprop="dateCreated">3 oras nakalipas</time>
          <time itemprop="dateModified">2h ago</time>
          <span>Date Posted: Today</span>
        </article>
        """
        snapshot = "2026-12-26T10:30:00+08:00"

        [listing] = alert_listings(html, captured_at=snapshot)

        self.assertIn(
            f"Posting age: 3 hours ago | Snapshot: {snapshot}", listing.content
        )
        self.assertIn(
            f"Creation age: 3 oras nakalipas | Snapshot: {snapshot}", listing.content
        )
        self.assertIn(f"Update age: 2h ago | Snapshot: {snapshot}", listing.content)
        self.assertIn(f"Posting age: Today | Snapshot: {snapshot}", listing.content)
        [unanchored] = alert_listings(html)
        self.assertIn("Posting age: 3 hours ago", unanchored.content)
        self.assertNotIn("Snapshot:", unanchored.content)

    def test_board_specific_job_date_markup_is_recovered(self):
        snapshot = "2026-12-26T13:40:18+08:00"
        cases = [
            (
                """<link rel="canonical" href="https://ph.jobstreet.com/job/90771">
                <h1>Backend Engineer</h1>
                <div data-automation="job-detail-date"><time>Posted 3h ago</time></div>
                <p>Some unrelated description says 8 hours ago.</p>""",
                "https://ph.jobstreet.com/job/90771",
                f"Posting age: 3h ago | Snapshot: {snapshot}",
            ),
            (
                """<link rel="canonical" href="https://www.linkedin.com/jobs/view/90773">
                <h1>Platform Engineer</h1><time class="posted-time-ago__text">2 hours ago</time>""",
                "https://www.linkedin.com/jobs/view/90773",
                f"Posting age: 2 hours ago | Snapshot: {snapshot}",
            ),
            (
                """<link rel="canonical" href="https://www.onlinejobs.ph/jobseekers/job/90774">
                <h1>Data Engineer</h1><h3>DATE UPDATED</h3><p>Dec 26, 2026</p>""",
                "https://www.onlinejobs.ph/jobseekers/job/90774",
                "Updated: Dec 26, 2026",
            ),
            (
                """<article><a href="https://ph.jobstreet.com/job/90772">Other Engineer</a>
                <span data-automation="jobListingDate">Listed 5h ago</span></article>""",
                "https://ph.jobstreet.com/job/90772",
                f"Posting age: 5h ago | Snapshot: {snapshot}",
            ),
        ]

        by_url = {}
        counts: Counter[str] = Counter()
        for html, url, expected in cases:
            listings = list(alert_listings(html, counts, captured_at=snapshot))
            by_url[url] = listings[0].content
            self.assertIn(expected, by_url[url])
        self.assertIn(
            f"Posting age: 3h ago | Snapshot: {snapshot}",
            by_url["https://ph.jobstreet.com/job/90771"],
        )
        self.assertNotIn(
            "Posting age: 8 hours ago", by_url["https://ph.jobstreet.com/job/90771"]
        )
        self.assertIn(
            f"Posting age: 2 hours ago | Snapshot: {snapshot}",
            by_url["https://www.linkedin.com/jobs/view/90773"],
        )
        self.assertIn(
            "Updated: Dec 26, 2026",
            by_url["https://www.onlinejobs.ph/jobseekers/job/90774"],
        )
        self.assertGreaterEqual(counts["boardDateCount"], 3)
        self.assertEqual(counts["labelDateCount"], 1)
        self.assertEqual(counts["relativeAgeCount"], 3)
        self.assertIn(
            f"Posting age: 5h ago | Snapshot: {snapshot}",
            by_url["https://ph.jobstreet.com/job/90772"],
        )

    def test_page_url_is_a_valid_fallback_and_canonical_mismatch_fails_closed(self):
        html = """
        <h1>Backend Engineer</h1>
        <time itemprop="datePosted" datetime="2026-12-26"></time>
        """
        [listing] = alert_listings(html, page_url="https://ph.jobstreet.com/job/805")
        counts: Counter[str] = Counter()
        mismatched = """
        <link rel="canonical" href="https://ph.jobstreet.com/job/806">
        <h1>Backend Engineer</h1>
        <time itemprop="datePosted" datetime="2026-12-26"></time>
        """

        self.assertEqual(listing.url, "https://ph.jobstreet.com/job/805")
        self.assertEqual(
            list(
                alert_listings(
                    mismatched,
                    counts,
                    page_url="https://ph.jobstreet.com/job/807",
                )
            ),
            [],
        )
        self.assertEqual(counts["canonicalMismatchCount"], 1)

    def test_job_markers_read_bare_ages_from_aria_and_title(self):
        snapshot = "2026-12-26T13:40:18+08:00"
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/901">Backend Engineer</a>
          <span data-automation="jobListingDate" aria-label="Posted 10m ago"></span>
        </article>
        <article>
          <a href="https://www.linkedin.com/jobs/view/902">Frontend Engineer</a>
          <time class="posted-time-ago__text" title="3h">Today</time>
        </article>
        """

        listings = list(alert_listings(html, captured_at=snapshot))
        by_url = {listing.url: listing.content for listing in listings}

        self.assertIn(
            f"Posting age: 10m ago | Snapshot: {snapshot}",
            by_url["https://ph.jobstreet.com/job/901"],
        )
        self.assertIn(
            f"Posting age: 3h | Snapshot: {snapshot}",
            by_url["https://www.linkedin.com/jobs/view/902"],
        )

    def test_only_same_id_embedded_job_dates_are_used(self):
        html = """
        <link rel="canonical" href="https://ph.jobstreet.com/job/908">
        <h1>Platform Engineer</h1>
        <meta property="article:modified_time" content="2026-12-26">
        <meta property="datePosted" content="2026-12-26">
        <script type="application/json">
          {"page":{"modifiedAt":"2026-12-26"},
           "job":{"jobPostingId":908,"postedAt":1798243200,
             "createdAt":"2026-12-25","updatedAt":"2026-12-24"},
           "otherJob":{"jobPostingId":909,"datePosted":"2026-12-23"}}
        </script>
        """

        [listing] = alert_listings(html)

        self.assertIn("Posted: 2026-12-26", listing.content)
        self.assertIn("Created: 2026-12-25", listing.content)
        self.assertIn("Updated: 2026-12-24", listing.content)
        self.assertNotIn("2026-12-23", listing.content)

    def test_invalid_and_unanchored_job_dates_are_counted(self):
        html = """
        <article>
          <a href="https://ph.jobstreet.com/job/910">Data Engineer</a>
          <time itemprop="datePosted" datetime="2026-99-99"></time>
        </article>
        <article>
          <a href="https://ph.jobstreet.com/job/911">Mobile Engineer</a>
          <span data-automation="jobListingDate">3h</span>
        </article>
        """
        counts: Counter[str] = Counter()

        listings = list(alert_listings(html, counts))

        invalid, unanchored = listings
        self.assertEqual(invalid.url, "https://ph.jobstreet.com/job/910")
        self.assertEqual(invalid.content, "Title: Data Engineer")
        self.assertEqual(unanchored.url, "https://ph.jobstreet.com/job/911")
        self.assertIn("Posting age: 3h", unanchored.content)
        self.assertGreaterEqual(counts["invalidJobDateCount"], 1)
        self.assertGreaterEqual(counts["unanchoredAgeCount"], 1)
