from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.routing import APIRoute

from app.core.request_telemetry import record_failure, record_scan
from app.core.telemetry import annotate, domain_span
from app.modules.jobs_scraper.schemas import (
    AgentSubmission,
    PreparedScan,
    ScanCheckpoint,
    ScanComplete,
    ScanEvent,
    ScanFailure,
    ScanProgress,
    ScanRequest,
    ScanResult,
    ScanStep,
)
from app.modules.jobs_scraper.service import prepare_scan, scan_jobs


class ScanRoute(APIRoute):
    def get_route_handler(self):
        handle = super().get_route_handler()

        async def respond(request: Request) -> Response:
            response = await handle(request)
            # Retain the existing NDJSON media type for the API client.
            if response.headers.get("content-type") == "application/jsonl":
                response.headers["content-type"] = "application/x-ndjson"
            return response

        return respond


router = APIRouter(prefix="/jobs-scraper", tags=["jobs-scraper"], route_class=ScanRoute)


# Validate before FastAPI commits the streaming response headers.
async def _progress_request(
    payload: ScanRequest, request: Request, response: Response
) -> ScanRequest:
    agentic = request.scope["route"].name == "task"
    record_scan(payload.scan_id)
    if agentic and payload.mode != "agentic":
        raise HTTPException(422, "Expected an agentic scan.")
    if not agentic and payload.mode == "agentic":
        raise HTTPException(422, "Agentic scans need a paired runner.")
    response.headers["X-Jobs-Scan-Id"] = payload.scan_id
    return payload


# After HTTP 200, only the terminal NDJSON record can report a scan failure.
@router.post("/scan", name="scan")
@router.post("/tasks", name="task")
async def stream_scan(
    request: Annotated[ScanRequest, Depends(_progress_request)],
) -> AsyncIterator[ScanEvent]:
    scanned_at = request.scanned_at or datetime.now(UTC)
    if scanned_at.tzinfo is None:
        scanned_at = scanned_at.replace(tzinfo=UTC)

    queue: asyncio.Queue[ScanProgress | ScanCheckpoint | None] = asyncio.Queue()

    async def on_step(step: ScanStep, count: int | None) -> None:
        await queue.put(ScanProgress(step=step, count=count))

    async def on_checkpoint(result: ScanResult) -> None:
        await queue.put(ScanCheckpoint(result=result))

    async def run() -> ScanResult | PreparedScan:
        if request.mode == "agentic":
            async with asyncio.timeout(250):
                return await prepare_scan(request, on_step)
        return await scan_jobs(
            request,
            scanned_at,
            on_step=on_step,
            on_checkpoint=on_checkpoint if request.include_checkpoint else None,
        )

    task = asyncio.create_task(run())
    task.add_done_callback(lambda _: queue.put_nowait(None))

    try:
        # Repeating the latest step lets the API close the stream on cancellation.
        latest = ScanProgress(step="SEARCHING")
        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=10)
            except TimeoutError:
                event = latest
            if event is None:
                break
            if isinstance(event, ScanProgress):
                latest = event
            yield event

        try:
            result = task.result()
        except (TimeoutError, ValueError) as error:
            if isinstance(error, TimeoutError):
                message, status = "The scan timed out.", 504
            else:
                message, status = "Check the listing URL and selected boards.", 422
                if request.discovery == "google":
                    message = "Paste a complete job URL followed by its title and snippet from a selected board."
            record_failure(error, status)
            yield ScanFailure(error=message, status=status)
            return
        except Exception as error:
            record_failure(error, 500)
            yield ScanFailure(error="The job scan failed.", status=500)
            # Re-raise so unexpected bugs still reach error reporting.
            raise

        yield ScanComplete(result=result)
    finally:
        # The API hung up (timeout or shutdown): stop discovery and extraction.
        if not task.done():
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)


@router.post("/results")
async def grade(submission: AgentSubmission) -> ScanResult:
    request = submission.request
    record_scan(request.scan_id)
    if (
        request.mode != "agentic"
        or not request.scanned_at
        or not request.scanned_at.tzinfo
    ):
        raise HTTPException(422, "Invalid agentic task.")
    with domain_span("jobs-scraper.grade"):
        annotate(scanId=request.scan_id, evidenceCount=len(submission.evidence))
        return await scan_jobs(
            request,
            request.scanned_at,
            submission.prepared,
            evidence=submission.evidence,
        )
