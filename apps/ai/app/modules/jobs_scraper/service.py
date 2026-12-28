from __future__ import annotations

import asyncio
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

from app.core.logging import elapsed_ms, log_jobs_scraper
from app.core.telemetry import annotate, domain_operation, domain_span
from app.lib.jobs_scraper.rules import (
    get_job_rejection_reasons,
    get_job_source_from_url,
    get_source_job_id,
    job_window_start,
    missing_location,
    within_job_window,
)
from app.lib.scraping.discovery import JobKey, prepare_documents
from app.lib.scraping.pages import OnPageSnapshot, read_listing_pages
from app.modules.jobs_scraper.schemas import (
    DiscoveredJob,
    ExpiredPosting,
    JobClassification,
    JobExtraction,
    JobScraperConfig,
    JobSourceIssue,
    Listing,
    OnScanStep,
    PotentialJob,
    PreparedScan,
    ScannedJob,
    ScanRequest,
    ScanResult,
    ignore_scan_step,
)
from app.modules.jobs_scraper.strategies import extract_jobs

SKIP_REASONS = {
    "unknownLocationCount": "with a location outside the Philippine search",
    "outsideWindowCount": "outside the last seven days (Philippine time)",
    "missingTitleCount": "without a job title",
}


async def _documents(
    request: ScanRequest,
    pages: dict[JobKey, Listing] | None,
    issues: list[JobSourceIssue],
) -> PreparedScan:
    checked_at = None
    if pages:
        # A live page can be captured minutes after the paired runner started.
        checked_at = datetime.now(UTC)
        request = request.model_copy(update={"scanned_at": checked_at})
    with domain_span("jobs-scraper.discovery"):
        prepared = (
            await asyncio.to_thread(prepare_documents, request, pages)
            if request.alert_html or pages
            else prepare_documents(request, pages)
        )
        prepared.checked_at = checked_at
        reported = {issue.source for issue in issues}
        prepared.source_issues = [
            issue for issue in prepared.source_issues if issue.source not in reported
        ] + issues
        annotate(
            scanId=request.scan_id,
            documentCount=len(prepared.documents),
            sourceIssueCount=len(prepared.source_issues),
        )
    return prepared


@domain_operation("jobs-scraper.prepare")
async def prepare_scan(
    request: ScanRequest,
    on_step: OnScanStep = ignore_scan_step,
    on_snapshot: OnPageSnapshot | None = None,
) -> PreparedScan:
    await on_step("SEARCHING", None)
    annotate(scanId=request.scan_id, discovery=request.discovery, mode=request.mode)
    pages = None
    issues = []
    if (
        request.mode == "rule-based"
        and request.discovery in {"automatic", "codex"}
        and (request.listings or request.search_boards)
    ):
        pages, issues = await read_listing_pages(request, on_step, on_snapshot)
    prepared = await _documents(request, pages, issues)
    if not pages and not issues:
        await on_step("READING", len(prepared.documents))
    log_jobs_scraper(
        "info" if prepared.documents else "warn",
        "discovery.completed",
        request.scan_id,
        {
            "mode": request.mode,
            "discovery": request.discovery,
            "refresh": request.refresh,
            "inputCount": len(request.listings)
            if not request.search_text
            else request.search_text.count("https://"),
            "documentCount": len(prepared.documents),
            "sourceIssueCount": len(prepared.source_issues),
        },
    )
    return prepared


@domain_operation("jobs-scraper.scan")
async def scan_jobs(
    request: ScanRequest,
    scanned_at: datetime,
    prepared: PreparedScan | None = None,
    on_step: OnScanStep = ignore_scan_step,
    evidence: list[dict[str, object]] | None = None,
    on_checkpoint: Callable[[ScanResult], Awaitable[None]] | None = None,
) -> ScanResult:
    annotate(scanId=request.scan_id, mode=request.mode, discovery=request.discovery)
    started = time.monotonic()
    async with asyncio.timeout(270):
        if prepared is None:
            request = request.model_copy(update={"scanned_at": scanned_at})

            async def snapshot(
                pages: dict[JobKey, Listing], issues: list[JobSourceIssue]
            ) -> None:
                if not on_checkpoint:
                    return
                try:
                    with domain_span("jobs-scraper.checkpoint"):
                        documents = await _documents(request, pages, issues)
                        result = await _grade(request, scanned_at, documents, started)
                except (TimeoutError, ValueError) as error:
                    log_jobs_scraper(
                        "warn",
                        "scan.checkpoint.skipped",
                        request.scan_id,
                        {"errorName": type(error).__name__},
                    )
                    return
                if result.jobs:
                    log_jobs_scraper(
                        "info",
                        "scan.checkpoint",
                        request.scan_id,
                        {
                            "acceptedCount": len(result.jobs),
                            "durationMs": elapsed_ms(started),
                        },
                    )
                    await on_checkpoint(result)

            checkpoint = (
                on_checkpoint and request.search_boards and request.mode == "rule-based"
            )
            prepared = await prepare_scan(
                request, on_step, snapshot if checkpoint else None
            )
        await on_step("ANALYZING", len(prepared.documents))
        result = await _grade(request, scanned_at, prepared, started, evidence)
        _log_completed(request, result, started)
        return result


