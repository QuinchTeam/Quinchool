"""Parse job HTML without executing scripts or loading linked resources."""

from __future__ import annotations

import json
import re
from collections import Counter
from collections.abc import Iterator
from datetime import datetime
from itertools import islice
from urllib.parse import urljoin, urlparse

from bs4 import BeautifulSoup, Tag

from app.lib.jobs_scraper.dates import (
    absolute_date,
    is_utc_day_rollover,
    job_date_labels,
    relative_age,
)
from app.lib.jobs_scraper.rules import (
    get_job_source_from_url,
    get_source_job_id,
    philippine_location,
)
from app.lib.scraping.discovery import JobKey, listing_identity, normalize_job_url
from app.lib.scraping.listings import merge_listing_text
from app.modules.jobs_scraper.schemas import JOB_URL_PREFIXES, JobSource, Listing

CARD_SELECTOR = (
    "article, li, tr, .job-card, .job-search-card, .jobpost-cat-box, "
    "[itemtype$='/JobPosting']"
)
JOB_LINK = 'a:is([href*="/job/"], [href*="/jobs/view/"])'
ACCESS_TITLE = re.compile(
    r"^(?:sign in|log in|linkedin login|join linkedin|access denied|just a moment|"
    r"security check|security verification|verify you are human|let's do a quick security check)\b",
    re.IGNORECASE,
)
DATE_VALUE = re.compile(
    r"(?:^20\d\d[-/]\d\d[-/]\d\d|^\d{1,2}/\d{1,2}/20\d\d|"
    r"^(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? 20\d\d|^\d{10}(?:\d{3})?$)",
    re.IGNORECASE,
)
DATE_KIND = {
    "dateposted": "Posted",
    "datepublished": "Posted",
    "posted": "Posted",
    "postedon": "Posted",
    "postedat": "Posted",
    "published": "Posted",
    "publishedon": "Posted",
    "publishedat": "Posted",
    "listed": "Posted",
    "listedon": "Posted",
    "listedat": "Posted",
    "datecreated": "Created",
    "created": "Created",
    "datemodified": "Updated",
    "datemodifiedon": "Updated",
    "modified": "Updated",
    "modifiedon": "Updated",
    "dateupdated": "Updated",
    "lastupdated": "Updated",
    "updated": "Updated",
}


def _capture(value: str | None) -> tuple[str, datetime] | None:
    if not value or len(value) > 40:
        return None
    try:
        stamp = datetime.fromisoformat(value)
    except ValueError:
        return None
    if not stamp.tzinfo or stamp.utcoffset() is None:
        return None
    return value, stamp


def _append_date(
    lines: list[str],
    kind: str,
    value: object,
    capture: tuple[str, datetime] | None,
    counts: Counter[str],
    source: str,
) -> None:
    if isinstance(value, int) and not isinstance(value, bool):
        value = str(value)
    elif isinstance(value, float) and value.is_integer():
        value = str(int(value))
    if not isinstance(value, str) or not value.strip():
        return
    value = " ".join(value.split())
    if absolute_date(value)[0]:
        line = f"{kind}: {value[:80]}"
    elif age := relative_age(value):
        if not capture:
            counts["unanchoredAgeCount"] += 1
        age_kind = {"Posted": "Posting", "Created": "Creation", "Updated": "Update"}[
            kind
        ]
        line = f"{age_kind} age: {age}"
        if capture:
            line += f" | Snapshot: {capture[0]}"
    else:
        if DATE_VALUE.match(value):
            counts["invalidJobDateCount"] += 1
        return
    if line not in lines:
        lines.append(line)
        counts[f"{kind.lower()}DateCount"] += 1
        counts[f"{source}DateCount"] += 1
        if " age: " in line:
            counts["relativeAgeCount"] += 1


