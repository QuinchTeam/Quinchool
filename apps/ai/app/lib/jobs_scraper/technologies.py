"""Extract technologies from the listing independently of fit."""

from __future__ import annotations

import re

from app.lib.jobs_scraper.rules import text_matches_criterion

_ALIASES = {
    "React": r"react(?:[. -]?js)?",
    "Next.js": r"next[. -]?js",
    "Node.js": r"node[. -]?js",
    "NestJS": r"nest[. -]?js",
    "Vue.js": r"vue(?:[. -]?js)?",
    "Express": r"express(?:[. -]?js)?",
    "JavaScript": r"java\s*script|(?<!\.)(?<!next )(?<!node )(?<!vue )(?<!react )(?<!nest )js",
    "TypeScript": r"type\s*script|ts",
    "PostgreSQL": r"postgres(?:ql)?",
    ".NET": r"\.net|dotnet",
    "Go": r"golang|(?-i:Go)",
    "LLM": r"llms?|large language models?",
    "AI": r"ai|artificial intelligence",
    "OOP": r"oop|object[- ]oriented programming",
    "AWS": r"aws|amazon web services",
    "GCP": r"gcp|google cloud",
}
_NAMES = (
    "Python",
    "Django",
    "FastAPI",
    "Flask",
    "Angular",
    "Svelte",
    "Nuxt",
    "React Native",
    "Flutter",
    "Tailwind CSS",
    "HTML",
    "CSS",
    "Redux",
    "Vite",
    "Java",
    "Spring Boot",
    "C#",
    "C++",
    "Rust",
    "Ruby",
    "Rails",
    "PHP",
    "Laravel",
    "Swift",
    "Kotlin",
    "Dart",
    "Scala",
    "Elixir",
    "Android",
    "iOS",
    "Unity",
    "SQL",
    "MySQL",
    "SQLite",
    "NoSQL",
    "MongoDB",
    "DynamoDB",
    "Cassandra",
    "Firestore",
    "Cosmos DB",
    "Neo4j",
    "Redis",
    "Kafka",
    "Supabase",
    "Firebase",
    "Docker",
    "Kubernetes",
    "Azure",
    "Terraform",
    "Linux",
    "Git",
    "CI/CD",
    "GraphQL",
    "REST",
    "gRPC",
    "Jest",
    "Playwright",
    "Cypress",
    "Selenium",
    "Machine Learning",
    "PyTorch",
    "TensorFlow",
    "LangChain",
    "OpenAI",
    "RAG",
)
_PATTERNS = {
    name: re.compile(r"(?<!\w)(?:" + pattern + r")(?!\w)", re.IGNORECASE)
    for name, pattern in _ALIASES.items()
}


def extract_skills(text: str) -> list[str]:
    skills = [name for name, pattern in _PATTERNS.items() if pattern.search(text)]
    skills.extend(name for name in _NAMES if text_matches_criterion(text, name))
    # Custom tags extend the extractor vocabulary. They never control eligibility.
    for line in re.findall(r"(?im)^skills:[ \t]*([^\n]{1,300})", text)[:5]:
        for value in re.split(r"[,;|]", line)[:30]:
            tag = value.strip()
            if 0 < len(tag) <= 80 and not any(
                pattern.fullmatch(tag) for pattern in _PATTERNS.values()
            ):
                skills.append(tag)
    return list({name.casefold(): name for name in skills}.values())
