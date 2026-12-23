from __future__ import annotations

import asyncio
import time
from datetime import datetime

from app.core.config import get_settings
from app.core.logging import elapsed_ms, log_jobs_scraper
from app.core.telemetry import domain_operation
from app.lib.jobs_scraper.rules import (
    get_job_rejection_reasons,
    get_job_source_from_url,
    get_source_job_id,
    infer_posted_at,
)
from app.lib.scraping.crawl4ai import (
    MAX_JOBS_PER_SOURCE,
    collect_job_documents,
    normalize_job_url,
)
from app.modules.jobs_scraper.schemas import (
    DiscoveredJob,
    JobClassification,
    JobDocument,
    JobExtraction,
    JobScraperConfig,
    JobSourceIssue,
    OnScanStep,
    PotentialJob,
    PreparedScan,
    ScannedJob,
    ScanRequest,
    ScanResult,
    ignore_scan_step,
)
from app.modules.jobs_scraper.strategies import extract_jobs


async def prepare_scan(
    request: ScanRequest, on_step: OnScanStep = ignore_scan_step
) -> PreparedScan:
    await on_step("SEARCHING", None)
    documents: list[JobDocument] = []
    issues: list[JobSourceIssue] = []
    if request.listings:
        # Submitted URLs identify the listing. Never fetch a user-supplied URL.
        for listing in request.listings:
            source = get_job_source_from_url(listing.url)
            if source is None or source not in request.config.sources:
                raise ValueError("Only enabled boards are accepted.")
            url = normalize_job_url(listing.url, source)
            if not url:
                raise ValueError("Invalid listing URL.")
            if sum(doc.source == source for doc in documents) >= MAX_JOBS_PER_SOURCE:
                raise ValueError("Too many listings for one board.")
            documents.append(
                JobDocument(url=url, source=source, content=listing.content)
            )
        await on_step("READING", len(documents))
    else:
        allowed = {s.strip() for s in get_settings().authorized_job_sources.split(",")}
        sources = [source for source in request.config.sources if source in allowed]
        for source in request.config.sources:
            if source not in allowed:
                issues.append(
                    JobSourceIssue(
                        source=source,
                        message="Automated access is unavailable. Paste listing text you can share.",
                    )
                )
        if sources:
            documents, failures = await collect_job_documents(
                request.scan_id,
                request.config.model_copy(update={"sources": sources}),
                on_step,
            )
            issues.extend(failures)

    unique: dict[tuple[str, str], JobDocument] = {}
    for doc in documents:
        if doc.content.strip():
            unique.setdefault((doc.source, get_source_job_id(doc.url, doc.source)), doc)
    return PreparedScan(documents=list(unique.values()), source_issues=issues)


@domain_operation("jobs-scraper.scan")
async def scan_jobs(
    request: ScanRequest,
    scanned_at: datetime,
    prepared: PreparedScan | None = None,
    on_step: OnScanStep = ignore_scan_step,
    evidence: list[dict[str, object]] | None = None,
) -> ScanResult:
    started = time.monotonic()
    async with asyncio.timeout(270):
        if prepared is None:
            prepared = await prepare_scan(request, on_step)
        await on_step("ANALYZING", len(prepared.documents))
        result = await extract_jobs(
            request, prepared, scanned_at, evidence, started + 260
        )
        descriptions = {d.url.lower(): d.content for d in prepared.documents}
        classified = [
            _to_scanned_job(entry, descriptions)
            for entry in classify_scanned_jobs(
                result, request.config, scanned_at, descriptions
            )
        ]
        return _complete(
            request.scan_id,
            scanned_at,
            started,
            classified,
            prepared.source_issues,
            prepared.documents,
        )


def classify_scanned_jobs(
    result: JobExtraction,
    config: JobScraperConfig,
    scanned_at: datetime,
    descriptions: dict[str, str] | None = None,
) -> list[tuple[JobClassification, DiscoveredJob | PotentialJob, list[str]]]:
    # Deterministic criteria can demote model matches into rejected jobs.
    # Keep rejection reasons with each listing so the scan stays reviewable.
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
        # The model often leaves postedAt empty even when the label says "22h ago".
        if job.posted_at is None:
            inferred = infer_posted_at(job.posted_text, scanned_at)
            if inferred:
                job = job.model_copy(update={"posted_at": inferred})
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


def _complete(
    scan_id: str,
    scanned_at: datetime,
    scan_started_at: float,
    jobs: list[ScannedJob],
    source_issues: list[JobSourceIssue],
    documents: list[JobDocument],
) -> ScanResult:
    counts: dict[str, int] = {"MATCH": 0, "POTENTIAL": 0, "REJECTED": 0}

    for job in jobs:
        counts[job.classification] += 1

    log_jobs_scraper(
        "warn" if source_issues else "info",
        "scan.completed",
        scan_id,
        {
            "classificationCounts": counts,
            "documentCount": len(documents),
            "durationMs": elapsed_ms(scan_started_at),
            "sourceIssues": [
                issue.model_dump(by_alias=True) for issue in source_issues
            ],
        },
    )

    return ScanResult(
        scan_id=scan_id,
        scanned_at=scanned_at,
        document_count=len(documents),
        jobs=jobs,
        source_issues=source_issues,
    )
