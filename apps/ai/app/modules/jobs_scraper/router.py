from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse

from app.core.exceptions import Crawl4AiUnavailableError
from app.core.logging import log_jobs_scraper
from app.modules.jobs_scraper.schemas import (
    AgentSubmission,
    PreparedScan,
    ScanRequest,
    ScanResult,
    ScanStep,
)
from app.modules.jobs_scraper.service import prepare_scan, scan_jobs

router = APIRouter(prefix="/jobs-scraper", tags=["jobs-scraper"])


# Streams NDJSON so the API can show progress: {"type":"step",...} lines, then exactly one
# {"type":"result"} or {"type":"error"} line. Failures arrive in-band because the 200 is already sent.
@router.post("/scan")
async def scan(request: ScanRequest) -> StreamingResponse:
    if request.mode == "agentic":
        raise HTTPException(422, "Agentic scans need a paired runner.")
    return _progress_response(request)


@router.post("/tasks")
async def task(request: ScanRequest) -> StreamingResponse:
    if request.mode != "agentic":
        raise HTTPException(422, "Expected an agentic scan.")
    return _progress_response(request)


def _progress_response(request: ScanRequest) -> StreamingResponse:
    scanned_at = request.scanned_at or datetime.now(UTC)

    if scanned_at.tzinfo is None:
        scanned_at = scanned_at.replace(tzinfo=UTC)

    return StreamingResponse(
        _stream_scan(request, scanned_at),
        media_type="application/x-ndjson",
        headers={"X-Jobs-Scan-Id": request.scan_id},
    )


async def _stream_scan(
    request: ScanRequest, scanned_at: datetime
) -> AsyncIterator[str]:
    queue: asyncio.Queue[dict[str, object] | None] = asyncio.Queue()

    async def on_step(step: ScanStep, count: int | None) -> None:
        await queue.put({"type": "step", "step": step, "count": count})

    async def run() -> ScanResult | PreparedScan:
        if request.mode == "agentic":
            async with asyncio.timeout(250):
                return await prepare_scan(request, on_step)
        return await scan_jobs(request, scanned_at, None, on_step)

    task = asyncio.create_task(run())
    task.add_done_callback(lambda _: queue.put_nowait(None))

    try:
        # Repeating the latest step lets the API close the stream on cancellation.
        latest: dict[str, object] = {"type": "step", "step": "SEARCHING", "count": None}
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=10)
            except TimeoutError:
                event = latest
            if event is None:
                break
            latest = event
            yield _line(event)

        try:
            result = task.result()
        except (Crawl4AiUnavailableError, TimeoutError, ValueError) as error:
            message, status = "The embedded browser is unavailable.", 503
            if isinstance(error, TimeoutError):
                message, status = "The scan timed out.", 504
            if isinstance(error, ValueError):
                message, status = "Check the listing URL and selected boards.", 422
            log_jobs_scraper(
                "error",
                "scan.failed",
                request.scan_id,
                {
                    "errorMessage": message,
                    "errorName": type(error).__name__,
                    "status": status,
                },
            )
            yield _line({"type": "error", "error": message, "status": status})
            return
        except Exception as error:
            log_jobs_scraper(
                "error",
                "scan.failed",
                request.scan_id,
                {"errorName": type(error).__name__, "status": 500},
            )
            yield _line(
                {"type": "error", "error": "The job scan failed.", "status": 500}
            )
            # Re-raise so unexpected bugs still reach error reporting.
            raise

        yield _line(
            {"type": "result", "result": result.model_dump(by_alias=True, mode="json")}
        )
    finally:
        # The API hung up (timeout or shutdown): stop crawling and extraction.
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


def _line(event: dict[str, object]) -> str:
    return json.dumps(event) + "\n"


@router.post("/results")
async def grade(submission: AgentSubmission) -> ScanResult:
    request = submission.request
    if (
        request.mode != "agentic"
        or not request.scanned_at
        or not request.scanned_at.tzinfo
    ):
        raise HTTPException(422, "Invalid agentic task.")
    return await scan_jobs(
        request, request.scanned_at, submission.prepared, evidence=submission.evidence
    )
