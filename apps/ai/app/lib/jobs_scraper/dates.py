"""Resolve job dates without borrowing evidence from another listing or scan."""

from __future__ import annotations

import re
from collections import Counter
from collections.abc import Iterator
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from app.lib.jobs_scraper.rules import (
    get_today_in_manila,
    infer_posted_at,
    job_window_start,
)

# Unlabeled dates can be application deadlines or page updates.
_LABEL = re.compile(
    r"""(?:^|[•·|][ \t]*|\b(?:(?:full|part)[ -]time|freelance|contract|any)[ \t]+(?=posted on ))[ \t#*>"']*(?:(?:job|listing)[ _-]?)?(?:"""
    r"""(?P<posted>date[ _-]?(?:posted|published|listed)|posting[ _-]?(?:date|age|time)|listing[ _-]?date|publication[ _-]?date|"""
    r"""(?:posted|published|listed)(?:[ _-]?(?:on|at|date|time))?|na-post noong|petsa ng pag-post)|"""
    r"""(?P<created>date[ _-]?created|created(?:[ _-]?(?:at|on|date|time))?|creation[ _-]?(?:date|age))|"""
    r"""(?P<updated>date[ _-]?(?:updated|modified)|(?:last[ _-]?)?(?:updated|modified)(?:[ _-]?(?:at|on|date|time))?|update[ _-]?(?:age|date))"""
    r""")["'*]*(?:[ \t]*[:=–-][ \t]*|[ \t]+|\n[ \t]*)(?:\n[ \t]*)?["'*]*(?P<value>[^\n]+)""",
    re.IGNORECASE | re.MULTILINE,
)
_ISO = re.compile(r"^(\d{4}[-/]\d{2}[-/]\d{2})(?=$|[T\s.,;|])", re.IGNORECASE)
_NAMED = re.compile(
    r"^(?:[A-Za-z]{3,9}\.? \d{1,2}(?:st|nd|rd|th)?,? \d{4}|\d{1,2} [A-Za-z]{3,9}\.?,? \d{4})\b",
    re.IGNORECASE,
)
_TIME = re.compile(
    r"^(?:T|,? (?:at )?)(\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?)"
    r"(?: *(AM|PM))?(?: *(Z|PHT|(?:UTC|GMT)?[+-]\d\d:?\d\d|UTC|GMT))?(?=$|[\s,;|])",
    re.IGNORECASE,
)
_UNITS = {
    "m": timedelta(minutes=1),
    "h": timedelta(hours=1),
    "o": timedelta(hours=1),
    "w": timedelta(weeks=1),
    "l": timedelta(weeks=1),
}
_NUMBERS = {
    word: i
    for i, word in enumerate(
        [
            "zero",
            "one",
            "two",
            "three",
            "four",
            "five",
            "six",
            "seven",
            "eight",
            "nine",
            "ten",
            "eleven",
            "twelve",
            "thirteen",
            "fourteen",
            "fifteen",
            "sixteen",
            "seventeen",
            "eighteen",
            "nineteen",
            "twenty",
        ]
    )
}
_NUMBERS.update(
    {"a": 1, "an": 1, "twenty one": 21, "twenty two": 22, "twenty three": 23}
)
_AGE = re.compile(
    r"^(?:(?:posted|listed|created|updated|published) )?(?:about |less than )?"
    r"(?:(\d{1,4}|"
    + "|".join(_NUMBERS)
    + r")\s*(m|mins?|minutes?|minuto|h|hrs?|hours?|oras|d\+?|days?|araw|w|weeks?|linggo)"
    r"(?:\s*(?:ago|(?:ang )?nakalipas)|(?<=[mhdw])(?=\s*(?:$|\|)))|"
    r"today|yesterday|kahapon|just (?:now|posted)|moments? ago|ngayon)\b",
    re.IGNORECASE,
)
_SNAPSHOT = re.compile(r"\s*\|\s*Snapshot:\s*(\S+)\s*$", re.IGNORECASE)
_DATE_LIKE = re.compile(
    r"\b(?:20\d{2}[-/]\d\d[-/]\d\d|\d{1,2}/\d{1,2}/20\d\d|"
    r"(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? 20\d\d)\b",
    re.IGNORECASE,
)
_AGE_LIKE = re.compile(
    r"\b\d+\s*(?:m|mins?|minutes?|h|hrs?|hours?|d|days?|oras|minuto)\s*(?:ago|nakalipas)\b",
    re.IGNORECASE,
)


def posting_lines(text: str) -> set[str]:
    return {line for match in _LABEL.finditer(text) for line in match[0].splitlines()}


def job_date_labels(text: str) -> Iterator[tuple[str, str]]:
    parts = re.sub(r"[•·|](?![ \t]*Snapshot:)", "\n", text, flags=re.IGNORECASE)
    for match in _LABEL.finditer(parts):
        kind = (
            "Posted"
            if match["posted"]
            else "Created"
            if match["created"]
            else "Updated"
        )
        yield kind, match["value"].strip()