def _date_kind(node: Tag) -> str | None:
    prop = str(node.get("itemprop") or "").replace("-", "").lower()
    if prop in {
        "validthrough",
        "expires",
        "startdate",
        "enddate",
        "applicationdeadline",
    }:
        return None
    if prop in DATE_KIND:
        return DATE_KIND[prop]
    details = (
        " ".join(
            [
                " ".join(node.get("class", [])),
                str(node.get("data-automation") or ""),
                str(node.get("data-testid") or ""),
                str(node.get("property") or ""),
                str(node.get("name") or ""),
            ]
        )
        .replace("-", "")
        .replace("_", "")
        .lower()
    )
    if any(
        term in details
        for term in ("reposted", "profile", "employer", "deadline", "expiry")
    ):
        return None
    if attribute_labels := list(
        job_date_labels(str(node.get("aria-label") or node.get("title") or ""))
    ):
        return attribute_labels[0][0]
    if "updated" in details or "modified" in details:
        return "Updated"
    if "created" in details:
        return "Created"
    if (
        "posted" in details
        or "published" in details
        or "listingdate" in details
        or (node.name == "time" and "jobsearchcardlistdate" in details)
        or "jobdetaildate" in details
        or "dateposted" in details
        or node.has_attr("pubdate")
    ):
        return "Posted"
    return None


def _date_lines(
    container: Tag,
    capture: tuple[str, datetime] | None,
    counts: Counter[str],
    card_source: JobSource | None = None,
) -> list[str]:
    lines: list[str] = []
    for node in container.select(
        'time, [itemprop], [data-automation="job-detail-date"], '
        '[data-automation="jobListingDate"], .posted-time-ago__text, .date-posted, '
        'meta[property="article:published_time"], meta[property="datePosted"], '
        'meta[property="dateCreated"], meta[property="dateModified"], '
        'meta[name="datePosted"], meta[name="dateCreated"], meta[name="dateModified"]'
    ):
        kind = _date_kind(node)
        if not kind or node.find_parent(attrs={"itemprop": "hiringOrganization"}):
            continue
        source = "itemprop" if node.get("itemprop") else "board"
        stamp = node.get("datetime")
        text = node.get_text(" ", strip=True)
        if (
            card_source == "LinkedIn"
            and kind == "Posted"
            and node.name == "time"
            and any(
                c.startswith("job-search-card__listdate") for c in node.get("class", [])
            )
            and isinstance(stamp, str)
            and capture
            and is_utc_day_rollover(stamp, text, capture[1])
        ):
            lines.append(f"LinkedIn card date: {stamp}")
            stamp = None
        for value in dict.fromkeys(
            (
                stamp,
                node.get("content"),
                node.get("title"),
                node.get("aria-label"),
                text,
            )
        ):
            if not isinstance(value, str) or not value.strip():
                continue
            labels = list(job_date_labels(value))
            for category, label in labels or [(kind, value)]:
                _append_date(lines, category, label, capture, counts, source)

    for kind, value in job_date_labels(container.get_text("\n", strip=True)):
        _append_date(lines, kind, value, capture, counts, "label")
    return lines


def _structured_dates(
    job: dict[str, object],
    capture: tuple[str, datetime] | None,
    counts: Counter[str],
    source: str = "jsonld",
) -> list[str]:
    lines: list[str] = []
    for field, kind in (
        ("datePosted", "Posted"),
        ("datePublished", "Posted"),
        ("dateListed", "Posted"),
        ("postedAt", "Posted"),
        ("listingDate", "Posted"),
        ("dateCreated", "Created"),
        ("createdAt", "Created"),
        ("dateModified", "Updated"),
        ("dateUpdated", "Updated"),
        ("lastUpdated", "Updated"),
        ("updatedAt", "Updated"),
    ):
        _append_date(lines, kind, job.get(field), capture, counts, source)
    return lines


def _structured_text(value: object, limit: int) -> str:
    if isinstance(value, str):
        raw = value
    elif isinstance(value, list):
        raw = "; ".join(item for item in value[:20] if isinstance(item, str))
    else:
        return ""
    text = BeautifulSoup(raw[: limit * 4], "html.parser").get_text(" ", strip=True)
    return re.sub(r"\s*;\s*", "; ", text)[:limit]


def _action_title(value: str) -> bool:
    return bool(
        re.fullmatch(
            r"(?:apply(?: now)?(?: (?:to|for) .+)?|see more|view (?:job|details)|learn more)",
            value.strip(),
            re.IGNORECASE,
        )
    )


