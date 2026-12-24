import json
from datetime import datetime
from typing import cast, final, override
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from app.lib.jobs_scraper.rules import get_job_rejection_reasons, infer_posted_at
from app.lib.scraping.discovery import normalize_job_url
from app.main import app
from app.modules.jobs_scraper.schemas import (
    DEFAULT_JOB_SCRAPER_CONFIG,
    DiscoveredJob,
    JobExtraction,
    OnScanStep,
    PreparedScan,
    ScanResult,
)
from app.modules.jobs_scraper.service import classify_scanned_jobs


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
        self.assertEqual(get_job_rejection_reasons(self.job, self.config, self.now), [])
        java_job = self.job.model_copy(
            update={
                "title": "Senior Backend Engineer",
                "work_mode": "Onsite",
                "level": "Senior",
                "summary": "Requires Java.",
            }
        )
        config = self.config.model_copy(
            update={
                "excluded_technologies": ["Java"],
                "required_technologies": ["React"],
            }
        )
        self.assertEqual(get_job_rejection_reasons(java_job, config, self.now), [])
        classified = classify_scanned_jobs(
            JobExtraction(jobs=[self.job], potential_jobs=[], rejected_jobs=[]),
            self.config,
            self.now,
        )
        self.assertEqual(classified[0][0], "MATCH")
        self.assertEqual(
            normalize_job_url(
                "https://www.linkedin.com/jobs/view/123?trackingId=abc",
                "LinkedIn",
            ),
            "https://www.linkedin.com/jobs/view/123",
        )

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

        async def fake_scan(*args: object) -> ScanResult:
            on_step = cast(OnScanStep, args[3])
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
