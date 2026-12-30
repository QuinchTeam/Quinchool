import json
from datetime import UTC, datetime, timedelta
from typing import final, override
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from app.lib.jobs_scraper.rules import infer_posted_at
from app.lib.scraping.discovery import normalize_job_url
from app.main import app
from app.modules.jobs_scraper.schemas import (
    DEFAULT_JOB_SCRAPER_CONFIG,
    DiscoveredJob,
    JobExtraction,
    JobScraperConfig,
    JobSourceIssue,
    Listing,
    OnScanStep,
    PreparedScan,
    ScanRequest,
    ScanResult,
)
from app.modules.jobs_scraper.service import classify_scanned_jobs, scan_jobs


class AutomaticScanTest(IsolatedAsyncioTestCase):
    async def test_empty_search_reports_agent_and_board_failures(self):
        blocked = JobSourceIssue(source="JobStreet", message="HTTP 403")
        for timeouts, expected in (
            ([], "no individual job links"),
            (["JobStreet"], "Search timed out"),
        ):
            request = ScanRequest(
                discovery="automatic",
                providers=["codex"],
                config=JobScraperConfig(sources=["JobStreet"]),
                timed_out_sources=timeouts,
            )
            with patch(
                "app.modules.jobs_scraper.service.read_listing_pages",
                return_value=({}, [blocked]),
            ):
                result = await scan_jobs(request, datetime.now(UTC))
            notes = " ".join(issue.message for issue in result.source_issues)
            self.assertIn(expected, notes)
            self.assertIn("HTTP 403", notes)

    async def test_jobstreet_denial_keeps_indexed_cards_across_levels_and_stacks(self):
        titles = [
            "Senior Full-Stack Developer",
            "Sr. Software Engineer",
            "Fullstack Java Developer - VueJS & React",
            ".Net Developer (SQL)",
            ".Net Developer (ASAP Joiner)",
            "Tech Lead – Full Stack",
            "Learning Tech Software Developer (Instructional Design & AI Learning Solutions)",
            "Junior Application Developer",
            "Mid Software Engineer",
        ]
        request = ScanRequest.model_validate(
            {
                "discovery": "automatic",
                "providers": ["codex"],
                "config": {
                    "sources": ["JobStreet"],
                    "roles": ["Mobile Developer"],
                    "excludedLevels": ["Junior", "Mid", "Senior", "Lead"],
                    "excludedTechnologies": ["Java", ".NET"],
                    "philippinesWorkModes": ["Remote"],
                },
                "listings": [
                    {
                        "url": f"https://ph.jobstreet.com/job/{i}?origin=cardTitle&type=standard",
                        "content": f"Title: {title}\nLocation: Bonifacio Global City, Metro Manila (Hybrid)\nPosting age: 57m ago",
                    }
                    for i, title in enumerate(titles, 1)
                ],
            }
        )
        paths = []

        def respond(req):
            paths.append(req.url.path)
            if req.url.path == "/robots.txt":
                return httpx.Response(200, text="User-agent: *\nAllow: /")
            return httpx.Response(403)

        client = httpx.AsyncClient
        with (
            patch(
                "app.lib.scraping.pages.httpx.AsyncClient",
                side_effect=lambda **kwargs: client(
                    transport=httpx.MockTransport(respond), **kwargs
                ),
            ),
            patch("app.lib.scraping.pages.asyncio.sleep", new_callable=AsyncMock),
        ):
            result = await scan_jobs(request, datetime.now(UTC))
        self.assertEqual(len(paths), 2)
        self.assertIn("HTTP 403", result.source_issues[0].message)
        self.assertEqual([job.title for job in result.jobs], titles)
        self.assertTrue(all(job.classification == "POTENTIAL" for job in result.jobs))
        self.assertTrue(all(job.posted_date is None for job in result.jobs))
        self.assertTrue(all(job.work_mode == "Hybrid" for job in result.jobs))
        self.assertIn("Java", result.jobs[2].matched_skills)
        self.assertIn(".NET", result.jobs[3].matched_skills)

    async def test_philippine_boards_qualify_without_a_city(self):
        request = ScanRequest(
            discovery="automatic",
            config=DEFAULT_JOB_SCRAPER_CONFIG,
            alert_html=[
                """
                <article><a href="https://www.onlinejobs.ph/jobseekers/job/dev-5">Developer</a>
                  <p>DATE UPDATED</p><p>Dec 26, 2026</p></article>
                <article><a href="https://ph.jobstreet.com/job/5">Developer</a>
                  <p>Posted: Dec 26, 2026</p></article>
                <article><a href="https://www.linkedin.com/jobs/view/5">Developer</a>
                  <p>Posted: Dec 26, 2026</p></article>
                """
            ],
        )
        result = await scan_jobs(
            request, datetime.fromisoformat("2026-12-26T12:00:00+08:00")
        )
        jobs = {job.source: job for job in result.jobs}
        self.assertEqual(set(jobs), {"JobStreet", "OnlineJobs.ph", "LinkedIn"})
        for job in jobs.values():
            self.assertEqual(
                job.country, "Unknown" if job.source == "LinkedIn" else "Philippines"
            )
            self.assertEqual(job.location, "Unknown")
        self.assertEqual(jobs["OnlineJobs.ph"].listing_updated_date, "2026-12-26")
        self.assertIsNone(jobs["OnlineJobs.ph"].posted_date)
        self.assertEqual(jobs["JobStreet"].posted_date, "2026-12-26")
        self.assertFalse(result.source_issues)

    async def test_listing_pages_supply_missing_fields_before_grading(self):
        now = datetime.fromisoformat("2026-12-26T12:00:00+08:00")
        started = now - timedelta(minutes=3)
        url = "https://ph.jobstreet.com/job/"
        request = ScanRequest(
            discovery="automatic",
            config=JobScraperConfig(sources=["JobStreet"]),
            listings=[
                Listing(url=url + "1", content="Title: Old title\nSkills: Docker"),
                Listing(url=url + "1/apply", content="Title: Developer\nLevel: Junior"),
                Listing(url=url + "2", content="Title: Developer\nPosting age: 2h ago"),
                Listing(
                    url=url + "3",
                    content="Title: Developer\nLocation: Manila\nPosted: 2026-12-26",
                ),
                Listing(
                    url=url + "4",
                    content="Title: Developer\nLocation: Cebu\nPosted: 2026-12-26",
                ),
                Listing(
                    url=url + "5",
                    content="Title: Developer\nCountry: PH\nPosted: 2026-12-26",
                ),
            ],
        )
        paths = []
        steps = []

        async def progress(step, count):
            steps.append(step)

        def respond(req):
            paths.append(req.url.path)
            self.assertEqual(steps[-1], "READING")
            if req.url.path == "/robots.txt":
                return httpx.Response(200, text="User-agent: *\nAllow: /")
            if req.url.path == "/job/1":
                return httpx.Response(
                    200,
                    html="""
                    <h1>Software Engineer</h1>
                    <div data-automation="job-detail-location">Makati</div>
                    <div data-automation="job-detail-date">Posted 3h ago</div>
                    <div data-automation="advertiser-name">Acme</div>
                    <div data-automation="jobAdDetails">Build Python APIs.</div>
                """,
                )
            if req.url.path == "/job/2":
                return httpx.Response(
                    200,
                    html='<h1>Developer</h1><span itemprop="jobLocation">Cebu</span>',
                )
            if req.url.path == "/job/3":
                return httpx.Response(
                    200, html="<h1>Developer</h1><p>Posted: 2026-12-25</p>"
                )
            if req.url.path == "/job/5":
                return httpx.Response(
                    200,
                    html="""
                    <script type="application/ld+json">
                    {"@type":"JobPosting","title":"Developer",
                     "jobLocation":{"address":{"addressCountry":"US"}}}
                    </script>
                """,
                )
            return httpx.Response(404)

        client = httpx.AsyncClient
        with (
            patch(
                "app.lib.scraping.pages.httpx.AsyncClient",
                side_effect=lambda **kw: client(
                    transport=httpx.MockTransport(respond), **kw
                ),
            ),
            patch("app.lib.scraping.pages.asyncio.sleep", new_callable=AsyncMock),
            patch("app.lib.scraping.pages.datetime", wraps=datetime) as reader_clock,
            patch(
                "app.modules.jobs_scraper.service.datetime", wraps=datetime
            ) as service_clock,
        ):
            reader_clock.now.return_value = now
            service_clock.now.return_value = now
            result = await scan_jobs(request, started, on_step=progress)

        self.assertEqual(
            paths, ["/robots.txt", "/job/1", "/job/2", "/job/3", "/job/4", "/job/5"]
        )
        self.assertEqual(steps[-1], "ANALYZING")
        self.assertEqual(result.scanned_at, started)
        self.assertEqual(result.document_count, 5)
        jobs = {job.source_job_id: job for job in result.jobs}
        self.assertEqual(set(jobs), {"1", "2", "3", "4"})
        self.assertIsNone(jobs["2"].posted_date)
        self.assertEqual(jobs["2"].posted_text, "2h ago")
        self.assertIsNone(jobs["3"].posted_date)
        self.assertIn("conflicting dates", " ".join(jobs["3"].review_reasons))
        self.assertIn("detail page was unavailable", " ".join(jobs["4"].review_reasons))
        self.assertEqual(jobs["1"].title, "Software Engineer")
        self.assertEqual(jobs["1"].company, "Acme")
        self.assertEqual(jobs["1"].location, "Makati")
        self.assertEqual(jobs["1"].level, "Junior")
        self.assertEqual(jobs["1"].posted_date, "2026-12-26")
        self.assertIsNone(jobs["1"].posted_at)
        self.assertIn("Python", jobs["1"].matched_skills)
        self.assertIn("Docker", jobs["1"].matched_skills)
        issues = " ".join(issue.message for issue in result.source_issues)
        self.assertIn("4 of 5", issues)
        self.assertNotIn("relative age", issues)
        self.assertIn("outside the Philippine search", issues)

    async def test_pasted_and_saved_only_scans_skip_the_reader(self):
        config = JobScraperConfig(sources=["JobStreet"])
        listing = Listing(
            url="https://ph.jobstreet.com/job/1", content="Title: Developer"
        )
        requests = [
            ScanRequest(config=config, listings=[listing]),
            ScanRequest(
                config=config,
                discovery="google",
                search_text=f"{listing.url} Developer",
            ),
            ScanRequest(
                config=config,
                discovery="automatic",
                alert_html=[
                    f'<article><a href="{listing.url}">Developer</a><p>Posted: 2026-12-26</p></article>'
                ],
            ),
        ]
        with patch("app.modules.jobs_scraper.service.read_listing_pages") as reader:
            for request in requests:
                await scan_jobs(
                    request, datetime.fromisoformat("2026-12-26T12:00:00+08:00")
                )
            reader.assert_not_awaited()


