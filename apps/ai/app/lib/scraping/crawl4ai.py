from __future__ import annotations

import asyncio
import json
import logging
import re
import time
from collections.abc import Sequence
from contextlib import AsyncExitStack
from datetime import datetime
from typing import ClassVar
from urllib.parse import parse_qs, quote, urljoin, urlparse, urlunparse
from urllib.robotparser import RobotFileParser

import httpx
from bs4 import BeautifulSoup
from crawl4ai import AsyncWebCrawler, BrowserConfig, CacheMode, CrawlerRunConfig
from playwright.async_api import Error as PlaywrightError
from pydantic import BaseModel, ConfigDict, Field

from app.core.exceptions import Crawl4AiUnavailableError
from app.core.logging import elapsed_ms, log_jobs_scraper
from app.core.telemetry import domain_operation
from app.lib.jobs_scraper.rules import (
    MANILA,
    get_crawl_lookback_seconds,
    get_job_source_from_url,
    get_source_job_id,
)
from app.modules.jobs_scraper.schemas import (
    JOB_SOURCES,
    JOB_URL_PREFIXES,
    JobDocument,
    JobScraperConfig,
    JobSource,
    JobSourceIssue,
    OnScanStep,
    WorkMode,
    ignore_scan_step,
)

MAX_JOBS_PER_SOURCE = 10
# Keep full tech stacks; shorter text limits caused false technology rejections.
MAX_DOCUMENT_LENGTH = 30_000
CRAWL_TIMEOUT_SECONDS = 90.0
logger = logging.getLogger(__name__)

BLOCKED_PATTERN = re.compile(
    r"additional verification required|just a moment|access denied|captcha",
    re.IGNORECASE,
)
LINKEDIN_PATH = re.compile(r"^/jobs/view/(?:[^/]+-)?\d+/?$")
JOBSTREET_PATH = re.compile(r"^/job/\d+/?$")
ONLINEJOBS_PATH = re.compile(r"^/jobseekers/job/(?:[a-zA-Z0-9-]+-)?\d+/?$")
INDEED_JOB_CARDS = 'window.mosaic.providerData["mosaic-provider-jobcards"]='


class CrawlLink(BaseModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="allow")

    href: str


class CrawlLinks(BaseModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="allow")

    external: list[CrawlLink] = []
    internal: list[CrawlLink] = []


class CrawlResult(BaseModel):
    model_config: ClassVar[ConfigDict] = ConfigDict(extra="allow")

    error_message: str | None = None
    html: str | None = None
    links: CrawlLinks = Field(default_factory=CrawlLinks)
    markdown: str | dict[str, object] | None = None
    status_code: int | None = None
    success: bool
    url: str


