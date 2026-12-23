from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    DiscoveredJob,
    JobScraperConfig,
    JobSource,
    PotentialJob,
    WorkMode,
)

MANILA = timezone(timedelta(hours=8), "Asia/Manila")

_RELATIVE_POSTED = re.compile(
    r"\b(\d{1,5})\s*(m|mins?|minutes?|h|hrs?|hours?)\s+ago", re.IGNORECASE
)


def infer_posted_at(posted_text: str | None, scanned_at: datetime) -> str | None:
    # ponytail: minutes/hours only; "2d ago" has no real time, so it stays date-only.
    match = _RELATIVE_POSTED.search(posted_text or "")
    if not match:
        return None

    amount = int(match.group(1))
    unit = match.group(2).lower()
    delta = (
        timedelta(minutes=amount) if unit.startswith("m") else timedelta(hours=amount)
    )
    return (scanned_at - delta).isoformat()


def get_job_rejection_reasons(
    job: DiscoveredJob | PotentialJob,
    config: JobScraperConfig,
    now: datetime,
    description: str = "",
) -> list[str]:
    is_lenient = isinstance(job, PotentialJob)
    searchable_text = " ".join(
        [job.title, job.summary, description, *job.matched_skills]
    )
    level_text = f"{job.title} {job.level}"
    excluded_level = find_matching_criterion(level_text, config.excluded_levels)
    excluded_tech = find_matching_criterion(
        searchable_text, config.excluded_technologies
    )
    reasons: list[str] = []

    if get_job_source_from_url(job.url) != job.source or not job.url.startswith(
        JOB_URL_PREFIXES[job.source]
    ):
        reasons.append(f"The URL is not a {job.source} job listing.")

    if job.source not in config.sources:
        reasons.append(f"{job.source} is not one of your enabled sources.")

    if not posted_today(job.posted_date, job.posted_at, now):
        reasons.append("The listing does not have a confirmed posting date today.")

    if job.work_mode == "Unclear":
        if not is_lenient:
            reasons.append("The work mode could not be established.")
    elif not (
        is_lenient
        and job.country == "Unknown"
        and job.work_mode in config.philippines_work_modes
    ) and not is_location_allowed(job.country, job.work_mode, config):
        reasons.append(
            f"{job.work_mode} work in {job.country} is not an allowed location and work mode."
        )

    if not any(matches_role(job.title, role) for role in config.roles):
        reasons.append(f'"{job.title}" does not match a configured role.')

    if not (is_lenient and job.level == "Unknown") and not matches_any_criterion(
        job.level, config.included_levels
    ):
        reasons.append(f'Level "{job.level}" is not an included level.')

    if excluded_level and not matches_any_criterion(level_text, config.included_levels):
        reasons.append(
            f'The title or level matches the excluded level "{excluded_level}".'
        )

    if (
        not is_lenient
        and config.required_technologies
        and not matches_any_criterion(searchable_text, config.required_technologies)
    ):
        reasons.append("None of your required technologies were mentioned.")

    if excluded_tech:
        reasons.append(f'It mentions the excluded technology "{excluded_tech}".')

    return reasons


def matches_role(title: str, role: str) -> bool:
    # Indexed titles alternate between Full Stack, Full-Stack and Fullstack.
    def normalize(value: str) -> str:
        return re.sub(
            r"\bfull[\s‐‑–-]*stack\b", "full stack", value, flags=re.IGNORECASE
        )

    return text_matches_criterion(normalize(title), normalize(role))


def find_matching_criterion(text: str, criteria: Sequence[str]) -> str | None:
    return next(
        (
            criterion
            for criterion in criteria
            if text_matches_criterion(text, criterion)
        ),
        None,
    )


def matches_any_criterion(text: str, criteria: Sequence[str]) -> bool:
    return any(text_matches_criterion(text, criterion) for criterion in criteria)


def text_matches_criterion(text: str, criterion: str) -> bool:
    trimmed = criterion.strip()

    if not trimmed:
        return False

    escaped = r"\s+".join(re.escape(part) for part in trimmed.split())
    prefix = r"\b" if re.match(r"[A-Za-z0-9_]", trimmed[0]) else ""
    suffix = r"\b" if re.match(r"[A-Za-z0-9_]", trimmed[-1]) else ""

    return re.search(prefix + escaped + suffix, text, re.IGNORECASE) is not None


def is_location_allowed(
    country: str, work_mode: WorkMode, config: JobScraperConfig
) -> bool:
    return work_mode in config.worldwide_work_modes or (
        _is_philippines(country) and work_mode in config.philippines_work_modes
    )


def posted_today(posted_date: str | None, posted_at: str | None, now: datetime) -> bool:
    today = get_today_in_manila(now)
    if posted_date != today:
        return False
    if not posted_at:
        return True
    stamp = datetime.fromisoformat(posted_at)
    return bool(stamp.tzinfo and stamp <= now and get_today_in_manila(stamp) == today)


def get_today_in_manila(now: datetime) -> str:
    return now.astimezone(MANILA).date().isoformat()


def get_job_source_from_url(url: str) -> JobSource | None:
    hostname = (urlparse(url).hostname or "").lower()

    if hostname == "linkedin.com" or hostname.endswith(".linkedin.com"):
        return "LinkedIn"

    if hostname == "jobstreet.com" or hostname.endswith(".jobstreet.com"):
        return "JobStreet"

    if hostname == "onlinejobs.ph" or hostname.endswith(".onlinejobs.ph"):
        return "OnlineJobs.ph"

    return None


def get_source_job_id(url: str, source: JobSource) -> str:
    pathname = urlparse(url).path.rstrip("/")
    match = (
        re.search(r"/job/(\d+)", pathname)
        if source == "JobStreet"
        else re.search(r"(?:/|-)(\d+)$", pathname)
    )

    return match.group(1) if match else pathname.lower()


def _is_philippines(country: str) -> bool:
    return re.fullmatch(r"philippines|ph", country.strip(), re.IGNORECASE) is not None
