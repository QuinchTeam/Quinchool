"""Read public job cards and detail pages for the selected boards."""

from __future__ import annotations

import asyncio
import time
from collections import Counter
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from itertools import islice
from urllib.parse import urljoin, urlparse

import httpx
from protego import Protego

from app.core.logging import log_jobs_scraper
from app.core.telemetry import domain_span
from app.lib.jobs_scraper.dates import listing_dates
from app.lib.jobs_scraper.rules import is_developer_job
from app.lib.scraping.alerts import alert_listings, listing_page
from app.lib.scraping.discovery import (
    MAX_JOBS_PER_SOURCE,
    JobKey,
    normalized_listing,
)
from app.lib.scraping.listings import listing_field, merge_listing_text
from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    JobSource,
    JobSourceIssue,
    Listing,
    OnScanStep,
    ScanRequest,
    ignore_scan_step,
)

USER_AGENT = "Quinchool/1.0"
MAX_PAGE_BYTES = 2_000_000
MAX_READ_SECONDS = 210.0
CHECKPOINT_SECONDS = 120
LINKEDIN_READ_INTERVAL = 6.0
OnPageSnapshot = Callable[
    [dict[JobKey, Listing], list[JobSourceIssue]], Awaitable[None]
]
READ_ERRORS = (httpx.HTTPError, httpx.InvalidURL, ValueError, OSError, RuntimeError)
PARSE_ERRORS = (
    AssertionError,
    IndexError,
    KeyError,
    TypeError,
    OverflowError,
    ValueError,
    RuntimeError,
)
RESULT_PATHS: dict[JobSource, tuple[str, ...]] = {
    "LinkedIn": (
        "/jobs/search/?keywords=Software%20Engineer&location=Philippines&f_TPR=r604800",
    ),
    "OnlineJobs.ph": (
        "/jobseekers/jobsearch",
        "/jobseekers/jobsearch?jobkeyword=developer",
        "/jobseekers/jobsearch?jobkeyword=software+engineer",
        "/jobseekers/jobsearch?jobkeyword=ai+engineer",
        "/jobseekers/jobsearch?jobkeyword=programmer",
        "/jobseekers/jobsearch?jobkeyword=automation",
    ),
    "JobStreet": (
        "/software-engineer-jobs",
        "/fullstack-jobs",
        "/.net-developer-jobs",
        "/java-developer-jobs",
        "/software-developer-jobs",
        "/programmer-jobs",
        "/full-stack-developer-jobs",
        "/tech-lead-jobs",
        "/frontend-developer-jobs",
        "/backend-developer-jobs",
        "/application-developer-jobs",
        "/web-developer-jobs",
        "/data-engineer-jobs",
        "/automation-engineer-jobs",
        "/ai-engineer-jobs",
        "/devops-engineer-jobs",
    ),
}


def _targets(request: ScanRequest) -> dict[JobSource, dict[JobKey, str]]:
    boards: dict[JobSource, dict[JobKey, str]] = {}
    if request.search_boards:
        boards.update(
            (source, {}) for source in request.config.sources if source in RESULT_PATHS
        )
    for listing in request.listings:
        if not listing.url.startswith("https://"):
            continue
        normalized = normalized_listing(listing.url)
        if not normalized:
            continue
        key, url = normalized
        if key[0] not in request.config.sources:
            continue
        board = boards.setdefault(key[0], {})
        if len(board) < MAX_JOBS_PER_SOURCE:
            board.setdefault(key, url)
    return boards


def _redirect(url: str, key: JobKey, location: str) -> str | None:
    if not location or len(location) > 2048:
        return None
    destination = urlparse(urljoin(url, location))
    if destination.scheme != "https" or destination.netloc != urlparse(url).netloc:
        return None
    normalized = normalized_listing(destination.geturl())
    if not normalized or normalized[0] != key:
        return None
    canonical = normalized[1] + ("/" if destination.path.endswith("/") else "")
    return canonical if canonical != url else None