async def _grade(
    request: ScanRequest,
    scanned_at: datetime,
    prepared: PreparedScan,
    started: float,
    evidence: list[dict[str, object]] | None = None,
) -> ScanResult:
    checked_at = prepared.checked_at or scanned_at
    result = await extract_jobs(request, prepared, checked_at, evidence, started + 260)
    with domain_span("jobs-scraper.classify"):
        descriptions = {d.url.lower(): d.content for d in prepared.documents}
        classified = []
        expired_postings = []
        first_day = job_window_start(checked_at)
        skipped = {}
        for entry in classify_scanned_jobs(
            result, request.config, checked_at, descriptions
        ):
            job = entry[1]
            if job.title.casefold() in {"unknown", "n/a", "untitled"}:
                reason = "missingTitleCount"
            elif not within_job_window(job, checked_at):
                reason = "outsideWindowCount"
                if (
                    request.search_results
                    and job.posted_date
                    and job.posted_date < first_day
                ):
                    expired_postings.append(
                        ExpiredPosting(
                            source=job.source,
                            url=job.url,
                            posted_date=job.posted_date,
                            posted_text=job.posted_text,
                        )
                    )
            elif job.country != "Philippines" and not missing_location(
                job.country, job.location
            ):
                reason = "unknownLocationCount"
            else:
                classified.append(_to_scanned_job(entry, descriptions))
                continue
            skipped.setdefault(job.source, Counter())[reason] += 1
        for source, counts in skipped.items():
            summary = ", ".join(
                f"{count} {SKIP_REASONS[reason]}" for reason, count in counts.items()
            )
            prepared.source_issues.append(
                JobSourceIssue(source=source, message=f"Skipped {summary}.")
            )
            log_jobs_scraper(
                "info",
                "classification.skipped",
                request.scan_id,
                {
                    "source": source,
                    "skippedCount": sum(counts.values()),
                    **counts,
                },
            )
        annotate(
            scanId=request.scan_id,
            acceptedCount=len(classified),
            skippedCount=sum(sum(counts.values()) for counts in skipped.values()),
        )
    return ScanResult(
        scan_id=request.scan_id,
        search_results=request.search_results,
        scanned_at=scanned_at,
        document_count=len(prepared.documents),
        jobs=classified,
        expired_postings=expired_postings,
        source_issues=prepared.source_issues,
    )


def classify_scanned_jobs(
    result: JobExtraction,
    config: JobScraperConfig,
    scanned_at: datetime,
    descriptions: dict[str, str] | None = None,
) -> list[tuple[JobClassification, DiscoveredJob | PotentialJob, list[str]]]:
    # Personal preferences affect ranking, never eligibility.
    candidates: list[tuple[DiscoveredJob | PotentialJob, JobClassification]] = [
        *((job, "MATCH") for job in result.jobs),
        *((job, "POTENTIAL") for job in result.potential_jobs),
        *((job, "REJECTED") for job in result.rejected_jobs),
    ]
    seen: set[str] = set()
    classified: list[
        tuple[JobClassification, DiscoveredJob | PotentialJob, list[str]]
    ] = []

    for job, proposed in candidates:
        dedupe_key = f"{job.source}:{get_source_job_id(job.url, job.source)}"

        if dedupe_key in seen:
            continue

        seen.add(dedupe_key)
        failures = get_job_rejection_reasons(
            job, config, scanned_at, (descriptions or {}).get(job.url.lower(), "")
        )
        classification: JobClassification = (
            "REJECTED" if proposed == "REJECTED" or failures else proposed
        )
        model_reasons = job.review_reasons if isinstance(job, PotentialJob) else []
        reasons = list(dict.fromkeys([*model_reasons, *failures]))[:6]
        classified.append((classification, job, reasons))

    return classified


def _to_scanned_job(
    entry: tuple[JobClassification, DiscoveredJob | PotentialJob, list[str]],
    descriptions: dict[str, str],
) -> ScannedJob:
    classification, job, review_reasons = entry
    # Bad URLs may disagree with the source; keep that source to derive a rejected-job ID.
    source = get_job_source_from_url(job.url) or job.source

    return ScannedJob(
        classification=classification,
        source=source,
        source_job_id=get_source_job_id(job.url, source),
        employment_type=job.employment_type,
        listing_created_date=job.listing_created_date,
        listing_updated_date=job.listing_updated_date,
        url=job.url,
        title=job.title,
        company=job.company,
        location=job.location,
        country=job.country,
        work_mode=job.work_mode,
        level=job.level,
        posted_date=job.posted_date,
        posted_at=job.posted_at,
        posted_text=job.posted_text,
        summary=job.summary,
        description=descriptions.get(job.url.lower(), ""),
        matched_skills=job.matched_skills,
        review_reasons=review_reasons,
    )


def _log_completed(
    request: ScanRequest, result: ScanResult, scan_started_at: float
) -> None:
    counts: dict[str, int] = {"MATCH": 0, "POTENTIAL": 0, "REJECTED": 0}

    for job in result.jobs:
        counts[job.classification] += 1

    annotate(
        **counts,
        documentCount=result.document_count,
        sourceIssueCount=len(result.source_issues),
    )
    log_jobs_scraper(
        "warn" if result.source_issues else "info",
        "scan.completed",
        request.scan_id,
        {
            **counts,
            "mode": request.mode,
            "discovery": request.discovery,
            "refresh": request.refresh,
            "documentCount": result.document_count,
            "durationMs": elapsed_ms(scan_started_at),
            "sourceIssueCount": len(result.source_issues),
        },
    )