@domain_operation("jobs-scraper.collect-documents")
async def collect_job_documents(
    scan_id: str, config: JobScraperConfig, on_step: OnScanStep = ignore_scan_step
) -> tuple[list[JobDocument], list[JobSourceIssue]]:
    search_urls = build_search_urls(config)
    search_started_at = time.monotonic()
    search_results = await crawl_urls(search_urls)

    log_jobs_scraper(
        "info",
        "crawl.search.completed",
        scan_id,
        {
            "durationMs": elapsed_ms(search_started_at),
            "sources": _summarize_crawl_batch(search_urls, search_results),
        },
    )

    indeed_posted = read_indeed_posted_labels(search_results)
    source_issues: list[JobSourceIssue] = []
    detail_urls: dict[JobSource, list[str]] = {}

    for source in config.sources:
        source_search_results = [
            result
            for result in search_results
            if get_job_source_from_url(result.url) == source
        ]
        if any(is_blocked(result) for result in source_search_results):
            source_issues.append(
                JobSourceIssue(
                    source=source, message="The source blocked automated access."
                )
            )
            continue
        urls = extract_job_urls(source_search_results, source)[:MAX_JOBS_PER_SOURCE]
        detail_urls[source] = urls

        if not urls:
            source_issues.append(
                JobSourceIssue(
                    source=source,
                    message="No current job links were available.",
                )
            )

    log_jobs_scraper(
        "info",
        "crawl.links.selected",
        scan_id,
        {
            "sources": {
                source: {"count": len(urls), "urls": urls}
                for source, urls in detail_urls.items()
            }
        },
    )

    selected_detail_urls = [url for urls in detail_urls.values() for url in urls]
    await on_step("READING", len(selected_detail_urls))
    details_started_at = time.monotonic()
    # Indeed's search side-pane view serves public listings; plain /viewjob redirects to sign-in.
    detail_results = await crawl_urls(
        [
            url.replace("/viewjob?jk=", "/viewjob?viewtype=embedded&jk=")
            for url in selected_detail_urls
        ]
    )
    documents: list[JobDocument] = []

    for result in detail_results:
        source = get_job_source_from_url(result.url)
        content = read_markdown(result)

        if (
            not source
            or source not in config.sources
            or not result.success
            or is_blocked(result)
            or not content
        ):
            continue

        url = normalize_job_url(result.url, source)
        if (
            not url
            or url not in selected_detail_urls
            or (source == "Indeed" and not is_indeed_listing(content, url))
        ):
            continue

        if structured := structured_listing(result.html or ""):
            content = f"{structured}\n{content}"

        if source == "Indeed" and (
            posted := indeed_posted.get(get_source_job_id(url, source))
        ):
            content = f"{posted}\n\n{content}"

        documents.append(
            JobDocument(
                content=content[:MAX_DOCUMENT_LENGTH],
                source=source,
                url=url,
            )
        )

    for source in config.sources:
        if any(
            is_blocked(r)
            for r in detail_results
            if get_job_source_from_url(r.url) == source
        ):
            source_issues.append(
                JobSourceIssue(
                    source=source, message="The source blocked automated access."
                )
            )
        elif detail_urls.get(source) and not any(
            document.source == source for document in documents
        ):
            source_issues.append(
                JobSourceIssue(
                    source=source,
                    message="Job links were found, but their details could not be read.",
                )
            )

    log_jobs_scraper(
        "warn" if source_issues else "info",
        "crawl.details.completed",
        scan_id,
        {
            "durationMs": elapsed_ms(details_started_at),
            "issues": [issue.model_dump(by_alias=True) for issue in source_issues],
            "sources": {
                source: {
                    **_summarize_source_crawl(
                        source, selected_detail_urls, detail_results
                    ),
                    "documents": [
                        document.url
                        for document in documents
                        if document.source == source
                    ],
                }
                for source in JOB_SOURCES
            },
        },
    )

    return documents, source_issues


def build_search_urls(config: JobScraperConfig) -> list[str]:
    lookback_seconds = get_crawl_lookback_seconds(config)
    jobstreet_days = 1 if lookback_seconds <= 86_400 else 7
    urls: list[str] = []

    for role in config.roles:
        encoded_role = quote(role, safe="")
        slug = quote(role.lower().replace(" ", "-"), safe="")

        if "LinkedIn" in config.sources:
            if config.philippines_work_modes:
                urls.append(
                    _build_linkedin_search_url(
                        encoded_role,
                        "Philippines",
                        config.philippines_work_modes,
                        lookback_seconds,
                    )
                )

            if config.worldwide_work_modes:
                urls.append(
                    _build_linkedin_search_url(
                        encoded_role,
                        "Worldwide",
                        config.worldwide_work_modes,
                        lookback_seconds,
                    )
                )

        if "JobStreet" in config.sources:
            urls.append(
                f"https://ph.jobstreet.com/{slug}-jobs?daterange={jobstreet_days}"
            )

        if "OnlineJobs.ph" in config.sources:
            urls.append(
                "https://www.onlinejobs.ph/jobseekers/jobsearch"
                f"?jobkeyword={encoded_role}&gig=on&partTime=on&fullTime=on"
                "&isFromJobsearchForm=1"
            )

        if "Indeed" in config.sources:
            urls.append(
                f"https://ph.indeed.com/jobs?q={encoded_role}&l=Philippines"
                f"&fromage={jobstreet_days}&sort=date"
            )

    return urls