def relative_age(value: str) -> str:
    match = _AGE.match(value.strip())
    return match[0] if match else ""


def _date_value(label: str) -> tuple[str, str | None, str] | None:
    value = " ".join(label.strip(" #*\"'").split())
    try:
        if epoch := re.fullmatch(r"(\d{10}|\d{13})", value):
            instant = datetime.fromtimestamp(
                int(epoch[0]) / (1000 if len(value) == 13 else 1), UTC
            )
            return get_today_in_manila(instant), instant.isoformat(), "epoch"
        if match := _ISO.match(value):
            day = datetime.fromisoformat(match[1].replace("/", "-"))
            shape = "iso"
        elif match := _NAMED.match(value):
            clean = re.sub(r"(?<=\d)(st|nd|rd|th)\b", "", match[0], flags=re.IGNORECASE)
            clean = clean.replace(",", "").replace(".", "")
            for fmt in ("%b %d %Y", "%B %d %Y", "%d %b %Y", "%d %B %Y"):
                try:
                    day = datetime.strptime(clean, fmt)
                    break
                except ValueError:
                    continue
            else:
                return None
            shape = "named"
        elif match := re.match(r"^(\d{1,2})/(\d{1,2})/(\d{4})\b", value):
            a, b, year = map(int, match.groups())
            if a != b and a <= 12 and b <= 12:
                return None
            day = datetime(year, min(a, b), max(a, b))
            shape = "numeric"
        else:
            return None
        suffix = value[match.end() :]
        if clock := _TIME.match(suffix):
            time, am_pm, zone = clock.groups()
            hour, rest = time.split(":", 1)
            h = int(hour)
            if am_pm:
                if not 1 <= h <= 12:
                    return None
                h = h % 12 + (12 if am_pm.upper() == "PM" else 0)
            tail = suffix[clock.end() :]
            if not zone and re.match(
                r"^\s+(?!(?:USD|PHP|AUD)\b)(?:[A-Z]{2,5}\b|[+-]\d)", tail
            ):
                return None
            zone = re.sub(r"^(?:GMT|UTC)(?=[+-])", "", (zone or "PHT").upper())
            offset = {"PHT": "+08:00", "GMT": "+00:00", "UTC": "+00:00"}.get(zone, zone)
            if offset != "Z" and int(offset[-2:]) >= 60:
                return None
            stamp = datetime.fromisoformat(f"{day.date()}T{h:02d}:{rest}{offset}")
            return get_today_in_manila(stamp), stamp.isoformat(), "timestamp"
        if re.match(r"^(?:T|,? (?:at )?\d+:)", suffix, re.IGNORECASE):
            return None
        return day.date().isoformat(), None, shape
    except (OSError, OverflowError, ValueError):
        return None


def absolute_date(label: str) -> tuple[str | None, str | None]:
    parsed = _date_value(label)
    return (parsed[0], parsed[1]) if parsed else (None, None)


def _age_size(age: re.Match[str]) -> tuple[int, timedelta]:
    if not age[1]:
        return 0, timedelta(minutes=1)
    amount = int(age[1]) if age[1].isdigit() else _NUMBERS[age[1].lower()]
    return amount, _UNITS.get(age[2][0].lower(), timedelta(days=1))


def _age_range(age: re.Match[str], snapshot: datetime) -> tuple[datetime, datetime]:
    # Rounded ages can straddle two Manila dates near midnight.
    amount, unit = _age_size(age)
    if "less than" in age[0].lower():
        return snapshot - amount * unit, snapshot
    latest = snapshot - amount * unit
    return latest - unit, latest


def is_utc_day_rollover(day: str, age_text: str, snapshot: datetime) -> bool:
    age = _AGE.fullmatch(age_text)
    if not age or not age[1] or not snapshot.tzinfo:
        return False
    try:
        first, last = _age_range(age, snapshot)
        return first.astimezone(UTC).date().isoformat() == day == last.astimezone(
            UTC
        ).date().isoformat() and day != get_today_in_manila(
            first
        ) == get_today_in_manila(last)
    except (ValueError, OverflowError):
        return False


