"""Resolve posting evidence without borrowing a date from another listing or scan."""

from __future__ import annotations

import re
from datetime import datetime, timedelta

from app.lib.jobs_scraper.rules import (
    MANILA,
    get_today_in_manila,
    infer_posted_at,
    posted_today,
)

# Only accept dates next to posting labels. An unrelated date deeper in a
# search result might be the application deadline or the page update time.
_LABEL = re.compile(
    r"""^[ \t#*>"']*(?:date[ _-]?(?:posted|published)|posting date|listing[ _-]?date|"""
    r"""(?:posted|published|listed)(?:[ _-]?(?:on|at|date|time))?|na-post noong|petsa ng pag-post)"""
    r"""["'*]*(?:[ \t]*[:=–-][ \t]*|[ \t]+|\n[ \t]*)(?:\n[ \t]*)?["'*]*([^\n]+)""",
    re.IGNORECASE | re.MULTILINE,
)
_ISO = re.compile(
    r"^(\d{4}-\d{2}-\d{2})(?:[T ](\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?))?",
    re.IGNORECASE,
)
_NAMED = re.compile(
    r"^(?:[A-Za-z]{3,9} \d{1,2},? \d{4}|\d{1,2} [A-Za-z]{3,9},? \d{4})\b"
)
_AGE = re.compile(
    r"^Posting age:\s*(?:posted |listed )?(\d{1,3})\s*(m|mins?|minutes?|minuto|h|hrs?|hours?|oras)"
    r"\s+(?:ago|nakalipas)\s*\|\s*Snapshot:\s*(\S+)\s*$",
    re.IGNORECASE | re.MULTILINE,
)


def absolute_date(label: str) -> tuple[str | None, str | None]:
    label = " ".join(label.strip(" #*\"'").split())
    try:
        if iso := _ISO.match(label):
            if not iso[2]:
                return datetime.fromisoformat(iso[1]).date().isoformat(), None
            stamp = datetime.fromisoformat(iso[0].upper())
            if not stamp.tzinfo:
                stamp = stamp.replace(tzinfo=MANILA)
            return get_today_in_manila(stamp), stamp.isoformat()
        if named := _NAMED.match(label):
            for fmt in ("%b %d %Y", "%B %d %Y", "%d %b %Y", "%d %B %Y"):
                try:
                    day = datetime.strptime(named[0].replace(",", ""), fmt)
                    return day.date().isoformat(), None
                except ValueError:
                    continue
        if numeric := re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})\b", label):
            a, b, year = map(int, numeric.groups())
            if a > 12 or b > 12 or a == b:
                return datetime(year, min(a, b), max(a, b)).date().isoformat(), None
    except (OverflowError, ValueError):
        pass
    return None, None


def _snapshot_day(match: re.Match[str], now: datetime) -> str | None:
    # "2 hours ago" spans a whole hour. Do not claim a time or a date if
    # the possible interval overlaps midnight in Manila.
    try:
        snapshot = datetime.fromisoformat(match[3])
        if not snapshot.tzinfo or snapshot > now:
            return None
        unit = (
            timedelta(minutes=1)
            if match[2].lower().startswith("m")
            else timedelta(hours=1)
        )
        latest = snapshot - int(match[1]) * unit
        day = get_today_in_manila(latest)
        return day if day == get_today_in_manila(latest - unit) else None
    except (ValueError, OverflowError):
        return None


def posting_evidence(
    text: str, now: datetime, *, live_label: str = ""
) -> tuple[str | None, str | None, str]:
    best = (None, None, "")
    for match in _LABEL.finditer(text):
        label = match[1].strip()
        day, stamp = absolute_date(label)
        if not day:
            continue
        if not posted_today(day, stamp, now):
            return day, stamp, label
        if not best[0] or stamp:
            best = (day, stamp, label)
    if best[0]:
        return best

    for age in _AGE.finditer(text):
        day = _snapshot_day(age, now)
        if day:
            if day != get_today_in_manila(now):
                return day, None, age[0].strip()
            best = (day, None, age[0].strip())
    if best[0] or not live_label:
        return best

    # Only a directly supplied listing can anchor an age to the time of input.
    day, stamp = absolute_date(live_label)
    if not day and (relative := infer_posted_at(live_label, now)):
        day, stamp = get_today_in_manila(datetime.fromisoformat(relative)), relative
    return day, stamp, live_label
