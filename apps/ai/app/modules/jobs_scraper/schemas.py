from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable, Iterable
from datetime import date, datetime
from typing import Annotated, ClassVar, Literal
from urllib.parse import urlparse

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)
from pydantic.alias_generators import to_camel

# Progress the API shows while a scan runs; count is the number of listings at that step.
ScanStep = Literal["SEARCHING", "READING", "ANALYZING"]
OnScanStep = Callable[[ScanStep, int | None], Awaitable[None]]


async def ignore_scan_step(_step: ScanStep, _count: int | None) -> None:
    return None


JOB_SOURCES = ("LinkedIn", "JobStreet", "OnlineJobs.ph")
JOB_WORK_MODES = ("Remote", "Hybrid", "Onsite")

JOB_URL_PREFIXES = {
    "LinkedIn": "https://www.linkedin.com/jobs/view/",
    "JobStreet": "https://ph.jobstreet.com/job/",
    "OnlineJobs.ph": "https://www.onlinejobs.ph/jobseekers/job/",
}

JOB_CLASSIFICATIONS = ("MATCH", "POTENTIAL", "REJECTED")

JobSource = Literal["LinkedIn", "JobStreet", "OnlineJobs.ph"]
WorkMode = Literal["Remote", "Hybrid", "Onsite"]
ReviewedWorkMode = Literal["Remote", "Hybrid", "Onsite", "Unclear"]
JobClassification = Literal["MATCH", "POTENTIAL", "REJECTED"]

Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
Criterion = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]


class CamelModel(BaseModel):
    """Wire format stays camelCase so web, Nest, and this service agree."""

    model_config: ClassVar[ConfigDict] = ConfigDict(
        alias_generator=to_camel, populate_by_name=True
    )


def unique_strings(values: Iterable[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []

    for value in values:
        key = value.lower()

        if key not in seen:
            seen.add(key)
            result.append(value)

    return result


class JobScraperConfig(CamelModel):
    # Custom tags extend the extractor vocabulary. They never control eligibility.
    required_technologies: Annotated[list[Criterion], Field(max_length=30)] = []
    excluded_technologies: Annotated[list[Criterion], Field(max_length=30)] = []
    sources: Annotated[list[JobSource], Field(min_length=1)]

    @field_validator(
        "required_technologies",
        "excluded_technologies",
        "sources",
        mode="after",
    )
    @classmethod
    def _dedupe(cls, value: list[str]) -> list[str]:
        return unique_strings(value)


DEFAULT_JOB_SCRAPER_CONFIG = JobScraperConfig(sources=list(JOB_SOURCES))


class JobBase(CamelModel):
    title: Text
    employment_type: str | None = None
    listing_created_date: str | None = None
    listing_updated_date: str | None = None
    date_issue: str | None = Field(default=None, exclude=True)
    company: Text
    location: Text
    country: Text
    level: Text
    source: JobSource
    url: Text
    posted_at: str | None
    posted_text: Text | None
    summary: Text
    matched_skills: list[Text]

    @field_validator("url", mode="after")
    @classmethod
    def _http_url(cls, value: str) -> str:
        parsed = urlparse(value)

        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("url must be an http(s) URL")

        return value

    @field_validator("posted_at", mode="after")
    @classmethod
    def _offset_datetime(cls, value: str | None) -> str | None:
        # Drop malformed postedAt values so one bad timestamp does not fail the entire scan.
        if value is None:
            return None

        try:
            parsed = datetime.fromisoformat(value)
        except ValueError:
            return None

        return value if parsed.tzinfo else None


class DiscoveredJob(JobBase):
    work_mode: WorkMode
    posted_date: str

    @field_validator("posted_date", mode="after")
    @classmethod
    def _iso_date(cls, value: str) -> str:
        _ = date.fromisoformat(value)
        return value


class PotentialJob(JobBase):
    work_mode: ReviewedWorkMode
    posted_date: str | None
    review_reasons: Annotated[list[Text], Field(min_length=1)]

    @field_validator("posted_date", mode="after")
    @classmethod
    def _iso_date(cls, value: str | None) -> str | None:
        if value is not None:
            _ = date.fromisoformat(value)

        return value


class JobExtraction(CamelModel):
    """All strategies produce the same classification candidates."""

    jobs: list[DiscoveredJob]
    potential_jobs: list[PotentialJob]
    rejected_jobs: list[PotentialJob]


class JobSourceIssue(CamelModel):
    message: str
    source: JobSource


class JobDocument(BaseModel):
    content: str
    source: JobSource
    url: str
    detail_missing: bool = Field(default=False, exclude=True)


class Listing(CamelModel):
    url: Annotated[str, StringConstraints(max_length=2048)]
    detail_read: bool = Field(default=False, exclude=True)
    content: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30_000)
    ]