def _relative_day(
    label: str, age: re.Match[str], now: datetime, *, live: bool
) -> tuple[str | None, str]:
    try:
        if captured := _SNAPSHOT.search(label):
            snapshot = datetime.fromisoformat(captured[1])
            if not snapshot.tzinfo or snapshot > now:
                return None, "invalid-snapshot"
        else:
            snapshot = now
        anchored = live or bool(captured)
        if age[0].lower().endswith(("today", "ngayon")):
            return (
                (get_today_in_manila(snapshot), "relative")
                if anchored
                else (None, "no-snapshot")
            )
        if age[0].lower().endswith(("yesterday", "kahapon")):
            if not anchored:
                return None, "no-snapshot"
            return get_today_in_manila(snapshot - timedelta(days=1)), "relative"
        earliest, latest = _age_range(age, snapshot)
        day = get_today_in_manila(latest)
        # Without a snapshot, the scan time only bounds the latest possible posting.
        if day < job_window_start(now):
            return None, "outside-window"
        if not anchored:
            return None, "no-snapshot"
        if day != get_today_in_manila(earliest):
            return None, "crosses-midnight"
        return day, "relative"
    except (ValueError, OverflowError):
        return None, "invalid-snapshot"


@dataclass(frozen=True)
class ListingDates:
    posted: str | None
    posted_at: str | None
    posted_text: str
    created: str | None
    updated: str | None
    kind: str
    shape: str
    outcome: str
    counts: Counter[str]


def listing_dates(text: str, now: datetime, *, direct: bool = False) -> ListingDates:
    today = get_today_in_manila(now)
    values: dict[str, tuple[str, str | None, str, str]] = {}
    conflicts: set[str] = set()
    counts: Counter[str] = Counter()
    missing = "missing"
    labels = list(
        dict.fromkeys((kind.lower(), label) for kind, label in job_date_labels(text))
    )
    if direct and not labels:
        for line in text.splitlines():
            if _AGE.fullmatch(line.strip()):
                labels.append(("posted", line.strip()))
                break
    future: set[str] = set()
    stale: set[str] = set()
    for kind, label in labels:
        parsed = _date_value(label)
        if parsed:
            day, stamp, shape = parsed
        elif age := _AGE.match(label):
            day, status = _relative_day(label, age, now, live=direct)
            counts["relativeAgeCount"] += 1
            if age[1]:
                amount, unit = _age_size(age)
                minutes = int((amount * unit).total_seconds() // 60)
                counts["oldestAgeMinutes"] = max(counts["oldestAgeMinutes"], minutes)
            if status == "invalid-snapshot":
                counts["invalidSnapshotCount"] += 1
            elif direct or _SNAPSHOT.search(label):
                counts["anchoredAgeCount"] += 1
            else:
                counts["unanchoredAgeCount"] += 1
            if not day:
                if status == "outside-window":
                    stale.add(kind)
                missing = status
                continue
            stamp = (
                infer_posted_at(label, now)
                if direct
                and not _SNAPSHOT.search(label)
                and "less than" not in label.lower()
                else None
            )
            shape = "relative"
        else:
            counts["invalidDateCount"] += 1
            if missing == "missing":
                missing = "invalid"
            continue
        counts[kind + "DateCount"] += 1
        existing = values.get(kind)
        if existing and existing[0] != day:
            conflicts.add(kind)
        if day > today or stamp and datetime.fromisoformat(stamp) > now:
            future.add(kind)
        if not existing or (
            not existing[1]
            and (stamp or (existing[3] == "relative" and shape != "relative"))
        ):
            values[kind] = (day, stamp, label, shape)
    if not labels:
        counts["unlabeledDateCount"] = len(_DATE_LIKE.findall(text))
        counts["unlabeledAgeCount"] = len(_AGE_LIKE.findall(text))
        if counts["unlabeledAgeCount"]:
            missing = "no-snapshot"
        elif counts["unlabeledDateCount"]:
            missing = "unlabeled"
    priority = ("posted", "updated", "created")
    kind = next((key for key in priority if key in values or key in stale), "none")
    outcome = missing
    shape = "relative" if counts["relativeAgeCount"] else "none"
    if kind in stale and kind not in values:
        outcome = "outside-window"
    elif kind in values:
        day, _, _, shape = values[kind]
        if kind in stale and job_window_start(now) <= day <= today:
            conflicts.add(kind)
        if kind in conflicts:
            outcome = "conflict"
        elif kind in future:
            outcome = "future"
        elif day < job_window_start(now):
            outcome = "outside-window"
            counts["daysOutsideWindow"] = (
                datetime.fromisoformat(today) - datetime.fromisoformat(day)
            ).days
        else:
            outcome = "confirmed"
    elif labels:
        kind = next(
            key for key in priority if any(category == key for category, _ in labels)
        )
    if conflicts:
        counts["conflictingDateCount"] = len(conflicts)
    if future:
        counts["futureDateCount"] = len(future)
    for field in future | conflicts:
        values.pop(field, None)
    posted = values.get("posted")
    return ListingDates(
        posted[0] if posted else None,
        posted[1] if posted else None,
        posted[2] if posted else next((v for k, v in labels if k == "posted"), ""),
        values["created"][0] if "created" in values else None,
        values["updated"][0] if "updated" in values else None,
        kind,
        shape,
        outcome,
        counts,
    )