def _listing(
    link: object,
    title: object,
    dates: list[str],
    details: list[str],
    limit: int = 4000,
    *,
    known_job: bool = False,
) -> Listing | None:
    if not isinstance(link, str) or not link.startswith("https://") or len(link) > 2048:
        return None
    heading = " ".join(title.split())[:300] if isinstance(title, str) else ""
    if not heading and (not known_job or not (dates or any(details))):
        return None
    if heading and _action_title(heading):
        return None
    lines = [f"Title: {heading}"] if heading else []
    return Listing(url=link, content="\n".join([*lines, *dates, *details])[:limit])


def _job_location(job: dict[str, object]) -> str:
    other = ""
    for key in ("jobLocation", "applicantLocationRequirements"):
        places = job.get(key, [])
        for place in places if isinstance(places, list) else [places]:
            if isinstance(place, str) and place.strip():
                city = " ".join(place.split())[:300]
                if philippine_location("", city, ""):
                    return f"Country: Philippines\nLocation: {city}"
                other = other or f"Location: {city}"
                continue
            if not isinstance(place, dict):
                continue
            address = place.get("address", place)
            if not isinstance(address, dict):
                continue
            country = address.get("addressCountry")
            if isinstance(country, dict):
                country = country.get("name")
            if place.get("@type") == "Country":
                country = place.get("name")
            city = " ".join(
                str(address.get("addressLocality") or place.get("name") or "").split()
            )[:300]
            if philippine_location(str(country or ""), city, ""):
                return f"Country: Philippines\nLocation: {city or 'Philippines'}"
            if isinstance(country, str) and country.strip() and not other:
                other = f"Country: {' '.join(country.split())[:120]}"
                if city:
                    other += f"\nLocation: {city}"
    return other


def _postings(value: object, depth: int = 0) -> Iterator[dict]:
    if depth > 6:
        return
    if isinstance(value, list):
        for item in value:
            yield from _postings(item, depth + 1)
    elif isinstance(value, dict):
        kind = value.get("@type")
        if kind == "JobPosting" or isinstance(kind, list) and "JobPosting" in kind:
            yield value
        else:
            for key in ("@graph", "mainEntity", "itemListElement", "item"):
                if key in value:
                    yield from _postings(value[key], depth + 1)


def _job_link(href: object, origin: str) -> str:
    if not isinstance(href, str) or len(href) > 2048:
        return ""
    if href.startswith("/") and not href.startswith("//"):
        href = origin + href
    if not href.startswith("https://"):
        return ""
    try:
        source = get_job_source_from_url(href)
    except ValueError:
        return ""
    return normalize_job_url(href, source) if source else ""


def _job_identity(url: object) -> tuple[JobSource, str] | None:
    return listing_identity(url) if isinstance(url, str) else None


def _job_details(job: dict[str, object], limit: int) -> list[str]:
    details = [_job_location(job)]
    company = job.get("hiringOrganization")
    if isinstance(company, dict):
        company = company.get("name")
    for label, field, size in (
        ("Company", company or job.get("companyName"), 300),
        ("Employment type", job.get("employmentType"), 200),
        ("Level", job.get("seniorityLevel"), 120),
        ("Work mode", job.get("workMode"), 120),
        ("Skills", job.get("skills"), 300),
        ("Qualifications", job.get("qualifications"), 400),
        ("Responsibilities", job.get("responsibilities"), 400),
    ):
        if value := _structured_text(field, size):
            details.append(f"{label}: {' '.join(value.split())}")
    if job.get("jobLocationType") == "TELECOMMUTE":
        details.append("Work mode: Remote")
    description = job.get("description") or job.get("jobDescription")
    if isinstance(description, str) and description.strip():
        body = BeautifulSoup(description[: limit * 2], "html.parser")
        details.append(body.get_text(" ", strip=True))
    return details