def _build_linkedin_search_url(
    encoded_role: str,
    location: str,
    work_modes: Sequence[WorkMode],
    lookback_seconds: int,
) -> str:
    work_mode_ids = {"Hybrid": "3", "Onsite": "1", "Remote": "2"}
    encoded_modes = quote(",".join(work_mode_ids[mode] for mode in work_modes), safe="")

    return (
        f"https://www.linkedin.com/jobs/search/?keywords={encoded_role}"
        f"&location={quote(location, safe='')}"
        f"&f_TPR=r{lookback_seconds}&f_WT={encoded_modes}"
    )


@domain_operation("jobs-scraper.crawl")
async def crawl_urls(urls: list[str]) -> list[CrawlResult]:
    if not urls:
        return []

    results: dict[str, CrawlResult] = {}
    denied: set[JobSource] = set()
    slots = asyncio.Semaphore(3)
    # Serialize requests within each board so a denial stops subsequent requests.
    locks = {name: asyncio.Lock() for name in JOB_SOURCES}

    robots: dict[JobSource, RobotFileParser] = {}
    crawler: AsyncWebCrawler | None = None
    browser_lock = asyncio.Lock()
    browser_failure: Exception | None = None

    async def browser() -> AsyncWebCrawler:
        nonlocal crawler, browser_failure
        async with browser_lock:
            if browser_failure:
                raise browser_failure
            if crawler is None:
                config = BrowserConfig(
                    headless=True,
                    verbose=False,
                    headers={"Accept-Language": "en-US,en;q=0.9"},
                )
                try:
                    crawler = await stack.enter_async_context(
                        AsyncWebCrawler(config=config)
                    )
                except Exception as error:
                    browser_failure = error
                    raise
            return crawler

    async def read(url: str, client: httpx.AsyncClient) -> None:
        source = get_job_source_from_url(url)
        if not source:
            return
        async with locks[source], slots:
            if source in denied:
                return
            try:
                if source not in robots:
                    response = await client.get(urljoin(url, "/robots.txt"))
                    policy = RobotFileParser()
                    if response.status_code == 404:
                        policy.allow_all = True
                    elif response.is_success:
                        policy.parse(response.text.splitlines())
                    else:
                        policy.disallow_all = True
                    robots[source] = policy
                if not robots[source].can_fetch("*", url):
                    results[url] = CrawlResult(success=False, status_code=403, url=url)
                    denied.add(source)
                    return
                page = await _static_page(client, url, source)
                if page is None:
                    active = await browser()
                    raw = await active.arun(url=url, config=browser_settings(source))
                    page = CrawlResult.model_validate(
                        {
                            "url": raw.url,
                            "html": raw.html,
                            "links": raw.links or {},
                            "success": raw.success,
                            "status_code": raw.status_code,
                            "error_message": raw.error_message,
                            "markdown": getattr(
                                raw.markdown, "raw_markdown", raw.markdown
                            ),
                        }
                    )
                    if get_job_source_from_url(page.url) != source:
                        page = CrawlResult(success=False, url=url, status_code=403)
                if is_blocked(page):
                    denied.add(source)
                results[url] = page
            except (
                httpx.HTTPError,
                PlaywrightError,
                OSError,
                RuntimeError,
                ValueError,
            ) as error:
                logger.warning(
                    "Failed to read %s listing (%s)", source, type(error).__name__
                )
                results[url] = CrawlResult(
                    success=False, url=url, error_message=type(error).__name__
                )

    try:
        async with (
            asyncio.timeout(CRAWL_TIMEOUT_SECONDS),
            httpx.AsyncClient(timeout=12, follow_redirects=False) as client,
            AsyncExitStack() as stack,
            asyncio.TaskGroup() as tasks,
        ):
            for url in dict.fromkeys(urls):
                tasks.create_task(read(url, client))
    except TimeoutError:
        # Retain completed boards. The caller reports missing sources individually.
        pass
    except Exception as error:
        raise Crawl4AiUnavailableError(error) from error

    if browser_failure and not any(page.success for page in results.values()):
        raise Crawl4AiUnavailableError(browser_failure)
    return [results.get(url) or CrawlResult(success=False, url=url) for url in urls]


