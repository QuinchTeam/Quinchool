"""Offline ingestion of HTML job alerts and listing exports. Never load remote assets."""

from __future__ import annotations

import json
from collections.abc import Iterator

from bs4 import BeautifulSoup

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
            details = []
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


def alert_listings(html: str) -> Iterator[Listing]:
    soup = BeautifulSoup(html, "html.parser")
    yield from _structured(soup)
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
                    "selector": "time[itemprop=datePosted], time.published, time[pubdate]",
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
        if listing := _listing(
            row.get("url"), row.get("title"), posted, row.get("description") or ""
        ):
            yield listing