def _structured(
    soup: BeautifulSoup,
    origin: str,
    page_url: str | None,
    capture: tuple[str, datetime] | None,
    counts: Counter[str],
    target: JobKey | None = None,
) -> Iterator[Listing]:
    groups = []
    for script in soup.select('script[type="application/ld+json"]')[:50]:
        try:
            data = json.loads(script.get_text())
        except (ValueError, RecursionError):
            counts["malformedJsonCount"] += 1
            continue
        if jobs := list(_postings(data)):
            groups.append((data, jobs))
    for data, jobs in groups:
        for job in jobs:
            url = job.get("url")
            identifier = _job_link(job.get("@id"), origin)
            if target and identifier and listing_identity(identifier) != target:
                continue
            url = url or identifier
            if (
                not url
                and page_url
                and len(groups) == len(jobs) == 1
                and isinstance(data, dict)
                and (
                    job is data
                    or job is data.get("mainEntity")
                    or isinstance(data.get("@graph"), list)
                    and any(item is job for item in data["@graph"])
                )
            ):
                url = page_url
            if not (url := _job_link(url, origin)):
                counts["invalidLinkCount"] += 1
                continue
            if target and listing_identity(url) != target:
                continue
            if not isinstance(job.get("title"), str) or not job["title"].strip():
                counts["missingTitleCount"] += 1
                if not target:
                    continue
            dates = _structured_dates(job, capture, counts)
            if not dates:
                counts["missingDateCount"] += 1
            size = 30_000 if target else 4000
            details = _job_details(job, size)
            if listing := _listing(
                url, job.get("title"), dates, details, size, known_job=bool(target)
            ):
                yield listing


def _jobstreet_results(
    soup: BeautifulSoup, counts: Counter[str]
) -> Iterator[tuple[JobKey, dict]]:
    for script in soup.find_all("script", src=False):
        text = script.get_text()
        match = re.search(r"(?m)^\s*window\.SEEK_REDUX_DATA\s*=\s*", text)
        if not match:
            continue
        try:
            state, _ = json.JSONDecoder().raw_decode(text, match.end())
            jobs = state["results"]["results"]["jobs"]
        except (KeyError, TypeError):
            continue
        except (ValueError, RecursionError):
            counts["malformedJsonCount"] += 1
            continue
        if isinstance(jobs, list):
            for job in jobs[:100]:
                if isinstance(job, dict) and str(job.get("id", "")).isdigit():
                    yield (
                        ("JobStreet", str(job["id"])),
                        {"listingDate": job.get("listingDate")},
                    )


def _embedded_jobs(
    soup: BeautifulSoup,
    origin: str,
    counts: Counter[str],
) -> Iterator[tuple[JobKey, dict]]:
    source = get_job_source_from_url(origin)
    if source == "JobStreet":
        yield from _jobstreet_results(soup, counts)
    for script in soup.select('script[type="application/json"]')[:30]:
        try:
            data = json.loads(script.get_text())
        except (ValueError, RecursionError):
            counts["malformedJsonCount"] += 1
            continue
        stack = [(data, 0)]
        visited = 0
        while stack and visited < 5000:
            value, depth = stack.pop()
            visited += 1
            if depth > 8:
                continue
            if isinstance(value, list):
                stack.extend((item, depth + 1) for item in value[:500])
            elif isinstance(value, dict):
                stack.extend(
                    (item, depth + 1)
                    for item in value.values()
                    if isinstance(item, (dict, list))
                )
                identities = {
                    identity
                    for key in ("url", "jobUrl", "job_url", "canonicalUrl")
                    if (identity := listing_identity(_job_link(value.get(key), origin)))
                }
                record_ids = {
                    str(value[key])
                    for key in ("jobId", "job_id", "jobPostingId", "postingId")
                    if key in value and isinstance(value[key], (int, str))
                }
                if source:
                    identities.update(
                        (source, record_id)
                        for record_id in record_ids
                        if record_id.isdigit()
                    )
                if len(identities) != 1:
                    continue
                identity = next(iter(identities))
                if (source and identity[0] != source) or (
                    record_ids and record_ids != {identity[1]}
                ):
                    continue
                yield identity, value