def browser_settings(source: JobSource) -> CrawlerRunConfig:
    onlinejobs = source == "OnlineJobs.ph"
    return CrawlerRunConfig(
        cache_mode=CacheMode.BYPASS,
        wait_until="networkidle" if onlinejobs else "domcontentloaded",
        delay_before_return_html=2 if onlinejobs else 0.2,
        page_timeout=60_000,
        locale="en-US",
        timezone_id="Asia/Manila",
        check_robots_txt=True,
        stream=False,
    )


async def _static_page(
    client: httpx.AsyncClient, url: str, source: JobSource
) -> CrawlResult | None:
    response = await client.get(url)
    page = CrawlResult(
        url=url, success=response.is_success, status_code=response.status_code
    )
    if not page.success:
        # Never escalate denials, redirects, or rate limits to the browser.
        if response.is_redirect:
            page.status_code = 403
        return page

    page.html = response.text
    soup = BeautifulSoup(response.text, "html.parser")
    page.markdown = soup.get_text("\n", strip=True)
    if is_blocked(page):
        return page
    if normalize_job_url(url, source):
        return page if structured_listing(response.text) else None

    page.links.internal = [
        CrawlLink(href=urljoin(url, str(link["href"])))
        for link in soup.select("a[href]")
    ]
    return page if extract_job_urls([page], source) else None


def structured_listing(html: str) -> str:
    """Keep JobPosting facts alongside the visible text for all strategies."""
    for script in BeautifulSoup(html, "html.parser").select(
        'script[type="application/ld+json"]'
    ):
        try:
            raw = json.loads(script.get_text())
        except ValueError:
            continue
        entries = raw if isinstance(raw, list) else [raw]
        for item in entries:
            if not isinstance(item, dict):
                continue
            graph = item.get("@graph")
            if isinstance(graph, list):
                entries.extend(graph)
            if item.get("@type") != "JobPosting":
                continue
            organization = item.get("hiringOrganization")
            location = item.get("jobLocation")
            if isinstance(location, list):
                location = next(iter(location), None)
            address = location.get("address") if isinstance(location, dict) else None
            fields = {
                "Title": item.get("title"),
                "Company": organization.get("name")
                if isinstance(organization, dict)
                else None,
                "Location": address.get("addressLocality")
                if isinstance(address, dict)
                else None,
                "Country": address.get("addressCountry")
                if isinstance(address, dict)
                else None,
                "Posted": item.get("datePosted"),
                "Work mode": "Remote"
                if item.get("jobLocationType") == "TELECOMMUTE"
                else None,
            }
            return "\n".join(
                f"{name}: {value}"
                for name, value in fields.items()
                if isinstance(value, str)
            )
    return ""


def extract_job_urls(results: list[CrawlResult], source: JobSource) -> list[str]:
    urls: dict[str, None] = {}

    for result in results:
        if not result.success or is_blocked(result):
            continue
        for link in [*result.links.internal, *result.links.external]:
            normalized = normalize_job_url(link.href, source)

            if normalized:
                urls[normalized] = None

    return list(urls)


