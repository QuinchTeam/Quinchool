"""Extract technologies from the listing independently of fit."""

import json
import re
from pathlib import Path

_root = Path(__file__).resolve().parents[3]
_path = _root / "job-technologies.json"
if not _path.exists():
    _path = _root.parents[1] / "packages/job-technologies/catalog.json"
_catalog: dict[str, list[str]] = json.loads(_path.read_text(encoding="utf-8"))
_KEYWORDS = {
    term.casefold(): name
    for name, aliases in _catalog.items()
    for term in [name, *aliases]
}

# A longer name like React Native or SQL Server is one technology.
_PATTERN = re.compile(
    r"(?<![\w.])(?:"
    + "|".join(map(re.escape, sorted(_KEYWORDS, key=len, reverse=True)))
    + r")(?!\w)"
)
_STACK = re.compile(
    r"(?im)^[ \t]*(?:skills?|technical skills|tech(?:nology)? stack|technologies|"
    r"tools(?: and technologies)?|frameworks|programming languages)[ \t]*:"
    r"[ \t]*([^\n]{1,1000})"
)
_ORDINARY_WORDS = {
    "Chef",
    "Express",
    "Fiber",
    "Go",
    "Less",
    "React",
    "REST",
    "Spark",
    "Spring",
    "Workday",
    "Swift",
    "Rust",
    "Unity",
    "Remix",
    "Bun",
    "Yarn",
}
_NON_TECH = re.compile(
    r"\b(?:R\s*&\s*D|C[- ](?:level|suite)|go[- ](?:to|the extra|above|beyond|live)|"
    r"react to|spark innovation|express (?:your|our|interest)|rest of|less than)\b",
    re.IGNORECASE,
)
_TECH_CONTEXT = re.compile(
    r"(?:[,;|/:(]|\b(?:using|with|built in|experience in|knowledge of))\s*$",
    re.IGNORECASE,
)


def extract_skills(text: str) -> list[str]:
    text = re.sub(r"https?://\S+|(?<![\w.+-])[\w.+-]+@[\w.-]+", " ", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = _NON_TECH.sub(" ", text)
    text = re.sub(
        r"\b(Python|Java|PHP|Angular|Vue|React|Laravel|HTML|CSS|C\+\+)(?=\d+\b)",
        r"\1 ",
        text,
        flags=re.IGNORECASE,
    )
    skills: dict[str, str] = {}
    for match in _PATTERN.finditer(text.lower()):
        name = _KEYWORDS[match[0]]
        raw = text[match.start() : match.end()]
        if name in {"C", "R"} and len(raw) == 1 and raw.islower():
            continue
        if (
            name in _ORDINARY_WORDS
            and raw == name.lower()
            and not _TECH_CONTEXT.search(
                text[max(0, match.start() - 24) : match.start()]
            )
            and not text[match.end() : match.end() + 16]
            .lower()
            .startswith((",", ";", "|", "/", " developer", " engineer", " programming"))
        ):
            continue
        skills.setdefault(name.casefold(), name)

    for line in _STACK.findall(text)[:10]:
        for value in re.split(r"[,;|•]", line)[:60]:
            tag = value.strip(" \t-*").rstrip(".")
            key = tag.casefold()
            if name := _KEYWORDS.get(key):
                skills.setdefault(name.casefold(), name)
            elif (
                1 < len(tag) <= 80
                and re.fullmatch(r"[\w.+#/-]+(?: [\w.+#/-]+){0,3}", tag)
                and not _PATTERN.search(key)
                and re.search(r"[a-z][A-Z]|^[A-Z]{2,6}$|[a-zA-Z][0-9.+#]", tag)
            ):
                skills.setdefault(key, tag)
    return list(skills.values())
