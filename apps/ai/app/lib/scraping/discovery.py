"""Accept only listing links from the selected boards. Never fetch result URLs."""

from __future__ import annotations

import re
from urllib.parse import urlparse

from app.core.logging import log_jobs_scraper
from app.core.telemetry import annotate, domain_span
from app.lib.jobs_scraper.dates import posting_evidence
from app.lib.jobs_scraper.rules import (
    get_job_source_from_url,
    get_source_job_id,
    posted_today,
)
from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    JobDocument,
    JobSource,
    JobSourceIssue,
    Listing,
    PreparedScan,
    ScanRequest,
)

MAX_JOBS_PER_SOURCE = 30
_PATHS = {
    "LinkedIn": re.compile(r"/jobs/view/(?:[\w.%-]+-)?[0-9]+/?"),
    "JobStreet": re.compile(r"/job/[0-9]+/?"),
    "OnlineJobs.ph": re.compile(r"/jobseekers/job/(?:[\w.%-]+-)?[0-9]+/?"),
}


def normalize_job_url(url: str, source: JobSource) -> str:
    try:
        parsed = urlparse(url)
        if (
            parsed.scheme not in {"http", "https"}
            or parsed.netloc.lower() != parsed.hostname
            or get_job_source_from_url(url) != source
            or not _PATHS[source].fullmatch(parsed.path)
            or re.search(r"%(?:2f|5c|00)", parsed.path, re.IGNORECASE)
        ):
            return ""
        return JOB_URL_PREFIXES[source] + parsed.path.rstrip("/").rsplit("/", 1)[1]
    except ValueError:
        return ""


def copied_listings(text: str) -> list[Listing]:
    # Plain text can put the URL and snippet on one line, unlike rich clipboard blocks.
    parts = re.split(r"(https://[^\s<>]+)", text, flags=re.IGNORECASE)
    listings = []
    for url, body in zip(parts[1::2], parts[2::2], strict=True):
        content = body.strip(" \t\r\n-|")
        if not content or len(url) > 2048:
            continue
        listings.append(Listing(url=url, content=content[:4000]))
        if len(listings) == 40:
            break
    return listings


def prepare_documents(request: ScanRequest) -> PreparedScan:
    sources = request.config.sources
    counts = dict.fromkeys(sources, 0)
    documents: dict[tuple[JobSource, str], JobDocument] = {}
    listings = (
        copied_listings(request.search_text)
        if request.discovery == "google"
        else request.listings
    )
    if request.discovery == "automatic" and request.alert_html:
        from app.lib.scraping.alerts import alert_listings

        with domain_span("jobs-scraper.alerts"):
            alerts = []
            for html in request.alert_html:
                try:
                    for alert in alert_listings(html):
                        alerts.append(alert)
                        if len(alerts) >= 150:
                            break
                except (ValueError, RuntimeError, TypeError, ImportError, OSError):
                    log_jobs_scraper("warn", "alert.failed", request.scan_id)
                if len(alerts) >= 150:
                    break
            log_jobs_scraper(
                "info",
                "alerts.completed",
                request.scan_id,
                {"listingCount": len(alerts)},
            )
            annotate(
                scanId=request.scan_id,
                inputCount=len(request.alert_html),
                listingCount=len(alerts),
            )
        listings = [*alerts, *listings]
    duplicates = 0
    for listing in listings:
        try:
            source = get_job_source_from_url(listing.url)
        except ValueError:
            source = None
        if (
            not source
            or source not in sources
            or not (url := normalize_job_url(listing.url, source))
        ):
            if request.search_results:
                continue
            raise ValueError("Invalid listing URL or disabled board.")
        key = (source, get_source_job_id(url, source))
        if previous := documents.get(key):
            duplicates += 1
            if request.discovery == "automatic":
                lines = dict.fromkeys(
                    (previous.content + "\n" + listing.content).splitlines()
                )
                previous.content = "\n".join(lines)[:8500]
                continue
            if len(previous.content) >= len(listing.content):
                continue
        elif request.discovery != "automatic" and counts[source] >= MAX_JOBS_PER_SOURCE:
            if request.search_results:
                continue
            raise ValueError("Too many listings for one board.")
        else:
            counts[source] += 1
        documents[key] = JobDocument(url=url, source=source, content=listing.content)
    if request.discovery == "automatic":
        from datetime import UTC, datetime

        now = request.scanned_at or datetime.now(UTC)

        def rank(document: JobDocument) -> int:
            day, stamp, _ = posting_evidence(document.content, now)
            if posted_today(day, stamp, now):
                return 0
            return 1 if not day else 2

        # Resolve duplicate and conflicting dates before applying the per-board cap.
        counts = dict.fromkeys(sources, 0)
        ordered = sorted(documents.items(), key=lambda pair: rank(pair[1]))
        documents = {}
        for key, document in ordered:
            if counts[document.source] < MAX_JOBS_PER_SOURCE:
                counts[document.source] += 1
                documents[key] = document
    issues = [
        JobSourceIssue(
            source=source,
            message=(
                "Search failed. Check your connected agents and subscription limits."
                if source in request.failed_sources
                else "No additional details found. Saved jobs were left unchanged."
                if request.refresh
                else "No individual job links found. No posting dates to check."
            ),
        )
        for source in sources
        if request.discovery in {"automatic", "codex"} and not counts[source]
    ]
    annotate(
        inputCount=len(listings),
        duplicateCount=duplicates,
        skippedCount=len(listings) - len(documents) - duplicates,
    )
    if request.discovery == "google" and not documents:
        raise ValueError("Copy a listing link with its title and snippet.")
    return PreparedScan(documents=list(documents.values()), source_issues=issues)