@final
class JobsScraperTest(IsolatedAsyncioTestCase):
    @override
    def setUp(self) -> None:
        self.config = DEFAULT_JOB_SCRAPER_CONFIG.model_copy(deep=True)  # pyright: ignore[reportUninitializedInstanceVariable]
        self.now = datetime.fromisoformat("2026-08-02T14:00:00+08:00")  # pyright: ignore[reportUninitializedInstanceVariable]
        self.job = DiscoveredJob(  # pyright: ignore[reportUninitializedInstanceVariable]
            title="Mid-Level Full Stack Engineer",
            company="Example",
            location="Makati, Philippines",
            country="Philippines",
            work_mode="Hybrid",
            level="Mid",
            source="LinkedIn",
            url="https://www.linkedin.com/jobs/view/123",
            posted_date="2026-08-02",
            posted_at=None,
            posted_text="2 hours ago",
            summary="Build React and FastAPI products backed by PostgreSQL.",
            matched_skills=["React", "FastAPI", "PostgreSQL"],
        )

    def test_grades_and_normalizes_jobs(self) -> None:
        invalid = self.job.model_copy(update={"url": "https://example.com/jobs/view/5"})
        result = JobExtraction(jobs=[self.job, self.job, invalid], potential_jobs=[])
        self.assertEqual(classify_scanned_jobs(result, self.config), [self.job])
        self.assertEqual(
            classify_scanned_jobs(result, JobScraperConfig(sources=["JobStreet"])),
            [],
        )
        self.assertEqual(
            normalize_job_url(
                "https://www.linkedin.com/jobs/view/123?trackingId=abc",
                "LinkedIn",
            ),
            "https://www.linkedin.com/jobs/view/123",
        )

    async def test_unrecognized_title_stays_available_for_manual_review(self) -> None:
        request = ScanRequest(
            discovery="automatic",
            config=self.config,
            listings=[
                Listing(
                    url=self.job.url,
                    content="Title: Technical Lead\nLocation: Mandaluyong\nJava and Kafka",
                )
            ],
        )
        with patch(
            "app.modules.jobs_scraper.service.read_listing_pages", return_value=({}, [])
        ):
            result = await scan_jobs(request, self.now)
        self.assertEqual([job.classification for job in result.jobs], ["POTENTIAL"])
        self.assertEqual(result.jobs[0].matched_skills, ["Java", "Kafka"])
        self.assertNotIn("coding role", " ".join(result.jobs[0].review_reasons))

    def test_infers_posted_at_from_relative_label(self) -> None:
        def classify(posted_text: str) -> str | None:
            return infer_posted_at(posted_text, self.now)

        self.assertEqual(classify("2 hours ago"), "2026-08-02T12:00:00+08:00")
        self.assertEqual(classify("22h ago"), "2026-08-01T16:00:00+08:00")
        self.assertEqual(classify("35 mins ago"), "2026-08-02T13:25:00+08:00")
        self.assertIsNone(classify("2d ago"))

    async def test_scan_endpoint_streams_steps_then_camel_case_result(self) -> None:
        result = ScanResult(
            scan_id="scan-1",
            scanned_at=self.now,
            document_count=0,
            jobs=[],
            source_issues=[],
        )

        async def fake_scan(
            *args: object, on_step: OnScanStep, **kwargs: object
        ) -> ScanResult:
            await on_step("SEARCHING", None)
            await on_step("READING", 3)
            return result

        with patch("app.modules.jobs_scraper.router.scan_jobs", new=fake_scan):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/jobs-scraper/scan",
                    json={
                        "scanId": "scan-1",
                        "scannedAt": self.now.isoformat(),
                        "config": self.config.model_dump(by_alias=True),
                    },
                )

        events = [json.loads(line) for line in response.text.splitlines()]
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["content-type"], "application/x-ndjson")
        self.assertEqual(response.headers["X-Jobs-Scan-Id"], "scan-1")
        self.assertEqual(
            events[:2],
            [
                {"type": "step", "step": "SEARCHING", "count": None},
                {"type": "step", "step": "READING", "count": 3},
            ],
        )
        self.assertEqual(events[2]["type"], "result")
        self.assertEqual(events[2]["result"]["scanId"], "scan-1")
        self.assertEqual(events[2]["result"]["documentCount"], 0)

    async def test_task_stream_returns_prepared_documents(self) -> None:
        prepared = PreparedScan(documents=[], source_issues=[])
        with patch(
            "app.modules.jobs_scraper.router.prepare_scan",
            new=AsyncMock(return_value=prepared),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                response = await client.post(
                    "/jobs-scraper/tasks",
                    json={
                        "mode": "agentic",
                        "scanId": "task-1",
                        "config": self.config.model_dump(by_alias=True),
                    },
                )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["X-Jobs-Scan-Id"], "task-1")
        self.assertEqual(response.headers["content-type"], "application/x-ndjson")
        self.assertEqual(
            response.json(),
            {"type": "result", "result": {"documents": [], "sourceIssues": []}},
        )

    async def test_wrong_mode_fails_before_stream_starts(self) -> None:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            for path, mode in [("scan", "agentic"), ("tasks", "rule-based")]:
                response = await client.post(
                    f"/jobs-scraper/{path}",
                    json={
                        "mode": mode,
                        "config": self.config.model_dump(by_alias=True),
                    },
                )
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("X-Jobs-Scan-Id", response.headers)

    async def test_scan_endpoint_maps_timeout(self) -> None:
        with patch(
            "app.modules.jobs_scraper.router.scan_jobs",
            new=AsyncMock(side_effect=TimeoutError()),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://test",
            ) as client:
                response = await client.post(
                    "/jobs-scraper/scan",
                    json={
                        "scanId": "scan-2",
                        "config": self.config.model_dump(by_alias=True),
                    },
                )

        # The stream has already started, so the failure arrives as the last line.
        event = json.loads(response.text.splitlines()[-1])
        self.assertEqual(response.headers["X-Jobs-Scan-Id"], "scan-2")
        self.assertEqual(
            event,
            {
                "type": "error",
                "error": "The scan timed out.",
                "status": 504,
            },
        )

    async def test_scan_endpoint_does_not_hide_unexpected_failure(self) -> None:
        with patch(
            "app.modules.jobs_scraper.router.scan_jobs",
            new=AsyncMock(side_effect=RuntimeError("unexpected failure")),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://test",
            ) as client:
                with self.assertRaisesRegex(RuntimeError, "unexpected failure"):
                    _ = await client.post(
                        "/jobs-scraper/scan",
                        json={
                            "scanId": "scan-3",
                            "config": self.config.model_dump(by_alias=True),
                        },
                    )
