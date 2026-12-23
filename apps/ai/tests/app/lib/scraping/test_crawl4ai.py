from unittest import TestCase
from urllib.parse import parse_qs, urlparse

from app.lib.jobs_scraper.rules import get_job_source_from_url, get_source_job_id
from app.lib.scraping.crawl4ai import (
    CrawlResult,
    browser_settings,
    build_search_urls,
    extract_job_urls,
    is_blocked,
    normalize_job_url,
)
from app.modules.jobs_scraper.schemas import DEFAULT_JOB_SCRAPER_CONFIG


class BoardAccessTest(TestCase):
    def test_access_denials_and_rate_limits_stop_collection(self) -> None:
        for status in (401, 403, 429):
            with self.subTest(status=status):
                result = CrawlResult(
                    success=False,
                    url="https://ph.jobstreet.com/job/123",
                    status_code=status,
                )
                self.assertTrue(is_blocked(result))


class OnlineJobsTest(TestCase):
    def test_search_uses_configured_roles_and_all_employment_types(self) -> None:
        config = DEFAULT_JOB_SCRAPER_CONFIG.model_copy(
            update={"sources": ["OnlineJobs.ph"], "roles": ["React / Next.js"]}
        )
        urls = build_search_urls(config)
        self.assertEqual(len(urls), 1)
        parsed = urlparse(urls[0])
        self.assertEqual(parsed.netloc, "www.onlinejobs.ph")
        self.assertEqual(parsed.path, "/jobseekers/jobsearch")
        self.assertEqual(
            parse_qs(parsed.query),
            {
                "jobkeyword": ["React / Next.js"],
                "gig": ["on"],
                "partTime": ["on"],
                "fullTime": ["on"],
                "isFromJobsearchForm": ["1"],
            },
        )

    def test_extracts_deduplicated_listing_links_and_numeric_id(self) -> None:
        url = "https://www.onlinejobs.ph/jobseekers/job/full-stack-developer-1755576"
        result = CrawlResult.model_validate(
            {
                "success": True,
                "url": "https://www.onlinejobs.ph/jobseekers/jobsearch",
                "links": {
                    "internal": [
                        {"href": url},
                        {"href": f"{url}?tracking=search"},
                        {"href": "https://www.onlinejobs.ph/jobseekers/jobsearch"},
                    ]
                },
            }
        )
        self.assertEqual(extract_job_urls([result], "OnlineJobs.ph"), [url])
        self.assertEqual(get_job_source_from_url(url), "OnlineJobs.ph")
        self.assertEqual(get_source_job_id(url, "OnlineJobs.ph"), "1755576")
        self.assertEqual(
            normalize_job_url(url.replace("www.", ""), "OnlineJobs.ph"), url
        )

    def test_rejects_other_hosts_and_non_listing_paths(self) -> None:
        for url in (
            "https://onlinejobs.ph.example.com/jobseekers/job/developer-1755576",
            "https://www.onlinejobs.ph/jobseekers/jobsearch",
            "https://www.onlinejobs.ph/jobseekers/job/developer",
            "https://ph.jobstreet.com/job/1755576",
        ):
            with self.subTest(url=url):
                self.assertEqual(normalize_job_url(url, "OnlineJobs.ph"), "")


class OnlineJobsCrawlTest(TestCase):
    def test_keeps_onlinejobs_browser_settings_separate(self) -> None:
        self.assertEqual(browser_settings("LinkedIn").wait_until, "domcontentloaded")
        self.assertEqual(browser_settings("OnlineJobs.ph").wait_until, "networkidle")
        self.assertEqual(browser_settings("OnlineJobs.ph").timezone_id, "Asia/Manila")
