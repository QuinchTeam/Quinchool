from datetime import UTC, datetime, timedelta
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from app.lib.scraping.pages import MAX_PAGE_BYTES, read_listing_pages
from app.modules.jobs_scraper.schemas import JobScraperConfig, Listing, ScanRequest

JOBSTREET = "https://ph.jobstreet.com/job/"
LINKEDIN = "https://www.linkedin.com/jobs/view/"
LINKEDIN_SEARCH = (
    "https://www.linkedin.com/jobs/search/"
    "?keywords=Software%20Engineer&location=Philippines&f_TPR=r604800"
)
LINKEDIN_CARD = """
<li><div class="job-search-card">
  <a href="/jobs/view/software-engineer-31">Software Engineer</a>
  <span class="job-search-card__location">Tacloban, Leyte</span>
  <time class="job-search-card__listdate--new" datetime="2026-12-26">1 hour ago</time>
</div></li>
"""
ONLINEJOBS = "https://www.onlinejobs.ph/jobseekers/job/"
NOW = datetime(2026, 12, 26, 4, 0, tzinfo=UTC)
DETAIL = '<h1>Software Engineer</h1><span itemprop="jobLocation">Manila</span>'


def search(*urls: str, sources=None, **options) -> ScanRequest:
    return ScanRequest(
        config=JobScraperConfig(sources=sources or ["JobStreet"]),
        discovery=options.pop("discovery", "automatic"),
        listings=[
            Listing(url=url, content="Title: Developer\nPosted: 2026-12-26")
            for url in urls
        ],
        **options,
    )


