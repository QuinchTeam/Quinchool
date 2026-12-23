"""Offline ingestion of HTML job alerts and listing exports. Never load remote assets."""

from __future__ import annotations

import json
import re
from collections.abc import Iterator

from bs4 import BeautifulSoup

from app.lib.jobs_scraper.rules import get_job_source_from_url, philippine_location
from app.modules.jobs_scraper.schemas import Listing


def _listing(link: object, title: object, posted: object, text: str) -> Listing | None:
    if not isinstance(link, str) or not link.startswith("https://") or len(link) > 2048:
        return None
    if (
        not isinstance(title, str)
        or not title.strip()
        or not isinstance(posted, str)
        or not posted.strip()
    ):
        return None
    return Listing(
        url=link,
        content=f"Title: {title.strip()[:300]}\nPosted: {posted.strip()[:80]}\n{text[:3500]}",
    )


def _job_location(job: dict[str, object]) -> str:
    for key in ("jobLocation", "applicantLocationRequirements"):
        places = job.get(key, [])
        for place in places if isinstance(places, list) else [places]:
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
            city = str(address.get("addressLocality") or place.get("name") or "")
            if philippine_location(str(country or ""), city, ""):
                return f"Country: Philippines\nLocation: {city or 'Philippines'}"
    return ""


def _structured(soup: BeautifulSoup) -> Iterator[Listing]:
    canonical = soup.select_one('link[rel="canonical"]')
    for script in soup.select('script[type="application/ld+json"]')[:50]:
        try:
            data = json.loads(script.get_text())
        except (ValueError, RecursionError):
            continue
        items = data.get("@graph", [data]) if isinstance(data, dict) else data
        if not isinstance(items, list):
            continue
        jobs = [
            j for j in items if isinstance(j, dict) and j.get("@type") == "JobPosting"
        ]
        for job in jobs:
            url = job.get("url")
            if not url and canonical and len(jobs) == 1:
                url = canonical.get("href")
            company = job.get("hiringOrganization")
            details = [_job_location(job)]
            if isinstance(company, dict) and company.get("name"):
                details.append(f"Company: {company['name']}")
            if isinstance(job.get("employmentType"), str):
                details.append(f"Employment type: {job['employmentType']}")
            if job.get("jobLocationType") == "TELECOMMUTE":
                details.append("Work mode: Remote")
            details.append(
                BeautifulSoup(
                    str(job.get("description") or "")[:8000], "html.parser"
                ).get_text(" ", strip=True)
            )
            if listing := _listing(
                url, job.get("title"), job.get("datePosted"), "\n".join(details)
            ):
                yield listing


def _page(soup: BeautifulSoup) -> Listing | None:
    # A saved job detail page can have no card wrapper or JSON-LD. Only use
    # its own publication marker, never dates from related listing cards.
    canonical = soup.select_one(
        'link[rel="canonical"][href], meta[property="og:url"][content]'
    )
    title = soup.select_one("h1") or soup.title
    if not canonical or not title:
        return None
    url = str(canonical.get("href") or canonical.get("content") or "")
    try:
        source = get_job_source_from_url(url)
    except ValueError:
        return None
    if not source:
        return None
    selector = {
        "LinkedIn": "time.posted-time-ago__text[datetime], .top-card-layout time[datetime]",
        "JobStreet": '[data-automation="job-detail-date"] time[datetime], time[data-automation="job-detail-date"]',
        "OnlineJobs.ph": '[itemprop="datePosted"], .date-posted',
    }[source]
    dates = soup.select(
        selector + ', meta[property="article:published_time"], [itemprop="datePosted"]'
    )
    if not dates and source == "OnlineJobs.ph":
        label = soup.find(
            string=lambda value: bool(value and value.strip().lower() == "date posted")
        )
        if label and label.parent and (sibling := label.parent.find_next_sibling()):
            dates = [sibling]
    if len(dates) != 1 or dates[0].find_parent(["li", "aside"]):
        return None
    marker = dates[0]
    posted = (
        marker.get("datetime")
        or marker.get("content")
        or marker.get_text(" ", strip=True)
    )
    description = soup.select_one(
        '[itemprop="description"], .show-more-less-html__markup, [data-automation="jobAdDetails"]'
    )
    location = soup.select_one(
        '[itemprop="jobLocation"], .topcard__flavor--bullet, [data-automation="job-detail-location"]'
    )
    details = []
    if location:
        details.append("Location: " + location.get_text(" ", strip=True))
    if description:
        details.append(description.get_text(" ", strip=True))
    return _listing(
        url,
        title.get_text(" ", strip=True),
        posted,
        "\n".join(details),
    )


def alert_listings(html: str) -> Iterator[Listing]:
    soup = BeautifulSoup(html, "html.parser")
    yield from _structured(soup)
    if listing := _page(soup):
        yield listing
    # Keep each link, title and publication date within its own card.
    from crawl4ai.extraction_strategy import JsonCssExtractionStrategy

    strategy = JsonCssExtractionStrategy(
        {
            "name": "Job alert",
            "baseSelector": "article, li, tr, .job-card, [itemtype$='/JobPosting']",
            "fields": [
                {
                    "name": "url",
                    "selector": "a[href]",
                    "type": "attribute",
                    "attribute": "href",
                },
                {
                    "name": "title",
                    "selector": "[itemprop=title], h2, h3, a[href]",
                    "type": "text",
                },
                {
                    "name": "timestamp",
                    "selector": "time[itemprop=datePosted], time.published, time[pubdate], time.posted-time-ago__text, time[data-automation=jobListingDate]",
                    "type": "attribute",
                    "attribute": "datetime",
                },
                {
                    "name": "posted",
                    "selector": "meta[itemprop=datePosted]",
                    "type": "attribute",
                    "attribute": "content",
                },
                {
                    "name": "label",
                    "selector": "[itemprop=datePosted], .date-posted",
                    "type": "text",
                },
                {
                    "name": "location",
                    "selector": "[itemprop=jobLocation], .location, .job-search-card__location, [data-automation=jobLocation]",
                    "type": "text",
                },
                {
                    "name": "description",
                    "selector": "[itemprop=description], .description, p",
                    "type": "text",
                },
            ],
        }
    )
    for card in soup.select("article, li, tr, .job-card, [itemtype$='/JobPosting']")[
        :100
    ]:
        links = {a.get("href") for a in card.select("a[href]")}
        if len(links) != 1 or card.select_one("article, li, tr, .job-card"):
            continue
        rows = strategy.extract("", str(card))
        if not rows:
            continue
        row = rows[0]
        posted = row.get("timestamp") or row.get("posted") or row.get("label")
        if not posted and (
            label := re.search(
                r"\bPosted on\s+(\d{4}-\d\d-\d\d(?: \d\d:\d\d:\d\d)?)\b",
                card.get_text(" ", strip=True),
                re.IGNORECASE,
            )
        ):
            posted = label[1]
        details = row.get("description") or ""
        if row.get("location"):
            details = "Location: " + row["location"] + "\n" + details
        if listing := _listing(row.get("url"), row.get("title"), posted, details):
            yield listing
