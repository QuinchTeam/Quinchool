from __future__ import annotations

import re

from app.lib.jobs_scraper.dates import posting_lines
from app.lib.jobs_scraper.rules import find_matching_criterion, is_developer_job
from app.modules.jobs_scraper.schemas import JobDocument, ListingFacts

METADATA_LINE = re.compile(
    r"^(?:title|job title|company|company name|employer|country(?:/region)?|"
    r"location|job location|level|seniority(?: level)?|work mode|work arrangement|"
    r"workplace type|employment type|type of work|job type|updated|date updated|"
    r"last updated|posted|posted on|posted at|date posted|listed on|listed at|"
    r"published|date published|posting age|creation age|update age|dateposted|listingdate|linkedin card date|"
    r"created|date created|datecreated|createdat|datemodified|updatedat|modified|last modified):",
    re.IGNORECASE,
)


def merge_listing_text(previous: str, incoming: str, *, limit: int = 8500) -> str:
    lines = dict.fromkeys((previous + "\n" + incoming).splitlines())
    text = "\n".join(lines)
    if len(text) <= limit:
        return text
    # Keep conflicting dates visible to the grader even after several long excerpts.
    dates = posting_lines(text)

    def priority(line: str) -> int:
        if line in dates:
            return 0
        if METADATA_LINE.match(line.strip()) or line.casefold().startswith("skills:"):
            return 1
        return 2

    return "\n".join(sorted(lines, key=priority))[:limit]


def listing_field(text: str, name: str) -> str:
    match = re.search(
        rf"^[ \t#*]*(?:{name})[ \t]*(?::[ \t]*|\n[ \t]*)([^\n]+)",
        text,
        re.IGNORECASE | re.MULTILINE,
    )
    value = match[1].strip() if match else ""
    return "" if METADATA_LINE.match(value) else value


def parse_listing(document: JobDocument) -> ListingFacts:
    text = document.content
    lines = [
        line
        for raw in text.splitlines()
        if (line := raw.strip(" #*\t"))
        and not METADATA_LINE.match(line)
        and not line.lower().startswith(("skills:", "https://", "http://"))
    ]
    title = listing_field(text, "title|job title") or next(
        (line for line in lines if is_developer_job(line)),
        lines[0] if lines else "Unknown",
    )
    title = re.sub(
        r"\s+(?:\d+ - OnlineJobs\.ph|\| LinkedIn(?: Jobs)?)$",
        "",
        title,
        flags=re.IGNORECASE,
    )
    company = listing_field(text, "company|company name|employer")
    location = listing_field(text, "location|job location")
    if document.source == "LinkedIn" and (
        match := re.fullmatch(r"(.+?) hiring (.+?) in (.+)", title, re.IGNORECASE)
    ):
        company = company or match[1]
        title = match[2]
        location = location or match[3]
    relative = re.search(
        r"\b\d{1,4}\s*(?:m|mins?|minutes?|h|hrs?|hours?)\s+ago\b", text, re.IGNORECASE
    )
    return ListingFacts(
        title=title[:300],
        company=company,
        location=location,
        country=listing_field(text, "country|country/region"),
        level=listing_field(text, "level|seniority(?: level)?")
        or find_matching_criterion(
            title,
            [
                "Principal",
                "Staff",
                "Lead",
                "Senior",
                "Sr",
                "Mid",
                "Junior",
                "Jr",
                "Entry",
                "Intern",
                "Associate",
                "Manager",
                "Director",
                "Head",
                "CTO",
            ],
        )
        or "",
        work_mode=listing_field(text, "work mode|work arrangement|workplace type")
        or find_matching_criterion(
            text, ["Hybrid", "Onsite", "On-site", "Remote", "Work from home", "WFH"]
        )
        or "",
        posted_text=listing_field(text, "posted|date posted")
        or (relative[0] if relative else ""),
    )