async def _body(response: httpx.Response, limit: int) -> str:
    if response.headers.get("content-encoding", "identity").lower() != "identity":
        raise ValueError("Unexpected content encoding")
    if int(response.headers.get("content-length", "0")) > limit:
        raise ValueError("Oversized response")
    body = bytearray()
    async for chunk in response.aiter_bytes(65_536):
        if len(body) + len(chunk) > limit:
            raise ValueError("Oversized response")
        body.extend(chunk)
    return body.decode("utf-8-sig", errors="replace").replace("\x00", "")


async def _rules(client: httpx.AsyncClient, source: JobSource) -> Protego:
    url = urljoin(JOB_URL_PREFIXES[source], "/robots.txt")
    async with asyncio.timeout(8), client.stream("GET", url) as response:
        if response.status_code in {404, 410}:
            return Protego.parse("")
        response.raise_for_status()
        body = await _body(response, 512_000)
        if body.lstrip().startswith("<"):
            raise ValueError("Expected crawl rules")
        return Protego.parse(body)


def _snapshot(headers: httpx.Headers) -> str | None:
    received = datetime.now(UTC)
    try:
        age = int(headers.get("age", "0"))
        if age < 0:
            return None
        captured = received - timedelta(seconds=age)
        if "date" in headers:
            stamp = parsedate_to_datetime(headers["date"])
            if not stamp.tzinfo:
                return None
            captured = min(captured, stamp)
        return captured.isoformat()
    except (OverflowError, TypeError, ValueError):
        return None


def _result_cards(
    html: str, url: str, captured: str | None, counts: Counter[str]
) -> list[Listing]:
    cards = alert_listings(html, counts, page_url=url, captured_at=captured)
    return list(islice(cards, 100))


def _select_cards(
    source: JobSource,
    listings: list[Listing],
    targets: dict[JobKey, str],
    counts: Counter[str],
    now: datetime,
) -> dict[JobKey, Listing]:
    cards: dict[JobKey, Listing] = {}
    for card in listings:
        normalized = normalized_listing(card.url)
        if not normalized or normalized[0][0] != source:
            counts["invalidLinkCount"] += 1
            continue
        key, link = normalized
        content = card.content
        if previous := cards.get(key):
            counts["duplicateCount"] += 1
            content = merge_listing_text(previous.content, content)
        cards[key] = Listing(url=link, content=content)
    counts["listingCount"] = len(cards)
    selected: dict[JobKey, Listing] = {}
    for key, card in cards.items():
        # An older posting on a matching card must still veto a recent update.
        if key not in targets:
            title = listing_field(card.content, "title")
            if not is_developer_job(title, card.content):
                continue
            dates = listing_dates(card.content, now)
            if dates.outcome in {"outside-window", "future"}:
                counts["skippedCount"] += 1
                if dates.outcome == "outside-window":
                    counts["outsideWindowCount"] += 1
                continue
        selected[key] = card
    counts["acceptedCount"] = len(selected)
    return selected


def _blocked_reason(counts: Counter[str]) -> str:
    if counts["status"] == 429:
        return "The board rate-limited this scan (HTTP 429)"
    if status := counts["status"]:
        return f"The board stopped automated access (HTTP {status})"
    return "The board requested sign-in or verification"


