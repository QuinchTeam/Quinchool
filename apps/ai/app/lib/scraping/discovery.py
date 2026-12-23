"""Accept only listing links from the selected boards. Never fetch result URLs."""

from __future__ import annotations

import re
from urllib.parse import urlparse

from app.lib.jobs_scraper.rules import get_job_source_from_url, get_source_job_id
from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    JobDocument,
    JobSource,
    JobSourceIssue,
    Listing,
    PreparedScan,
    ScanRequest,
)

MAX_JOBS_PER_SOURCE = 10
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
    # A rich clipboard paste gives one URL, title and snippet per block.
    # Plain text can also contain a full URL followed by text on the same line.
    parts = re.split(r"(https://[^\s<>]+)", text, flags=re.IGNORECASE)
    listings = []
    for url, body in zip(parts[1::2], parts[2::2]):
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
            if len(previous.content) >= len(listing.content):
                continue
        elif counts[source] >= MAX_JOBS_PER_SOURCE:
            if request.search_results:
                continue
            raise ValueError("Too many listings for one board.")
        else:
            counts[source] += 1
        documents[key] = JobDocument(url=url, source=source, content=listing.content)
    issues = [
        JobSourceIssue(
            source=source,
            message=(
                "Codex search failed on this board. Check CLI usage or import Google results."
                if source in request.failed_sources
                else "No additional details found. Saved jobs were left unchanged."
                if request.refresh
                else "No individual job links returned. Try importing Google results for this board."
            ),
        )
        for source in sources
        if request.discovery == "codex" and not counts[source]
    ]
    if request.discovery == "google" and not documents:
        raise ValueError("Copy a listing link with its title and snippet.")
    return PreparedScan(documents=list(documents.values()), source_issues=issues)