AlertHtml = Annotated[str, StringConstraints(min_length=1, max_length=180_000)]


class BrowserSnapshot(CamelModel):
    html: AlertHtml
    page_url: Annotated[str, StringConstraints(max_length=2048)]
    captured_at: Annotated[str, StringConstraints(max_length=48)]


class ScanRequest(CamelModel):
    include_checkpoint: bool = False
    discovery: Literal["listing", "google", "codex", "automatic"] = "listing"
    providers: list[Literal["codex", "claude", "agy"]] = Field(
        default_factory=list, max_length=3
    )
    refresh: bool = False
    retry_listings: list[Listing] = Field(default_factory=list, max_length=6)
    alert_html: list[AlertHtml | BrowserSnapshot] = Field(
        default_factory=list, max_length=5
    )
    search_text: str = Field(default="", max_length=60_000)
    failed_sources: list[JobSource] = Field(default_factory=list, max_length=3)
    timed_out_sources: list[JobSource] = Field(default_factory=list, max_length=3)

    @property
    def search_results(self) -> bool:
        return self.discovery != "listing"

    @property
    def search_boards(self) -> bool:
        return (
            self.discovery == "automatic" and bool(self.providers) and not self.refresh
        )

    mode: Literal["rule-based", "llm-based", "agentic"] = "rule-based"
    fallback: bool = False
    listings: list[Listing] = Field(default_factory=list, max_length=90)
    config: JobScraperConfig
    scan_id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    scanned_at: datetime | None = None


class PreparedScan(CamelModel):
    documents: list[JobDocument] = Field(max_length=90)
    source_issues: list[JobSourceIssue]
    checked_at: datetime | None = Field(default=None, exclude=True)


class ListingFacts(CamelModel):
    """Only verbatim excerpts. Ownership, URLs and grading stay on the server."""

    title: str
    company: str
    location: str
    country: str
    level: str
    work_mode: str
    posted_text: str


class AgentSubmission(CamelModel):
    request: ScanRequest
    prepared: PreparedScan
    # Values are untrusted and validated individually to preserve partial results.
    evidence: list[dict[str, object]] = Field(max_length=40)


class ScannedJob(CamelModel):
    """One graded listing, flattened into the row Nest stores."""

    classification: JobClassification
    source: JobSource
    source_job_id: str
    employment_type: str | None = None
    listing_created_date: str | None = None
    listing_updated_date: str | None = None
    url: str
    title: str
    company: str
    location: str
    country: str
    work_mode: ReviewedWorkMode
    level: str
    posted_date: str | None
    posted_at: str | None
    posted_text: str | None
    summary: str
    description: str
    matched_skills: list[str]
    review_reasons: list[str]


class ExpiredPosting(CamelModel):
    source: JobSource
    url: str
    posted_date: str
    posted_text: str | None


class ScanResult(CamelModel):
    search_results: bool = False
    scan_id: str
    scanned_at: datetime
    document_count: int
    jobs: list[ScannedJob]
    expired_postings: list[ExpiredPosting] = Field(default_factory=list)
    source_issues: list[JobSourceIssue]


class ScanProgress(CamelModel):
    type: Literal["step"] = "step"
    step: ScanStep
    count: int | None = None


class ScanFailure(CamelModel):
    type: Literal["error"] = "error"
    error: str
    status: int


class ScanComplete(CamelModel):
    type: Literal["result"] = "result"
    result: ScanResult | PreparedScan


class ScanCheckpoint(CamelModel):
    type: Literal["checkpoint"] = "checkpoint"
    result: ScanResult


ScanEvent = Annotated[
    ScanProgress | ScanFailure | ScanComplete | ScanCheckpoint,
    Field(discriminator="type"),
]
