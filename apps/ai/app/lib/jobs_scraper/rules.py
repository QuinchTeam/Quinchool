from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

from app.modules.jobs_scraper.schemas import (
    JOB_URL_PREFIXES,
    DiscoveredJob,
    JobDocument,
    JobScraperConfig,
    JobSource,
    ListingFacts,
    PotentialJob,
)

MANILA = timezone(timedelta(hours=8), "Asia/Manila")

_RELATIVE_POSTED = re.compile(
    r"\b(\d{1,5})\s*(m|mins?|minutes?|h|hrs?|hours?)\s+ago", re.IGNORECASE
)


def infer_posted_at(posted_text: str | None, scanned_at: datetime) -> str | None:
    # Day-old labels do not establish a posting time.
    match = _RELATIVE_POSTED.search(posted_text or "")
    if not match:
        return None

    amount = int(match.group(1))
    unit = match.group(2).lower()
    delta = (
        timedelta(minutes=amount) if unit.startswith("m") else timedelta(hours=amount)
    )
    return (scanned_at - delta).isoformat()


def dated_today(job: DiscoveredJob | PotentialJob, now: datetime) -> bool:
    if job.date_issue:
        return False
    day = job.posted_date or job.listing_created_date or job.listing_updated_date
    return posted_today(day, job.posted_at, now)


def get_job_rejection_reasons(
    job: DiscoveredJob | PotentialJob,
    config: JobScraperConfig,
    now: datetime,
    description: str = "",
) -> list[str]:
    reasons: list[str] = []

    if get_job_source_from_url(job.url) != job.source or not job.url.startswith(
        JOB_URL_PREFIXES[job.source]
    ):
        reasons.append(f"The URL is not a {job.source} job listing.")

    if job.source not in config.sources:
        reasons.append(f"{job.source} is not one of your enabled sources.")

    if not dated_today(job, now):
        reasons.append("The listing does not have a confirmed job date today.")

    if not is_developer_job(job.title, f"{job.summary} {description}"):
        reasons.append("The listing does not describe a coding role.")

    return reasons


_CODING_ROLE = re.compile(
    r"(?<!\w)(?:developer|programmer|coder|SWE|SDET|DevOps|SRE|programming|"
    r"front[\s-]*end|back[\s-]*end|full[\s-]*stack|forward[\s-]+deployed|"
    r"(?:software|applications?|web|mobile|iOS|Android|AI|ML|machine learning|"
    r"artificial intelligence|LLM|data|platform|cloud|site reliability|"
    r"QA automation|test automation|automation|embedded|firmware|game|"
    r"Python|Java|JavaScript|TypeScript|Golang|Rust|React|PHP|Ruby|Node\.?js|"
    r"C\+\+|C#|\.NET)\s+(?:development\s+)?(?:engineer|architect|lead|intern|manager|specialist))\b",
    re.IGNORECASE,
)
_CODING_WORK = re.compile(
    r"\b(?:write|writing|develop|build|implement|maintain|debug|deploy|design)(?:s|ing)?\s+"
    r"(?:[\w-]+\s+){0,4}(?:code|software|APIs?|applications?|microservices|"
    r"websites?|scripts?|automated tests|data pipelines|mobile apps?)\b",
    re.IGNORECASE,
)


def is_developer_job(title: str, description: str = "") -> bool:
    title = re.sub(r"[‐‑–]", "-", title)
    if re.search(
        r"\b(?:recruiter|sales|business developer|full[\s-]*stack designer|front[\s-]*end designer|real estate|property developer|medical coder|account executive|talent acquisition|performance marketing specialist)\b",
        title,
        re.IGNORECASE,
    ):
        return False
    return bool(_CODING_ROLE.search(title) or _CODING_WORK.search(description))


def find_matching_criterion(text: str, criteria: Sequence[str]) -> str | None:
    return next(
        (
            criterion
            for criterion in criteria
            if text_matches_criterion(text, criterion)
        ),
        None,
    )