class PageReaderTest(IsolatedAsyncioTestCase):
    def setUp(self):
        self.requests = []
        self.responses = {}
        self.rules = "User-agent: *\nAllow: /"
        self.sleep = self.enterContext(
            patch("app.lib.scraping.pages.asyncio.sleep", new_callable=AsyncMock)
        )
        clock = self.enterContext(
            patch("app.lib.scraping.pages.datetime", wraps=datetime)
        )
        clock.now.return_value = NOW
        client = httpx.AsyncClient
        self.enterContext(
            patch(
                "app.lib.scraping.pages.httpx.AsyncClient",
                side_effect=lambda **kwargs: client(
                    transport=httpx.MockTransport(self.respond), **kwargs
                ),
            )
        )

    def respond(self, request):
        self.requests.append(str(request.url))
        self.assertEqual(request.method, "GET")
        self.assertNotIn("cookie", request.headers)
        self.assertNotIn("authorization", request.headers)
        self.assertTrue(request.headers["user-agent"].startswith("Quinchool/"))
        response = self.responses.get(str(request.url))
        if isinstance(response, Exception):
            raise response
        if response is not None:
            return response
        if request.url.path == "/robots.txt":
            return httpx.Response(200, text=self.rules, headers={"Set-Cookie": "a=1"})
        return httpx.Response(200, html=DETAIL, headers={"Set-Cookie": "b=2"})

    async def test_reads_all_unique_jobs_including_dated_results_up_to_board_cap(self):
        urls = [JOBSTREET + str(i) for i in range(1, 33)]
        request = search(
            JOBSTREET + "1/apply?tracking=x",
            JOBSTREET + "1#details",
            *urls,
            "https://ph.jobstreet.com/search",
            "https://ph.jobstreet.com.example.org/job/1",
            "https://user@ph.jobstreet.com/job/3",
            "http://ph.jobstreet.com/job/99",
            LINKEDIN + "1",
        )
        progress = AsyncMock()
        pages, issues = await read_listing_pages(request, progress)
        progress.assert_awaited_once_with("READING", 30)
        self.assertEqual(
            self.requests, ["https://ph.jobstreet.com/robots.txt", *urls[:30]]
        )
        self.assertEqual(len(pages), 30)
        self.assertIn("Location: Manila", pages["JobStreet", "30"].content)
        self.assertEqual(issues, [])

    async def test_crawl_rules_and_same_numeric_ids_are_board_specific(self):
        self.responses["https://ph.jobstreet.com/robots.txt"] = httpx.Response(
            200, text="User-agent: *\nDisallow: /"
        )
        self.rules = "User-agent: *\nCrawl-delay: 5\nDisallow: /jobseekers/job/9"
        request = search(
            JOBSTREET + "7",
            ONLINEJOBS + "developer-7",
            ONLINEJOBS + "9",
            sources=["JobStreet", "OnlineJobs.ph"],
        )
        pages, issues = await read_listing_pages(request)
        self.assertEqual(list(pages), [("OnlineJobs.ph", "7")])
        self.assertNotIn(JOBSTREET + "7", self.requests)
        self.assertNotIn(ONLINEJOBS + "9", self.requests)
        self.assertGreater(self.sleep.await_args.args[0], 4)
        self.assertIn("restricts", issues[0].message)
        self.assertIn("1 of 2", issues[1].message)

    async def test_one_same_id_redirect_drops_tracking_and_rechecks_rules(self):
        self.rules = "User-agent: *\nDisallow: /jobseekers/job/hidden-"
        for identifier, destination in (
            ("1", "/jobseekers/job/developer-1?tracking=abc"),
            ("2", "/jobseekers/job/hidden-2"),
            ("3", "https://example.com/jobseekers/job/developer-3"),
            ("4", "/jobseekers/job/developer-444"),
            ("5", "/login"),
            ("6", "/jobseekers/job/first-6"),
            ("first-6", "/jobseekers/job/second-6"),
        ):
            self.responses[ONLINEJOBS + identifier] = httpx.Response(
                302, headers={"Location": destination}
            )
        urls = [ONLINEJOBS + str(i) for i in range(1, 7)]
        pages, issues = await read_listing_pages(
            search(*urls, sources=["OnlineJobs.ph"])
        )
        self.assertEqual(
            self.requests,
            [
                "https://www.onlinejobs.ph/robots.txt",
                urls[0],
                ONLINEJOBS + "developer-1",
                *urls[1:],
                ONLINEJOBS + "first-6",
            ],
        )
        self.assertEqual(list(pages), [("OnlineJobs.ph", "1")])
        self.assertIn("1 of 6", issues[0].message)

    async def test_page_failures_keep_later_jobs_and_rate_limits_stop_that_board(self):
        self.responses.update(
            {
                JOBSTREET + "1": httpx.ReadTimeout("timeout"),
                JOBSTREET + "2": httpx.Response(200, json={"name": "other"}),
                JOBSTREET + "3": httpx.Response(
                    200,
                    html=DETAIL,
                    headers={
                        "Content-Length": str(MAX_PAGE_BYTES + 1),
                    },
                ),
                JOBSTREET + "4": httpx.Response(200, html="<p>Listing unavailable</p>"),
                JOBSTREET + "6": httpx.Response(429),
            }
        )
        request = search(*(JOBSTREET + str(i) for i in range(1, 8)))
        with patch("app.lib.scraping.pages.log_jobs_scraper") as log:
            pages, issues = await read_listing_pages(request)
        self.assertEqual(list(pages), [("JobStreet", "5")])
        self.assertNotIn(JOBSTREET + "7", self.requests)
        self.assertIn("1 of 7", issues[0].message)
        counts = log.call_args.args[3]
        self.assertEqual(counts["timeoutCount"], 1)
        self.assertEqual(counts["blockedCount"], 1)
        self.assertEqual(counts["emptyPageCount"], 1)
        self.assertEqual(counts["failedCount"], 2)
        self.assertEqual(counts["fallbackCount"], 6)
        self.assertNotIn(JOBSTREET, str(log.call_args))

    async def test_cached_age_uses_the_older_header_and_rejects_invalid_age(self):
        html = '<h1>Developer</h1><div data-automation="job-detail-date">Posted 2h ago</div>'
        self.responses[JOBSTREET + "1"] = httpx.Response(
            200,
            html=html,
            headers={"Age": "60", "Date": "Sat, 26 Dec 2026 03:00:00 GMT"},
        )
        self.responses[JOBSTREET + "2"] = httpx.Response(
            200, html=html, headers={"Age": "invalid"}
        )
        pages, _ = await read_listing_pages(search(JOBSTREET + "1", JOBSTREET + "2"))
        self.assertIn(
            "Snapshot: 2026-12-26T03:00:00+00:00", pages["JobStreet", "1"].content
        )
        self.assertNotIn("Snapshot:", pages["JobStreet", "2"].content)

    async def test_retries_use_spare_slots_and_do_not_fabricate_failed_results(self):
        self.responses[JOBSTREET + "3"] = httpx.Response(
            200,
            html='<script type="application/ld+json">{"@type":"JobPosting","url":"/job/3","datePosted":"2026-12-25"}</script>',
        )
        self.responses[JOBSTREET + "4"] = httpx.Response(404)
        request = search(
            JOBSTREET + "1",
            providers=["codex"],
            retry_listings=[
                Listing(url=url, content="Title: Saved Engineer")
                for url in (
                    JOBSTREET + "1",
                    JOBSTREET + "3",
                    JOBSTREET + "4",
                    LINKEDIN + "7",
                )
            ],
        )
        pages, _ = await read_listing_pages(request)
        self.assertEqual(set(pages), {("JobStreet", "1"), ("JobStreet", "3")})
        self.assertEqual(self.requests.count(JOBSTREET + "1"), 1)
        self.assertNotIn(LINKEDIN + "7", self.requests)
        self.assertTrue(pages["JobStreet", "3"].detail_read)
        self.assertIn("Title: Saved Engineer", pages["JobStreet", "3"].content)
        self.assertIn("Posted: 2026-12-25", pages["JobStreet", "3"].content)
        self.assertLess(
            self.requests.index(JOBSTREET + "1"), self.requests.index(JOBSTREET + "3")
        )

    async def test_automatic_search_uses_public_cards_without_agent_links(self):
        self.rules = "User-agent: *\nDisallow: *?\nDisallow: /job/12$"
        self.responses["https://ph.jobstreet.com/programmer-jobs"] = httpx.Response(
            200,
            html=f"""
              <article><a href="/job/11?ref=search">Programmer</a>
                <span>Posted 2h ago</span></article>
              <article><a href="/job/12">Developer</a>
                <span>Posted 3h ago</span></article>
              <article><a href="/job/13">Developer</a>
                <span>Posted 8d ago</span></article>
              <article><a href="{ONLINEJOBS}dev-14">Developer</a>
                <span>Posted 2h ago</span></article>
            """,
        )
        pages, issues = await read_listing_pages(search(providers=["codex"]))
        self.assertEqual(set(pages), {("JobStreet", "11"), ("JobStreet", "12")})
        self.assertEqual(pages["JobStreet", "11"].url, JOBSTREET + "11")
        self.assertIn("Location: Manila", pages["JobStreet", "11"].content)
        self.assertIn("Posting age: 3h ago", pages["JobStreet", "12"].content)
        self.assertIn(JOBSTREET + "11", self.requests)
        self.assertNotIn(JOBSTREET + "12", self.requests)
        self.assertNotIn(JOBSTREET + "13", self.requests)
        self.assertTrue(all("?" not in url for url in self.requests))
        self.assertIn("1 of 2", issues[0].message)

    async def test_jobstreet_keeps_linked_cards_before_a_verification_page(self):
        board = "https://ph.jobstreet.com"
        self.responses[board + "/fullstack-jobs"] = httpx.Response(
            200,
            html="""
              <article data-job-id="31">
                <h3><a href="/job/31?origin=cardTitle&amp;type=standard">Tech Lead – Full Stack</a></h3>
                <span data-automation="jobCompany">enablesGROUP</span>
                <span data-automation="jobLocation">Ortigas, Metro Manila (Hybrid)</span>
                <span data-automation="jobListingDate">17h ago</span>
              </article>
            """,
        )
        self.responses[board + "/.net-developer-jobs"] = httpx.Response(
            200, html="<title>Just a moment...</title>"
        )
        pages, issues = await read_listing_pages(search(providers=["codex"]))
        self.assertEqual(self.requests[-1], board + "/.net-developer-jobs")
        self.assertEqual(list(pages), [("JobStreet", "31")])
        card = pages["JobStreet", "31"]
        self.assertEqual(card.url, JOBSTREET + "31")
        self.assertIn("Title: Tech Lead – Full Stack", card.content)
        self.assertIn("Company: enablesGROUP", card.content)
        self.assertIn("Posting age: 17h ago | Snapshot:", card.content)
        self.assertIn("sign-in or verification", issues[0].message)

    async def test_jobstreet_prioritizes_fresh_cards_over_a_full_batch_of_links(self):
        self.responses["https://ph.jobstreet.com/.net-developer-jobs"] = httpx.Response(
            200,
            html="""
              <article><a href="/job/31">.Net Developer (SQL)</a>
                <span data-automation="jobListingDate">57m ago</span></article>
            """,
        )
        self.responses[JOBSTREET + "31"] = httpx.Response(200, html="<h1>Sign in</h1>")
        urls = [JOBSTREET + str(i) for i in range(1, 31)]
        pages, issues = await read_listing_pages(search(*urls, providers=["codex"]))
        self.assertEqual(
            [url for url in self.requests if url.startswith(JOBSTREET)],
            [JOBSTREET + "31"],
        )
        self.assertIn(".Net Developer (SQL)", pages["JobStreet", "31"].content)
        self.assertIn("sign-in or verification", issues[0].message)

    async def test_linkedin_reads_the_public_card_and_same_id_description_once(self):
        detail = LINKEDIN + "software-engineer-31"
        self.responses[LINKEDIN_SEARCH] = httpx.Response(200, html=LINKEDIN_CARD)
        self.responses[detail] = httpx.Response(
            200,
            html="""
            <h1>Software Engineer</h1>
            <span class="posted-time-ago__text">1 hour ago</span>
            <div class="show-more-less-html__markup">Build Python APIs.</div>
            """,
        )
        request = search(sources=["LinkedIn"], providers=["codex"])
        request.listings = [
            Listing(url=LINKEDIN + "31", content="Title: Software Engineer")
        ]
        pages, issues = await read_listing_pages(request)
        self.assertEqual(self.requests, [LINKEDIN_SEARCH, detail])
        self.assertGreater(self.sleep.await_args.args[0], 5)
        self.assertFalse(issues)
        text = pages["LinkedIn", "31"].content
        self.assertIn("Posted: 2026-12-26", text)
        self.assertIn(
            "Posting age: 1 hour ago | Snapshot: 2026-12-26T04:00:00+00:00", text
        )
        self.assertIn("Location: Tacloban, Leyte", text)
        self.assertIn("Build Python APIs.", text)

    async def test_linkedin_prioritizes_dated_cards_and_keeps_them_on_rate_limit(self):
        detail = LINKEDIN + "software-engineer-31"
        self.responses[LINKEDIN_SEARCH] = httpx.Response(200, html=LINKEDIN_CARD)
        self.responses[detail] = httpx.Response(429)
        urls = [LINKEDIN + str(i) for i in range(1, 31)]
        pages, issues = await read_listing_pages(
            search(*urls, sources=["LinkedIn"], providers=["codex"])
        )
        self.assertEqual(self.requests, [LINKEDIN_SEARCH, detail])
        self.assertIn("Posted: 2026-12-26", pages["LinkedIn", "31"].content)
        self.assertIn("HTTP 429", issues[0].message)
        self.assertIn("0 of 30", issues[0].message)

    async def test_linkedin_stops_on_login_redirect_or_verification_page(self):
        for response in (
            httpx.Response(
                302, headers={"Location": "https://www.linkedin.com/authwall"}
            ),
            httpx.Response(200, html="<title>Security Verification | LinkedIn</title>"),
            httpx.Response(200, html="<h1>Sign in to view more jobs</h1>"),
        ):
            self.requests.clear()
            self.responses[LINKEDIN + "1"] = response
            pages, issues = await read_listing_pages(
                search(LINKEDIN + "1", LINKEDIN + "2", sources=["LinkedIn"])
            )
            self.assertEqual(self.requests, [LINKEDIN + "1"])
            self.assertEqual(pages, {})
            self.assertIn("sign-in or verification", issues[0].message)

    async def test_linkedin_search_denial_stops_before_any_indexed_detail(self):
        self.responses[LINKEDIN_SEARCH] = httpx.Response(403)
        pages, issues = await read_listing_pages(
            search(LINKEDIN + "1", sources=["LinkedIn"], providers=["codex"])
        )
        self.assertEqual(self.requests, [LINKEDIN_SEARCH])
        self.assertFalse(pages)
        self.assertIn("HTTP 403", issues[0].message)

    async def test_older_original_on_board_stays_with_matching_update(self):
        source = "OnlineJobs.ph"
        results = "https://www.onlinejobs.ph/jobseekers/jobsearch?jobkeyword=developer"
        self.responses[results] = httpx.Response(
            200,
            html="""
              <div class="jobpost-cat-box">
                <a href="/jobseekers/job/dev-7">Developer</a>
                <p>Posted on 2026-12-23 01:00:00</p>
              </div>
            """,
        )
        self.responses[ONLINEJOBS + "dev-7"] = httpx.Response(
            200, html="<h1>Developer</h1><h3>DATE UPDATED</h3><p>Dec 26, 2026</p>"
        )
        pages, _ = await read_listing_pages(
            search(ONLINEJOBS + "dev-7", sources=[source], providers=["codex"])
        )
        self.assertIn("Updated: Dec 26, 2026", pages[source, "7"].content)
        self.assertIn("Posted: 2026-12-23", pages[source, "7"].content)

    async def test_unreadable_rules_block_requests_and_missing_rules_allow_them(self):
        robots = "https://ph.jobstreet.com/robots.txt"
        self.responses[robots] = httpx.Response(503)
        pages, issues = await read_listing_pages(search(JOBSTREET + "1"))
        self.assertEqual((pages, self.requests), ({}, [robots]))
        self.assertIn("0 of 1", issues[0].message)
        self.responses[robots] = httpx.Response(404)
        pages, issues = await read_listing_pages(search(JOBSTREET + "1"))
        self.assertIn(("JobStreet", "1"), pages)
        self.assertFalse(issues)

    async def test_expired_search_and_offline_inputs_never_contact_boards(self):
        for request in (
            search(JOBSTREET + "1", discovery="listing"),
            search(JOBSTREET + "2", discovery="google"),
            search(alert_html=[f'<a href="{JOBSTREET}3">Developer</a>']),
            search(JOBSTREET + "4", scanned_at=NOW - timedelta(minutes=10)),
        ):
            pages, _ = await read_listing_pages(request)
            self.assertFalse(pages)
        self.assertEqual(self.requests, [])
