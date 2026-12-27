import ast
from pathlib import Path

import pytest

from scripts.lint.check_architecture import (
    checks,
    composition,
    endpoints,
    feature_spans,
    layout,
)


def problems(source, path="app/modules/example/service.py"):
    return [message for _, message in checks(Path(path), ast.parse(source))]


@pytest.mark.parametrize(
    ("path", "source", "expected"),
    [
        ("app/core/env.py", "from app.modules.jobs.service import run", "Core"),
        ("app/lib/mail.py", "from app.modules.jobs.service import run", "Libraries"),
        ("app/modules/a/service.py", "from ..b.private import run", "another feature"),
        ("app/modules/a/service.py", "import sqlalchemy as db", "persistence"),
        ("app/modules/a/service.py", "from fastapi import Request", "HTTP handling"),
        ("app/modules/a/commands.py", "import httpx as net", "provider requests"),
        ("app/lib/scraping/alerts.py", "import httpx", "provider requests"),
        (
            "app/lib/scraping/pages.py",
            "import httpx\nhttpx.AsyncClient(timeout=6, follow_redirects=True)",
            "redirects",
        ),
        ("app/lib/scraping/pages.py", "import requests", "provider requests"),
        (
            "app/modules/a/schemas.py",
            "from app.core.config import get_settings",
            "schemas",
        ),
        ("app/modules/a/router.py", "from app.lib.llm.providers import run", "router"),
        ("app/lib/llm/providers.py", "httpx.AsyncClient(timeout=None)", "timeout"),
        (
            "app/lib/llm/providers.py",
            "httpx.AsyncClient(timeout=1, follow_redirects=True)",
            "redirects",
        ),
        ("app/main.py", "app.add_middleware(CORSMiddleware)", "browser"),
        (
            "app/modules/a/router.py",
            "@router.get('/run')\nasync def get(): pass",
            "async POST",
        ),
        (
            "app/modules/a/router.py",
            "@router.post('/run')\nasync def run(raw: dict) -> dict: pass",
            "typed request",
        ),
    ],
)
def test_forbidden_dependencies_and_routes(path, source, expected):
    assert any(expected in issue for issue in problems(source, path))


@pytest.mark.parametrize(
    "source",
    [
        "async def run(): pass",
        "import logging",
        "from app.core.logging import log_event as emit\nemit('info','jobs',payload)",
        "with domain_span(f'jobs.{user}'): pass",
        "log_jobs_scraper('info','jobs.run',scan_id,{'credentials': data})",
        "annotate(prompt=text)",
        "span.record_exception(error)",
    ],
)
def test_rejects_untraced_operations_and_unsafe_signals(source):
    assert problems(source)


def test_listing_reader_may_use_bounded_http():
    assert not problems(
        "import httpx\nhttpx.AsyncClient(timeout=6, follow_redirects=False)",
        "app/lib/scraping/pages.py",
    )


def test_schema_routes_and_traced_services_are_valid():
    router = """
from app.modules.jobs.schemas import Scan, Event
router = APIRouter(prefix="/jobs")
@router.post("/run")
async def run(payload: Scan) -> AsyncIterator[Event]: pass
"""
    assert not problems(router, "app/modules/jobs/router.py")
    assert list(endpoints(ast.parse(router))) == ["/jobs/run"]
    assert not problems("""
from app.core.telemetry import domain_operation as operation
@operation("jobs-scraper.scan")
async def run():
    annotate(documentCount=2)
""")


def test_contract_spans_come_from_traced_operations():
    source = """
from app.core.telemetry import domain_operation as operation
@operation("jobs-scraper.scan")
async def run():
    with domain_span("jobs-scraper.grade"):
        log_event("info", "jobs", "jobs-scraper.persist")
"""
    assert feature_spans(Path("app/modules/jobs/service.py"), ast.parse(source)) == {
        "jobs-scraper.scan",
        "jobs-scraper.grade",
    }


def test_composition_requires_the_ordered_middleware_and_every_router_once():
    source = """
from app.modules.jobs.router import router as jobs
app = FastAPI(max_body_size=1024)
app.add_middleware(ApiRequests)
app.add_middleware(RequestTelemetry)
app.include_router(jobs)
@app.exception_handler(RequestValidationError)
async def invalid(request, error): pass
"""
    assert not list(composition(ast.parse(source), {"jobs"}))
    for invalid in (
        source.replace("1024", "None"),
        source.replace("ApiRequests", "RequestTelemetry"),
        source.replace("app.include_router(jobs)", ""),
        source + "app.include_router(jobs)",
        source.replace("RequestValidationError", "Exception"),
    ):
        assert list(composition(ast.parse(invalid), {"jobs"}))


def test_mirrored_tests_require_matching_source_and_packages(tmp_path):
    file = tmp_path / "tests/app/modules/jobs/test_jobs_service.py"
    file.parent.mkdir(parents=True)
    file.touch()
    assert list(layout(tmp_path))
    for directory in file.relative_to(tmp_path).parents:
        if directory.parts:
            (tmp_path / directory / "__init__.py").touch()
    source = tmp_path / "app/modules/jobs/service.py"
    source.parent.mkdir(parents=True)
    source.touch()
    assert not list(layout(tmp_path))