def _metadata(container: Tag) -> list[str]:
    details = []
    for label, selector in (
        (
            "Company",
            "[itemprop=hiringOrganization], .base-search-card__subtitle, .topcard__org-name-link, [data-automation=jobCompany], [data-automation=advertiser-name]",
        ),
        (
            "Employment type",
            "[itemprop=employmentType], [data-automation=jobDetailWorkType], [data-automation=job-detail-work-type]",
        ),
        ("Work mode", "[data-automation=job-detail-work-arrangement]"),
        ("Level", "[data-automation=job-detail-seniority]"),
        ("Skills", "[itemprop=skills]"),
    ):
        node = container.select_one(selector)
        if not node or (
            isinstance(container, BeautifulSoup) and node.find_parent(["li", "aside"])
        ):
            continue
        value = node.get("content") or node.get_text(" ", strip=True)
        if isinstance(value, str) and value.strip():
            details.append(f"{label}: {' '.join(value.split())[:300]}")
    return details


def _linkedin_header(container: Tag) -> tuple[str, str] | None:
    for paragraph in container.select("p:has(strong)", limit=20):
        parts = re.split(r"\s*[·•]\s*", paragraph.get_text(" ", strip=True))
        if len(parts) != 3 or not re.search(
            r"\b(?:applicants?|aplikante|people clicked apply)\b",
            parts[2],
            re.IGNORECASE,
        ):
            continue
        place, age, _ = parts
        if (
            place
            and age
            and not re.match(r"(?:updated|created)\b", age, re.IGNORECASE)
            and relative_age(age) == age
        ):
            return place, age
    return None


def _page(
    soup: BeautifulSoup,
    embedded: dict[tuple[JobSource, str], list[str]],
    origin: str,
    page_url: str | None,
    capture: tuple[str, datetime] | None,
    counts: Counter[str],
    limit: int = 4000,
) -> Listing | None:
    # A detail page can include newer dates from unrelated job cards.
    if not page_url or not (identity := listing_identity(page_url)):
        return None
    source, _ = identity
    url = normalize_job_url(page_url, source)
    for unrelated in soup.select(
        "aside, footer, nav, .similar-jobs, .related-jobs, "
        "[data-automation=similarJobs], [itemprop=hiringOrganization] time"
    ):
        unrelated.decompose()
    cards = soup.select(f":is({CARD_SELECTOR}):has(a[href])", limit=101)
    if len(cards) > 100:
        return None
    for card in reversed(cards):
        links = _card_links(card, origin)
        if not links and card.find("h1"):
            continue
        if links.keys() != {identity}:
            card.decompose()
    title = soup.select_one('h1, [data-automation="job-detail-title"]') or soup.title
    if not title or ACCESS_TITLE.match(title.get_text(" ", strip=True)):
        return None
    selector = {
        "LinkedIn": "time.posted-time-ago__text[datetime], .top-card-layout time[datetime]",
        "JobStreet": '[data-automation="job-detail-date"] time[datetime], time[data-automation="job-detail-date"]',
        "OnlineJobs.ph": '[itemprop="datePosted"], .date-posted',
    }[source]
    dates = _date_lines(soup, capture, counts)
    dates.extend(embedded.get(identity, []))
    dates = list(dict.fromkeys(dates))
    header = _linkedin_header(soup) if source == "LinkedIn" else None
    if header:
        _append_date(dates, "Posted", header[1], capture, counts, "board")
    for marker in soup.select(selector):
        _append_date(
            dates,
            "Posted",
            marker.get("datetime")
            or marker.get("content")
            or marker.get_text(" ", strip=True),
            capture,
            counts,
            "board",
        )
    if not dates and source == "OnlineJobs.ph":
        label = soup.find(
            string=lambda value: bool(value and value.strip().lower() == "date posted")
        )
        if label and label.parent and (sibling := label.parent.find_next_sibling()):
            _append_date(
                dates,
                "Posted",
                sibling.get_text(" ", strip=True),
                capture,
                counts,
                "board",
            )
    if not dates:
        counts["missingDateCount"] += 1
    description = soup.select_one(
        '[itemprop="description"], .show-more-less-html__markup, [data-automation="jobAdDetails"], '
        '[data-automation="job-detail-description"], #job-description, .job-description'
    )
    location = soup.select_one(
        '[itemprop="jobLocation"], .topcard__flavor--bullet, [data-automation="job-detail-location"], '
        '[data-automation="jobLocation"]'
    )
    details = _metadata(soup)
    for item in soup.select(".description__job-criteria-item"):
        label = item.select_one(".description__job-criteria-subheader")
        value = item.select_one(".description__job-criteria-text")
        if label and value:
            name = label.get_text(" ", strip=True).lower()
            if name in {"seniority level", "employment type"}:
                details.append(f"{name.title()}: {value.get_text(' ', strip=True)}")
    if source == "OnlineJobs.ph":
        for label in soup.select("h2, h3, h4"):
            name = label.get_text(" ", strip=True).lower()
            if name in {
                "type of work",
                "job overview",
                "job description",
                "skills required",
            }:
                sibling = label.find_next_sibling()
                if not sibling:
                    continue
                if name == "type of work":
                    details.append(
                        "Employment type: " + sibling.get_text(" ", strip=True)
                    )
                elif name == "skills required":
                    details.append("Skills: " + sibling.get_text(" ", strip=True))
                elif not description:
                    for part in label.find_next_siblings(limit=50):
                        if part.name in {"h1", "h2", "h3", "h4", "section", "form"}:
                            break
                        if part.name in {"div", "p", "ul", "ol", "span"}:
                            details.append(part.get_text(" ", strip=True))
    if location:
        place = location.get("content") or location.get_text(" ", strip=True)
        if isinstance(place, str) and place.strip():
            details.append("Location: " + " ".join(place.split())[:300])
    elif header:
        details.append("Location: " + header[0][:300])
    if not description and (dates or any(details)):
        description = soup.select_one(
            'meta[property="og:description"], meta[name="description"]'
        )
    if description:
        content = description.get("content") or description.get_text(" ", strip=True)
        if isinstance(content, str) and content.strip():
            details.append(" ".join(content.split()))
    return _listing(url, title.get_text(" ", strip=True), dates, details, limit)