def normalize_job_url(url: str, source: JobSource) -> str:
    try:
        parsed = urlparse(url)

        if (
            parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or get_job_source_from_url(url) != source
        ):
            return ""

        if source == "Indeed":
            job_ids = parse_qs(parsed.query).get("jk", [])
            if (
                parsed.path not in {"/viewjob", "/rc/clk", "/pagead/clk"}
                or len(job_ids) != 1
                or not re.fullmatch(r"[a-fA-F0-9]{16}", job_ids[0])
            ):
                return ""

            return f"{JOB_URL_PREFIXES['Indeed']}{job_ids[0].lower()}"

        if source == "LinkedIn":
            if not LINKEDIN_PATH.match(parsed.path):
                return ""

            hostname = urlparse(JOB_URL_PREFIXES["LinkedIn"]).hostname
        elif source == "JobStreet":
            if not JOBSTREET_PATH.match(parsed.path):
                return ""

            hostname = urlparse(JOB_URL_PREFIXES["JobStreet"]).hostname
        else:
            if not ONLINEJOBS_PATH.fullmatch(parsed.path):
                return ""

            hostname = urlparse(JOB_URL_PREFIXES["OnlineJobs.ph"]).hostname

        return urlunparse(("https", hostname or "", parsed.path, "", "", ""))
    except ValueError:
        return ""


def read_markdown(result: CrawlResult) -> str:
    if isinstance(result.markdown, str):
        return result.markdown

    if isinstance(result.markdown, dict):
        raw_markdown = result.markdown.get("raw_markdown")
        return raw_markdown if isinstance(raw_markdown, str) else ""

    return ""


def is_blocked(result: CrawlResult) -> bool:
    return bool(
        result.status_code in {401, 403, 429}
        or BLOCKED_PATTERN.search(
            f"{result.error_message or ''} {read_markdown(result)}"
        )
    )


def is_indeed_listing(content: str, url: str) -> bool:
    # Rejects sign-in/verification pages (often 200 or 307) and panes bound to another job.
    job_ids = set(re.findall(r"fromjk=([a-f0-9]{16})", content))
    return "Full job description" in content and job_ids <= {
        get_source_job_id(url, "Indeed")
    }


def read_indeed_posted_labels(results: list[CrawlResult]) -> dict[str, str]:
    # Indeed dates exist only in search-card JSON; createDate drives its visible "N days ago" label.
    labels: dict[str, str] = {}

    for result in results:
        html = result.html or ""
        start = html.find(INDEED_JOB_CARDS)
        if start < 0:
            continue

        try:
            data, _ = json.JSONDecoder().raw_decode(html, start + len(INDEED_JOB_CARDS))
            jobs = data["metaData"]["mosaicProviderJobCardsModel"]["results"]
        except (KeyError, TypeError, ValueError):
            continue

        for job in jobs:
            job_id, created_ms = job.get("jobkey"), job.get("createDate")
            if isinstance(job_id, str) and isinstance(created_ms, int):
                posted_at = datetime.fromtimestamp(created_ms / 1000, MANILA)
                labels[job_id] = (
                    f"Posted on Indeed: {job.get('formattedRelativeTime', '')} "
                    f"({posted_at.isoformat(timespec='minutes')})"
                )

    return labels


def _summarize_crawl_batch(
    urls: list[str], results: list[CrawlResult]
) -> dict[str, dict[str, int]]:
    return {
        source: _summarize_source_crawl(source, urls, results) for source in JOB_SOURCES
    }


def _summarize_source_crawl(
    source: str, urls: list[str], results: list[CrawlResult]
) -> dict[str, int]:
    source_results = [
        result for result in results if get_job_source_from_url(result.url) == source
    ]

    return {
        "requestedCount": len(
            [url for url in urls if get_job_source_from_url(url) == source]
        ),
        "returnedCount": len(source_results),
        "successfulCount": len([r for r in source_results if r.success]),
        "blockedCount": len([r for r in source_results if is_blocked(r)]),
    }
