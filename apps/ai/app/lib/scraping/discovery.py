"""Collect normalized job identities and combine same-listing evidence."""

from __future__ import annotations

import re
from collections import Counter
from urllib.parse import urlparse

from app.core.logging import log_jobs_scraper
from app.core.telemetry import annotate, domain_span
from app.lib.jobs_scraper.dates import listing_dates
from app.lib.jobs_scraper.rules import (
    accepts_philippine_applicants,
    get_job_source_from_url,
    get_source_job_id,
    is_developer_job,
)
from app.lib.scraping.listings import merge_listing_text, parse_listing
from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    BrowserSnapshot,
    JobDocument,
    JobSource,
    JobSourceIssue,
    Listing,
    PreparedScan,
    ScanRequest,
)

MAX_JOBS_PER_SOURCE = 30
JobKey = tuple[JobSource, str]
_PATHS = {
    "LinkedIn": re.compile(r"/jobs/view/(?:[\w.%-]+-)?[0-9]+/?"),
    "JobStreet": re.compile(r"/job/[0-9]+(?:/apply)?/?"),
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
        path = parsed.path.rstrip("/")
        if source == "JobStreet" and path.endswith("/apply"):
            path = path.removesuffix("/apply")
        return JOB_URL_PREFIXES[source] + path.rsplit("/", 1)[1]
    except ValueError:
        return ""


def normalized_listing(url: str) -> tuple[JobKey, str] | None:
    try:
        source = get_job_source_from_url(url)
    except ValueError:
        return None
    if not source or not (normalized := normalize_job_url(url, source)):
        return None
    return (source, get_source_job_id(normalized, source)), normalized


def listing_identity(url: str) -> JobKey | None:
    listing = normalized_listing(url)
    return listing[0] if listing else None


def copied_listings(text: str) -> list[Listing]:
    # Plain text can put the URL and snippet on one line, unlike rich clipboard blocks.
    parts = re.split(r"(https://[^\s<>]+)", text, flags=re.IGNORECASE)
    listings = []
    for url, body in zip(parts[1::2], parts[2::2], strict=True):
        content = body.strip(" \t\r\n-|")
        if not content or len(url) > 2048:
            continue
        listings.append(Listing(url=url, content=content[:30_000]))
        if len(listings) == 40:
            break
    return listings


def prepare_documents(
    request: ScanRequest, pages: dict[JobKey, Listing] | None = None
) -> PreparedScan:
    sources = request.config.sources
    counts = dict.fromkeys(sources, 0)
    documents: dict[JobKey, JobDocument] = {}
    listings = (
        copied_listings(request.search_text)
        if request.discovery == "google"
        else request.listings
    )
    if request.discovery == "automatic" and request.alert_html:
        from app.lib.scraping.alerts import alert_listings

        with domain_span("jobs-scraper.alerts"):
            alerts = []
            failures = 0
            parsed: Counter[str] = Counter()
            for index, export in enumerate(request.alert_html, 1):
                signals: Counter[str] = Counter()
                before = len(alerts)
                board = None
                try:
                    if isinstance(export, BrowserSnapshot):
                        signals["snapshotCount"] += 1
                        page = urlparse(export.page_url)
                        board = get_job_source_from_url(export.page_url)
                        if (
                            page.scheme != "https"
                            or page.netloc.lower() != page.hostname
                            or board not in sources
                        ):
                            signals["invalidLinkCount"] += 1
                            continue
                        extracted = alert_listings(
                            export.html,
                            signals,
                            page_url=export.page_url,
                            captured_at=export.captured_at,
                        )
                    else:
                        extracted = alert_listings(export, signals)
                    for alert in extracted:
                        alerts.append(alert)
                        if len(alerts) >= 150:
                            break
                except (
                    ValueError,
                    RuntimeError,
                    TypeError,
                    ImportError,
                    OSError,
                ) as error:
                    failures += 1
                    log_jobs_scraper(
                        "warn",
                        "alert.failed",
                        request.scan_id,
                        {"errorName": type(error).__name__, "exportIndex": index},
                    )
                finally:
                    parsed.update(signals)
                    log_jobs_scraper(
                        "info" if len(alerts) > before else "warn",
                        "alert.parsed",
                        request.scan_id,
                        {
                            "source": board,
                            "exportIndex": index,
                            "listingCount": len(alerts) - before,
                            "documentChars": len(
                                export.html
                                if isinstance(export, BrowserSnapshot)
                                else export
                            ),
                            **signals,
                        },
                    )
                if len(alerts) >= 150:
                    break
            log_jobs_scraper(
                "info" if alerts and not failures else "warn",
                "alerts.completed",
                request.scan_id,
                {
                    "inputCount": len(request.alert_html),
                    "listingCount": len(alerts),
                    "failedCount": failures,
                    **parsed,
                },
            )
            annotate(
                scanId=request.scan_id,
                inputCount=len(request.alert_html),
                listingCount=len(alerts),
            )
        listings = [*alerts, *listings]
    duplicates = 0
    invalid_links = 0
    for listing in listings:
        normalized = normalized_listing(listing.url)
        if not normalized or normalized[0][0] not in sources:
            if request.search_results:
                invalid_links += 1
                continue
            raise ValueError("Invalid listing URL or disabled board.")
        key, url = normalized
        source = key[0]
        if previous := documents.get(key):
            duplicates += 1
            if request.discovery == "automatic":
                previous.content = merge_listing_text(
                    previous.content, listing.content, limit=30_000
                )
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
    input_count = len(listings)
    for key, page in (pages or {}).items():
        if document := documents.get(key):
            document.content = merge_listing_text(
                page.content, document.content, limit=30_000
            )
        elif request.search_boards and key[0] in sources:
            input_count += 1
            counts[key[0]] += 1
            documents[key] = JobDocument(
                url=page.url, source=key[0], content=page.content
            )
    if pages is not None:
        targets = {listing_identity(item.url) for item in request.listings}
        for key, document in documents.items():
            if key in targets or key in pages:
                document.detail_missing = key not in pages or not pages[key].detail_read
    if request.discovery == "automatic":
        from datetime import UTC, datetime

        now = request.scanned_at or datetime.now(UTC)

        def rank(item: tuple[JobKey, JobDocument]) -> tuple[int, str, bool]:
            key, document = item
            dates = listing_dates(document.content, now)
            if dates.outcome != "confirmed":
                return (
                    0 if dates.outcome in {"outside-window", "future"} else 1,
                    "",
                    False,
                )
            if counts[document.source] <= MAX_JOBS_PER_SOURCE:
                return 4, "", False
            facts = parse_listing(document)
            if not accepts_philippine_applicants(document, facts):
                return 2, "", False
            if not is_developer_job(facts.title, document.content):
                return 3, "", False
            day = dates.posted or dates.updated or dates.created or ""
            live = (
                document.source in {"LinkedIn", "JobStreet"}
                and pages is not None
                and key in pages
            )
            return 4, day, live

        # Resolve duplicate and conflicting dates before applying the per-board cap.
        ordered = sorted(documents.items(), key=rank, reverse=True)
        counts = dict.fromkeys(sources, 0)
        documents = {}
        overflow = []
        for key, document in ordered:
            if counts[document.source] < MAX_JOBS_PER_SOURCE:
                counts[document.source] += 1
                documents[key] = document
            elif request.search_boards and request.mode == "rule-based":
                overflow.append((key, document))
        spare = len(sources) * MAX_JOBS_PER_SOURCE - len(documents)
        documents.update(overflow[:spare])
    issues = [
        JobSourceIssue(
            source=source,
            message=(
                "Search timed out. Retry the scan or choose another connected agent."
                if source in request.timed_out_sources
                else "Search failed. Check your connected agents and subscription limits."
                if source in request.failed_sources
                else "No additional details found. Saved jobs were left unchanged."
                if request.refresh
                else "Agent search found no individual job links."
                if request.search_boards
                else "No individual job links found. No posting dates to check."
            ),
        )
        for source in sources
        if request.discovery in {"automatic", "codex"} and not counts[source]
    ]
    skipped = input_count - len(documents) - duplicates
    annotate(
        inputCount=input_count,
        duplicateCount=duplicates,
        skippedCount=skipped,
    )
    if skipped or duplicates:
        log_jobs_scraper(
            "info",
            "discovery.filtered",
            request.scan_id,
            {
                "inputCount": input_count,
                "documentCount": len(documents),
                "duplicateCount": duplicates,
                "invalidLinkCount": invalid_links,
                "overLimitCount": skipped - invalid_links,
            },
        )
    if request.discovery == "google" and not documents:
        raise ValueError("Copy a listing link with its title and snippet.")
    return PreparedScan(documents=list(documents.values()), source_issues=issues)