def _card_links(card: Tag, origin: str) -> dict[tuple[JobSource, str], tuple[str, str]]:
    links: dict[tuple[JobSource, str], tuple[str, str]] = {}
    for anchor in card.select("a[href]"):
        url = _job_link(anchor.get("href"), origin)
        if not url or not (source := get_job_source_from_url(url)):
            continue
        key = source, get_source_job_id(url, source)
        title = anchor.get_text(" ", strip=True)
        _, previous = links.setdefault(key, (url, ""))
        if len(title) > len(previous) and not _action_title(title):
            links[key] = url, title
    return links


def listing_page(
    html: str,
    page_url: str,
    captured_at: str | None,
    counts: Counter[str] | None = None,
) -> str:
    target = listing_identity(page_url)
    if not target:
        return ""
    text = ""
    for listing in alert_listings(
        html, counts, page_url=page_url, captured_at=captured_at, target=target
    ):
        if listing_identity(listing.url) == target:
            text = merge_listing_text(text, listing.content, limit=30_000).strip()
    return text.replace("\x00", "").encode("utf-8", errors="replace").decode("utf-8")


def alert_listings(
    html: str,
    counts: Counter[str] | None = None,
    *,
    captured_at: str | None = None,
    page_url: str | None = None,
    target: JobKey | None = None,
) -> Iterator[Listing]:
    if counts is None:
        counts = Counter()
    capture = _capture(captured_at)
    if captured_at and not capture:
        counts["invalidSnapshotCount"] += 1
    soup = BeautifulSoup(html, "html.parser")
    if (
        page_url
        and get_job_source_from_url(page_url) in {"LinkedIn", "JobStreet"}
        and any(
            heading and ACCESS_TITLE.match(heading.get_text(" ", strip=True))
            for heading in (soup.title, soup.h1)
        )
    ):
        counts["blockedCount"] += 1
        return
    canonical_urls = [
        urljoin(page_url or "", str(tag.get("href") or tag.get("content") or ""))
        for tag in soup.select(
            'link[rel="canonical"][href], meta[property="og:url"][content]'
        )
    ]
    reference_url = canonical_urls[0] if canonical_urls else page_url
    page_identity = _job_identity(page_url or reference_url)
    if any(_job_identity(url) != page_identity for url in canonical_urls):
        counts["canonicalMismatchCount"] += 1
        return
    if heading := soup.select_one("h1.job__title[data-jobid]"):
        job_id = str(heading["data-jobid"])
        if page_identity and page_identity != ("OnlineJobs.ph", job_id):
            counts["canonicalMismatchCount"] += 1
            return
        if (
            not reference_url
            and re.fullmatch(r"[0-9]{1,20}", job_id)
            and soup.title
            and soup.title.get_text(strip=True).endswith(f" {job_id} - OnlineJobs.ph")
        ):
            reference_url = JOB_URL_PREFIXES["OnlineJobs.ph"] + job_id
    origin = ""
    if reference_url:
        try:
            parsed = urlparse(reference_url)
            if parsed.scheme == "https" and parsed.netloc.lower() == parsed.hostname:
                origin = "https://" + parsed.netloc
        except ValueError:
            pass
    for listing in _structured(soup, origin, reference_url, capture, counts, target):
        counts["structuredCount"] += 1
        yield listing
    embedded: dict[JobKey, list[str]] = {}
    for identity, record in _embedded_jobs(soup, origin, counts):
        if target and identity != target:
            continue
        dates = _structured_dates(record, capture, counts, "embedded")
        if dates:
            embedded.setdefault(identity, []).extend(dates)
        if target and page_url:
            title = record.get("jobTitle") or record.get("title")
            if listing := _listing(
                page_url,
                title,
                dates,
                _job_details(record, 30_000),
                30_000,
                known_job=True,
            ):
                yield listing
    if target:
        if listing := _page(
            soup, embedded, origin, reference_url, capture, counts, 30_000
        ):
            yield listing
        return
    # Keep each link, title and publication date within its own card.
    candidates = soup.css.iselect(f":is({CARD_SELECTOR}):has({JOB_LINK})")
    cards = (
        card
        for card in candidates
        if not card.select_one(f":scope :is({CARD_SELECTOR}) {JOB_LINK}")
    )
    for card in islice(cards, 100):
        links = _card_links(card, origin)
        if len(links) != 1:
            if links:
                counts["ambiguousCardCount"] += 1
            continue
        url, title = next(iter(links.values()))
        identity = _job_identity(url)
        if not identity or (
            identity[0] == "JobStreet"
            and card.has_attr("data-job-id")
            and card["data-job-id"] != identity[1]
        ):
            counts["invalidLinkCount"] += 1
            continue
        employment = None
        if identity[0] == "OnlineJobs.ph" and (node := card.select_one("h4")):
            if badge := node.select_one(".badge"):
                employment = badge.get_text(" ", strip=True)
                badge.decompose()
            title = node.get_text(" ", strip=True)
        elif node := card.select_one("[itemprop=title], h2, h3"):
            heading = node.get_text(" ", strip=True)
            if heading and not _action_title(heading):
                title = heading
        if not title:
            counts["missingTitleCount"] += 1
            continue
        dates = _date_lines(card, capture, counts, identity[0])
        dates.extend(embedded.get(identity, []))
        dates = list(dict.fromkeys(dates))
        header = _linkedin_header(card) if identity[0] == "LinkedIn" else None
        if header:
            _append_date(dates, "Posted", header[1], capture, counts, "board")
        if not dates:
            counts["missingDateCount"] += 1
        details = _metadata(card)
        if employment:
            details.append(f"Employment type: {employment}")
        location = card.select_one(
            "[itemprop=jobLocation], .location, .job-search-card__location, [data-automation=jobLocation]"
        )
        description = card.select_one(
            "[itemprop=description], .description, .desc, [data-automation=jobShortDescription]"
        )
        if not description:
            description = card.select_one("p")
        if location:
            details.append("Location: " + location.get_text(" ", strip=True))
        elif header:
            details.append("Location: " + header[0][:300])
        if description:
            details.append(description.get_text(" ", strip=True))
        if listing := _listing(url, title, dates, details):
            counts["cardCount"] += 1
            yield listing
    if listing := _page(soup, embedded, origin, reference_url, capture, counts):
        counts["pageCount"] += 1
        yield listing