async def _read_board(
    source: JobSource,
    targets: dict[JobKey, str],
    pages: dict[JobKey, Listing],
    details: Counter[str],
    paths: tuple[str, ...],
    results: Counter[str],
    retry_listings: list[Listing],
) -> None:
    async with httpx.AsyncClient(
        timeout=8,
        follow_redirects=False,
        trust_env=False,
        headers={
            "User-Agent": USER_AGENT,
            "Accept-Encoding": "identity",
            "Cache-Control": "no-cache",
        },
    ) as client:
        if source == "LinkedIn":
            rules = None
            delay = LINKEDIN_READ_INTERVAL
            next_read = time.monotonic()
        else:
            rules = await _rules(client, source)
            delay = max(0.5, rules.crawl_delay(USER_AGENT) or 0)
            rate = rules.request_rate(USER_AGENT)
            if rate and rate.requests:
                delay = max(delay, rate.seconds / rate.requests)
            next_read = time.monotonic() + delay

        async def fetch(
            url: str, counts: Counter[str], key: JobKey | None = None
        ) -> tuple[str, str | None] | None:
            nonlocal next_read
            if rules is not None and not rules.can_fetch(url, USER_AGENT):
                counts["disallowedCount"] += 1
                return None
            await asyncio.sleep(max(0, next_read - time.monotonic()))
            next_read = time.monotonic() + delay
            client.cookies.clear()
            counts["attempt"] += 1
            try:
                async with (
                    asyncio.timeout(10),
                    client.stream(
                        "GET",
                        url,
                        headers={"Accept": "text/html,application/xhtml+xml"},
                    ) as response,
                ):
                    if response.status_code in {401, 403, 429, 999}:
                        counts["blockedCount"] += 1
                        counts["status"] = response.status_code
                        return None
                    if response.is_redirect:
                        location = response.headers.get("location", "")
                        if source == "LinkedIn" and urlparse(location).path.startswith(
                            (
                                "/authwall",
                                "/checkpoint",
                                "/login",
                                "/uas/login",
                                "/signup",
                            )
                        ):
                            counts["blockedCount"] += 1
                            return None
                        if key and (destination := _redirect(url, key, location)):
                            await response.aclose()
                            return await fetch(destination, counts)
                    mime = response.headers.get("content-type", "").split(";")[0]
                    if response.status_code != 200 or mime.strip().lower() not in {
                        "text/html",
                        "application/xhtml+xml",
                    }:
                        counts["failedCount"] += 1
                        return None
                    captured = _snapshot(response.headers)
                    html = await _body(response, MAX_PAGE_BYTES)
                counts["pageCount"] += 1
                return html, captured
            except (TimeoutError, httpx.TimeoutException):
                counts["timeoutCount"] += 1
            except READ_ERRORS:
                counts["failedCount"] += 1
            return None

        listings: list[Listing] = []
        for path in paths:
            url = urljoin(JOB_URL_PREFIXES[source], path)
            response = await fetch(url, results)
            if results["blockedCount"]:
                break
            if not response:
                continue
            html, captured = response
            signals: Counter[str] = Counter()
            try:
                cards = await asyncio.to_thread(
                    _result_cards, html, url, captured, signals
                )
            except PARSE_ERRORS:
                results["failedCount"] += 1
                continue
            results.update(signals)
            if results["blockedCount"]:
                break
            listings.extend(cards)
        if listings:
            now = datetime.now(UTC)
            selected = await asyncio.to_thread(
                _select_cards, source, listings, targets, results, now
            )
            pages.update(selected)
            if source in {"LinkedIn", "JobStreet"}:
                prioritized = {
                    key: card.url
                    for key, card in selected.items()
                    if listing_dates(card.content, now).outcome == "confirmed"
                }
                for key, url in targets.items():
                    prioritized.setdefault(key, url)
                targets.clear()
                targets.update(islice(prioritized.items(), MAX_JOBS_PER_SOURCE))
            for key, card in selected.items():
                if len(targets) >= MAX_JOBS_PER_SOURCE:
                    break
                targets.setdefault(key, card.url)
        if results["blockedCount"]:
            return

        # Retry undated leads only in spare slots after fresh links.
        retries: dict[JobKey, Listing] = {}
        for lead in retry_listings:
            if len(targets) >= MAX_JOBS_PER_SOURCE:
                break
            normalized = normalized_listing(lead.url)
            if normalized and normalized[0][0] == source:
                key, link = normalized
                if key not in targets:
                    targets[key] = link
                    retries[key] = lead

        for key, url in targets.items():
            response = await fetch(url, details, key)
            if details["blockedCount"]:
                break
            if not response:
                continue
            html, captured = response
            signals = Counter()
            try:
                content = await asyncio.to_thread(
                    listing_page, html, url, captured, signals
                )
            except PARSE_ERRORS:
                details["failedCount"] += 1
                continue
            details.update(signals)
            if details["blockedCount"]:
                break
            if not content or ("\n" not in content and content.startswith("Title:")):
                details["emptyPageCount"] += 1
                continue
            if card := pages.get(key):
                content = merge_listing_text(content, card.content, limit=30_000)
            elif key in retries and not listing_field(content, "title|job title"):
                content = merge_listing_text(
                    retries[key].content, content, limit=30_000
                )
            pages[key] = Listing(url=url, content=content, detail_read=True)
            details["acceptedCount"] += 1


