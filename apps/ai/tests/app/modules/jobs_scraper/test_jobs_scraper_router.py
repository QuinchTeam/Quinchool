import asyncio
import json
from unittest import IsolatedAsyncioTestCase
from unittest.mock import AsyncMock, patch

import httpx

from app.main import app
from app.modules.jobs_scraper.schemas import Listing


class ScanCheckpointTest(IsolatedAsyncioTestCase):
    async def test_long_scan_grades_one_snapshot_then_finishes_without_rereading(self):
        url = "https://www.linkedin.com/jobs/view/"
        release = asyncio.Event()

        async def read_board(source, targets, pages, counts, *_args):
            for key, link in targets.items():
                if key[1] == "2":
                    await release.wait()
                pages[key] = Listing(
                    url=link,
                    content="Title: Software Engineer\nLocation: Manila\nCompany: Example",
                    detail_read=True,
                )
                counts["acceptedCount"] += 1

        async def wait_for_checkpoint(tasks, **options):
            self.assertEqual(options["timeout"], 120)
            await asyncio.sleep(0)
            release.set()
            return set(), set(tasks)

        async with (
            asyncio.timeout(3),
            httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client,
        ):
            with (
                patch(
                    "app.lib.scraping.pages._read_board", side_effect=read_board
                ) as read,
                patch(
                    "app.lib.scraping.pages.asyncio.wait",
                    side_effect=wait_for_checkpoint,
                ),
                patch(
                    "app.modules.jobs_scraper.strategies.extract_cloudflare_json"
                ) as llm,
            ):
                response = await client.post(
                    "/jobs-scraper/scan",
                    json={
                        "scanId": "long-scan",
                        "discovery": "automatic",
                        "providers": ["codex"],
                        "config": {"sources": ["LinkedIn"]},
                        "includeCheckpoint": True,
                        "listings": [
                            {"url": url + str(i), "content": "Title: Developer"}
                            for i in range(1, 31)
                        ],
                    },
                )
        read.assert_awaited_once()
        llm.assert_not_called()
        events = [json.loads(line) for line in response.text.splitlines()]
        self.assertEqual(
            [event["type"] for event in events],
            ["step", "step", "checkpoint", "step", "result"],
        )
        checkpoint = events[2]["result"]
        final = events[-1]["result"]
        self.assertEqual(checkpoint["scanId"], final["scanId"])
        self.assertEqual(checkpoint["scannedAt"], final["scannedAt"])
        self.assertEqual(checkpoint["sourceIssues"][0]["source"], "LinkedIn")
        self.assertIn("interrupted", checkpoint["sourceIssues"][0]["message"])
        self.assertFalse(final["sourceIssues"])
        self.assertEqual(len(checkpoint["jobs"]), 30)
        self.assertEqual(len(final["jobs"]), 30)
        self.assertEqual(
            sum(job["company"] == "Example" for job in checkpoint["jobs"]), 1
        )
        self.assertTrue(all(job["company"] == "Example" for job in final["jobs"]))

    async def test_older_clients_receive_only_steps_and_a_final_result(self):
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            with (
                patch("app.lib.scraping.pages._read_board", new_callable=AsyncMock),
                patch("app.lib.scraping.pages.asyncio.wait") as wait,
            ):
                response = await client.post(
                    "/jobs-scraper/scan",
                    json={
                        "discovery": "automatic",
                        "providers": ["codex"],
                        "config": {"sources": ["LinkedIn"]},
                    },
                )
        wait.assert_not_called()
        events = [json.loads(line) for line in response.text.splitlines()]
        self.assertEqual(events[-1]["type"], "result")
        self.assertTrue(all(event["type"] == "step" for event in events[:-1]))

    async def test_checkpoint_validation_failure_does_not_cancel_final_grading(self):
        async def read_pages(request, on_step, on_snapshot):
            await on_step("READING", 1)
            with patch(
                "app.modules.jobs_scraper.service.prepare_documents",
                side_effect=ValueError("invalid partial evidence"),
            ):
                await on_snapshot({}, [])
            return {}, []

        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            with patch(
                "app.modules.jobs_scraper.service.read_listing_pages",
                side_effect=read_pages,
            ):
                response = await client.post(
                    "/jobs-scraper/scan",
                    json={
                        "discovery": "automatic",
                        "providers": ["codex"],
                        "config": {"sources": ["LinkedIn"]},
                        "includeCheckpoint": True,
                        "listings": [
                            {
                                "url": "https://www.linkedin.com/jobs/view/1",
                                "content": "Title: Developer\nLocation: Manila",
                            }
                        ],
                    },
                )
        events = [json.loads(line) for line in response.text.splitlines()]
        self.assertEqual(events[-1]["type"], "result")
        self.assertEqual(len(events[-1]["result"]["jobs"]), 1)
        self.assertTrue(all(event["type"] == "step" for event in events[:-1]))