def text_matches_criterion(text: str, criterion: str) -> bool:
    trimmed = criterion.strip()

    if not trimmed:
        return False

    escaped = r"\s+".join(re.escape(part) for part in trimmed.split())
    prefix = r"\b" if re.match(r"[A-Za-z0-9_]", trimmed[0]) else ""
    suffix = r"\b" if re.match(r"[A-Za-z0-9_]", trimmed[-1]) else ""

    return re.search(prefix + escaped + suffix, text, re.IGNORECASE) is not None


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

    if hostname == "ph.jobstreet.com":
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


# Names adapted from the Philippine Statistics Authority's PSGC summary (CC BY 4.0).
_PH_LOCATION = re.compile(
    r"\b(?:Philippines|Luzon|Visayas|Mindanao|National Capital Region|NCR|"
    r"Manila|Makati|Taguig|Pasig|Quezon|Mandaluyong|Marikina|Caloocan|"
    r"Pasay|Para[ñn]aque|Muntinlupa|Alabang|Las Pi[ñn]as|Malabon|Navotas|"
    r"Valenzuela|Pateros|Bonifacio Global City|BGC|Cordillera|Abra|Apayao|"
    r"Benguet|Ifugao|Kalinga|Mountain Province|Baguio|Ilocos|La Union|"
    r"Pangasinan|Batanes|Cagayan|Isabela|Nueva Vizcaya|Quirino|Aurora|"
    r"Bataan|Bulacan|Nueva Ecija|Pampanga|Tarlac|Zambales|Angeles City|"
    r"Olongapo|Calabarzon|Batangas|Cavite|Laguna|Rizal|Lucena|Mimaropa|"
    r"Marinduque|Mindoro|Palawan|Romblon|Puerto Princesa|Bicol|Albay|"
    r"Camarines (?:Norte|Sur)|Catanduanes|Masbate|Sorsogon|Aklan|Antique|"
    r"Capiz|Guimaras|Iloilo|Negros|Siquijor|Bacolod|Dumaguete|Bohol|Cebu|"
    r"Lapu[- ]Lapu|Mandaue|Biliran|Samar|Leyte|Tacloban|Sulu|Zamboanga|"
    r"Bukidnon|Camiguin|Lanao|Misamis|Iligan|Davao|SOCCSKSARGEN|Cotabato|"
    r"Sultan Kudarat|Sarangani|General Santos|Caraga|Agusan|Dinagat Islands|"
    r"Surigao|Butuan|BARMM|Bangsamoro|Basilan|Tawi[- ]Tawi|Maguindanao)\b",
    re.IGNORECASE,
)
_NO_PLACE = re.compile(
    r"(?:remote|unknown|wfh|work from home|hybrid|on[- ]?site|unspecified)?",
    re.IGNORECASE,
)


def accepts_philippine_applicants(document: JobDocument, facts: ListingFacts) -> bool:
    if document.source == "OnlineJobs.ph":
        return True
    if (
        document.source == "JobStreet"
        and document.url.startswith(JOB_URL_PREFIXES["JobStreet"])
        and facts.country.strip().casefold() in ("", "unknown")
        and _NO_PLACE.fullmatch(facts.location.strip())
    ):
        return True
    return philippine_location(facts.country, facts.location, document.content)


def philippine_location(country: str, location: str, text: str) -> bool:
    """Check job and applicant geography independently of the source."""
    if country.strip().casefold() not in ("", "unknown"):
        return country.strip().casefold() in (
            "philippines",
            "ph",
            "phl",
            "the philippines",
        )
    if _PH_LOCATION.search(location) or re.search(r"\b(?:PH|PHL)\b", location):
        return True
    if not _NO_PLACE.fullmatch(location.strip()):
        return False
    return bool(
        re.search(
            r"\b(?:work(?:ing)? (?:in|from)|candidates? (?:in|from)|applicants? (?:in|from)|"
            r"based in|open to|remote[ ,–-]+|location:)\s*(?:the )?Philippines\b|"
            r"\bPhilippines(?:[- ]based|[ ,()–-]+(?:remote|hybrid|onsite))\b|"
            r"^Title: .+?\s+in (?:the )?Philippines\b|"
            r"^\s*(?:[\w .-]+,\s*)?Philippines\s*$",
            text,
            re.IGNORECASE | re.MULTILINE,
        )
    )