async def read_listing_pages(
    request: ScanRequest,
    on_step: OnScanStep = ignore_scan_step,
    on_snapshot: OnPageSnapshot | None = None,
) -> tuple[dict[JobKey, Listing], list[JobSourceIssue]]:
    if request.discovery not in {"automatic", "codex"}:
        return {}, []
    boards = _targets(request)
    if not boards:
        return {}, []
    await on_step("READING", sum(len(targets) for targets in boards.values()) or None)
    pages: dict[JobKey, Listing] = {}
    budget = MAX_READ_SECONDS
    if request.scanned_at:
        # Leave the API time to validate and persist before its ten-minute deadline.
        start = request.scanned_at
        if not start.tzinfo:
            start = start.replace(tzinfo=UTC)
        elapsed = (datetime.now(UTC) - start).total_seconds()
        budget = min(budget, max(0, 570 - elapsed))

    async def read(
        source: JobSource, targets: dict[JobKey, str]
    ) -> JobSourceIssue | None:
        counts: Counter[str] = Counter(attempt=0, pageCount=0, acceptedCount=0)
        paths = RESULT_PATHS.get(source, ()) if request.search_boards else ()
        results: Counter[str] = Counter(attempt=0, pageCount=0, acceptedCount=0)
        started = time.monotonic()
        try:
            if budget <= 0:
                raise TimeoutError
            async with asyncio.timeout(budget):
                await _read_board(
                    source,
                    targets,
                    pages,
                    counts,
                    paths,
                    results,
                    request.retry_listings if request.search_boards else [],
                )
        except (TimeoutError, httpx.TimeoutException):
            counts["timeoutCount"] += 1
        except READ_ERRORS:
            counts["failedCount"] += 1
        total = len(targets)
        accepted = counts["acceptedCount"]
        if paths:
            log_jobs_scraper(
                "info" if results["pageCount"] == len(paths) else "warn",
                "results.completed",
                request.scan_id,
                {"source": source, "targetCount": len(paths), **results},
            )
        log_jobs_scraper(
            "info" if accepted == total else "warn",
            "pages.completed",
            request.scan_id,
            {
                "source": source,
                "durationMs": round((time.monotonic() - started) * 1000),
                "targetCount": total,
                "fallbackCount": total - accepted,
                **counts,
            },
        )
        if results["blockedCount"]:
            message = f"{_blocked_reason(results)}."
            if total:
                message += " Kept available results."
        elif (total and counts["disallowedCount"] == total) or (
            not total and paths and results["disallowedCount"] == len(paths)
        ):
            message = (
                "The board restricts automated page access. "
                "Indexed results may omit posting dates."
            )
        elif not total and results["listingCount"]:
            message = (
                f"Checked {results['listingCount']} distinct public listings. "
                "No coding jobs qualified in the last seven days."
            )
        elif not total and paths and not results["pageCount"]:
            message = "Could not read the board's public search results."
        elif accepted == total:
            return None
        elif counts["blockedCount"]:
            message = (
                f"{_blocked_reason(counts)} after {accepted} of {total} detail pages. "
                "Kept search results for the rest."
            )
        else:
            message = (
                f"Read details from {accepted} of {total} listing pages. "
                "Kept search results for the rest."
            )
        return JobSourceIssue(source=source, message=message)

    with domain_span("jobs-scraper.pages"):
        async with asyncio.TaskGroup() as group:
            readers = {
                source: group.create_task(read(source, targets))
                for source, targets in boards.items()
            }
            if on_snapshot and budget > CHECKPOINT_SECONDS:
                _, pending = await asyncio.wait(
                    readers.values(), timeout=CHECKPOINT_SECONDS
                )
                if pending:
                    issues = [
                        JobSourceIssue(
                            source=source,
                            message="The scan was interrupted. Some listing details may be missing.",
                        )
                        if task in pending
                        else task.result()
                        for source, task in readers.items()
                    ]
                    await on_snapshot(
                        pages.copy(), [issue for issue in issues if issue]
                    )
    return pages, [issue for task in readers.values() if (issue := task.result())]
