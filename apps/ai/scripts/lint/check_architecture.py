"""Check the source tree without importing the app, providers or SDKs."""

import ast
import json
import re
from collections.abc import Iterator
from importlib.util import resolve_name
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONTRACT = json.loads(
    (ROOT.parents[1] / "packages/observability/contract.json").read_text(
        encoding="utf-8"
    )
)
FIELDS = {
    "scanId",
    "providerId",
    "providerModelId",
    "errorName",
    "durationMs",
    *CONTRACT["domainOptions"],
    *CONTRACT["domainCounts"],
}
DATABASE = {
    "prisma",
    "sqlalchemy",
    "psycopg",
    "psycopg2",
    "asyncpg",
    "sqlite3",
    "redis",
    "pymongo",
    "duckdb",
    "django",
}
HTTP = {
    "httpx",
    "requests",
    "aiohttp",
    "urllib.request",
    "http.client",
    "urllib3",
    "openai",
    "anthropic",
}
PAGE_READER = Path("app/lib/scraping/pages.py")
ROUTES = {
    "get",
    "post",
    "patch",
    "put",
    "delete",
    "options",
    "head",
    "api_route",
    "websocket",
}
EVENTS = {
    "log_event": 2,
    "log_jobs_scraper": 1,
    "domain_operation": 0,
    "domain_span": 0,
}


def imports(tree: ast.Module, path: Path):
    package = ".".join(path.parent.parts)
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                yield node, alias.name, alias.asname or alias.name.split(".")[0]
        if isinstance(node, ast.ImportFrom):
            module = "." * node.level + (node.module or "")
            if node.level:
                try:
                    module = resolve_name(module, package)
                except ImportError:
                    module = "apps"
            for alias in node.names:
                yield node, f"{module}.{alias.name}", alias.asname or alias.name


def dependency(path: Path, target: str) -> str | None:
    layer = path.parts[1]
    part = target.split(".")
    package = part[0]
    feature = path.parts[2] if layer == "modules" else None
    if part[-1] in {"CORSMiddleware", "BaseHTTPMiddleware"}:
        return "AI has no browser clients. Keep pure ASGI middleware."
    if package in DATABASE or package in {"api", "web", "apps"}:
        return "Keep persistence, Web and API dependencies out of AI."
    if (
        any(target == client or target.startswith(client + ".") for client in HTTP)
        and (
            package != "httpx"
            or (path.parts[1:3] != ("lib", "llm") and path != PAGE_READER)
        )
        and target != "httpx.HTTPError"
    ):
        return "Send provider requests through app.lib.llm and board reads through app.lib.scraping.pages."
    if package in {"logging", "sentry_sdk", "opentelemetry"} and layer != "core":
        return "Use app.core.logging or app.core.telemetry for sanitized signals."
    if (
        package in {"fastapi", "starlette"}
        and layer != "core"
        and path.name not in {"main.py", "router.py", "error_response.py"}
    ):
        return "Keep HTTP handling in router.py and response adapters."
    if package == "app" and len(part) == 1:
        return "Import the owning app module directly."
    if package != "app" or len(part) < 2:
        return None
    if part[1] == "modules" and len(part) < 4:
        return "Import a feature's service or schemas explicitly."
    if layer == "core" and part[1] != "core":
        return "Core infrastructure cannot import features or domain libraries."
    if part[1] == "main":
        return "Only app/main.py composes the FastAPI application."
    if path.name == "schemas.py" and not (
        len(part) >= 4 and part[1] == "modules" and part[3] == "schemas"
    ):
        return "Keep Pydantic schemas independent of services, providers and runtime settings."
    if path.name == "router.py" and part[1] == "lib":
        return "Call a feature service from the router. Keep provider and scraper work in the service."
    if part[1] == "modules" and len(part) >= 4:
        role = part[3]
        if layer == "lib" and role != "schemas":
            return "Libraries may depend on feature schemas only."
        if role == "router" and path.name != "main.py":
            return "Import routers only from app/main.py."
        if (
            feature
            and feature != part[2]
            and role not in {"schemas", "service", "error_response"}
        ):
            return "Use another feature's service or schemas, not its implementation."
    return None


def literal(node: ast.AST | None):
    return node.value if isinstance(node, ast.Constant) else None


def keyword(call: ast.Call, name: str):
    return next((arg.value for arg in call.keywords if arg.arg == name), None)


def callee(call: ast.Call):
    return getattr(call.func, "id", None) or getattr(call.func, "attr", "")


def signal_fields(node: ast.Call, name: str):
    if name == "annotate":
        yield from (arg.arg for arg in node.keywords if arg.arg)
    if name in {"log_event", "log_jobs_scraper"}:
        fields = node.args[3] if len(node.args) > 3 else keyword(node, "fields")
        if isinstance(fields, ast.Dict):
            yield from (literal(key) for key in fields.keys if key is not None)
        elif fields is not None:
            yield None


def checks(path: Path, tree: ast.Module) -> Iterator[tuple[int, str]]:
    aliases = {}
    schemas = set()
    constants = {
        assignment.targets[0].id: literal(assignment.value)
        for assignment in tree.body
        if isinstance(assignment, ast.Assign)
        and isinstance(assignment.targets[0], ast.Name)
    }
    for node, target, local in imports(tree, path):
        aliases[local] = target.split(".")[-1]
        if ".schemas." in target:
            schemas.add(local)
        if problem := dependency(path, target):
            yield node.lineno, problem

    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        name = aliases.get(callee(node), callee(node))
        if name in EVENTS and path.parts[1] != "core":
            index = EVENTS[name]
            event = literal(node.args[index]) if len(node.args) > index else None
            if not isinstance(event, str) or not re.fullmatch(
                r"[a-z][a-z0-9._-]{1,79}", event
            ):
                yield (
                    node.lineno,
                    "Use a constant operation or event name. Never include caller data.",
                )
        if path.parts[1] != "core":
            if name in {
                "set_attribute",
                "set_attributes",
                "record_exception",
                "set_status",
                "start_as_current_span",
            } or any(field not in FIELDS for field in signal_fields(node, name)):
                yield (
                    node.lineno,
                    "Use annotate and allowlisted telemetry fields. Never export payloads or exception messages.",
                )
            if name == "add_event" and (
                len(node.args) != 1
                or node.keywords
                or literal(node.args[0]) != "provider.unconfigured"
            ):
                yield node.lineno, "Use the shared telemetry facade for span events."
        owner = getattr(getattr(node.func, "value", None), "id", None)
        if aliases.get(owner, owner) == "httpx" and name in {
            "request",
            "post",
            "get",
            "stream",
        }:
            yield (
                node.lineno,
                "Send provider requests through the bounded asynchronous client.",
            )
        if name in {"AsyncClient", "Client"} and (
            path.parts[1:3] == ("lib", "llm") or path == PAGE_READER
        ):
            timeout = keyword(node, "timeout")
            seconds = (
                constants.get(timeout.id)
                if isinstance(timeout, ast.Name)
                else literal(timeout)
            )
            redirect = keyword(node, "follow_redirects")
            if (
                name != "AsyncClient"
                or not isinstance(seconds, (int, float))
                or not 0 < seconds <= 240
                or (redirect is not None and literal(redirect) is not False)
            ):
                yield (
                    node.lineno,
                    "Use AsyncClient with a positive bounded timeout and redirects disabled.",
                )
        if name in {"add_api_route", "add_route", "mount", "websocket_route"}:
            yield (
                node.lineno,
                "Declare API operations with router decorators so the contract covers them.",
            )
        if name in {"FastAPI", "APIRouter"}:
            expected = "main.py" if name == "FastAPI" else "router.py"
            if path.name != expected:
                yield node.lineno, f"Create {name} only in {expected}."
        if name in {"CORSMiddleware", "BaseHTTPMiddleware"} or (
            name == "add_middleware"
            and node.args
            and getattr(node.args[0], "id", None)
            in {"CORSMiddleware", "BaseHTTPMiddleware"}
        ):
            yield (
                node.lineno,
                "AI has no browser clients. Use pure ASGI middleware to preserve trace context.",
            )

    for function in tree.body:
        if not isinstance(function, ast.FunctionDef | ast.AsyncFunctionDef):
            continue
        decorators = [d for d in function.decorator_list if isinstance(d, ast.Call)]
        if (
            path.name in {"service.py", "strategies.py"}
            and isinstance(function, ast.AsyncFunctionDef)
            and not function.name.startswith("_")
            and not any(
                aliases.get(callee(d), callee(d)) == "domain_operation"
                for d in decorators
            )
        ):
            yield (
                function.lineno,
                "Trace public async feature operations with @domain_operation.",
            )
        for route in decorators:
            if (
                not isinstance(route.func, ast.Attribute)
                or route.func.attr not in ROUTES
            ):
                continue
            if (
                path.name == "main.py"
                and route.func.attr == "get"
                and route.args
                and literal(route.args[0]) == "/health"
            ):
                continue
            if (
                path.name != "router.py"
                or route.func.attr != "post"
                or not isinstance(function, ast.AsyncFunctionDef)
            ):
                yield (
                    route.lineno,
                    "Expose inference only as async POST handlers in router.py.",
                )
            if not route.args or not isinstance(literal(route.args[0]), str):
                yield (
                    route.lineno,
                    "Declare a literal API path so it can be checked against the client.",
                )
            args = function.args
            params = args.args
            if (
                args.vararg
                or args.kwarg
                or args.kwonlyargs
                or args.posonlyargs
                or len(params) != 1
                or not is_schema(params[0].annotation, schemas)
            ):
                yield function.lineno, "Accept a single typed request from schemas.py."
            result = keyword(route, "response_model") or function.returns
            if not is_schema(result, schemas):
                yield (
                    function.lineno,
                    "Declare a response model or a typed stream of schema events.",
                )


def is_schema(annotation: ast.AST | None, schemas: set[str]) -> bool:
    if isinstance(annotation, ast.Subscript) and isinstance(annotation.value, ast.Name):
        if annotation.value.id == "Annotated" and isinstance(
            annotation.slice, ast.Tuple
        ):
            annotation = annotation.slice.elts[0]
        elif annotation.value.id == "AsyncIterator":
            annotation = annotation.slice
    return isinstance(annotation, ast.Name) and annotation.id in schemas


def endpoints(tree: ast.Module):
    prefix = ""
    for node in tree.body:
        if (
            isinstance(node, ast.Assign)
            and isinstance(node.value, ast.Call)
            and callee(node.value) == "APIRouter"
        ):
            prefix = literal(keyword(node.value, "prefix")) or ""
        if isinstance(node, ast.AsyncFunctionDef):
            for call in node.decorator_list:
                if isinstance(call, ast.Call) and callee(call) == "post" and call.args:
                    yield prefix + str(literal(call.args[0]))


def composition(tree: ast.Module, features: set[str]) -> Iterator[str]:
    calls = [
        node.value
        for node in tree.body
        if isinstance(node, ast.Assign | ast.Expr) and isinstance(node.value, ast.Call)
    ]
    if not any(
        isinstance(node, ast.AsyncFunctionDef | ast.FunctionDef)
        and any(
            isinstance(d, ast.Call)
            and callee(d) == "exception_handler"
            and d.args
            and getattr(d.args[0], "id", None) == "RequestValidationError"
            for d in node.decorator_list
        )
        for node in tree.body
    ):
        yield "Handle RequestValidationError without echoing invalid request values."
    app = next((c for c in calls if callee(c) == "FastAPI"), None)
    size = literal(keyword(app, "max_body_size")) if app else None
    if (
        not isinstance(size, int)
        or not 0 < size <= 12_582_912
        or literal(keyword(app, "strict_content_type")) is False
    ):
        yield "Bound the FastAPI body size to 12 MiB or less and keep strict content types."
    middleware = [
        c.args[0].id
        for c in calls
        if callee(c) == "add_middleware" and c.args and isinstance(c.args[0], ast.Name)
    ]
    if middleware[-2:] != ["ApiRequests", "RequestTelemetry"]:
        yield "Register ApiRequests inside RequestTelemetry so rejected calls are measured once."
    routers = {
        local: target.split(".")[2]
        for _, target, local in imports(tree, Path("app/main.py"))
        if target.endswith(".router.router")
    }
    mounted = [
        routers.get(c.args[0].id)
        for c in calls
        if callee(c) == "include_router" and c.args and isinstance(c.args[0], ast.Name)
    ]
    if any(
        callee(c) == "include_router" and (c.keywords or len(c.args) != 1)
        for c in calls
    ):
        yield "Keep each route prefix on APIRouter so it matches the API client."
    if set(mounted) != features or len(mounted) != len(features):
        yield "Mount every feature router once in app/main.py."


def layout(root: Path) -> Iterator[tuple[Path, str]]:
    for file in sorted((root / "tests").rglob("*.py")):
        path = file.relative_to(root)
        if file.name == "__init__.py":
            continue
        if path.parts[:2] != ("tests", "app") or not file.name.startswith("test_"):
            yield path, "Mirror app/ under tests/app/ and use test_<scope>.py."
            continue
        for directory in path.parents:
            if directory.parts and not (root / directory / "__init__.py").is_file():
                yield path, f"Add {directory}/__init__.py for test discovery."
        stem = file.stem.removeprefix("test_")
        if path.parts[2] == "modules":
            prefix = path.parts[3] + "_"
            if not stem.startswith(prefix):
                yield path, f"Use test_{prefix}<scope>.py."
                continue
            stem = stem.removeprefix(prefix)
        source = root.joinpath(*path.parts[1:-1], stem + ".py")
        if not source.is_file():
            yield path, f"Mirror a source file. No {source.relative_to(root)} exists."


def feature_spans(path: Path, tree: ast.Module) -> set[str]:
    names = {"domain_operation", "domain_span"}
    names.update(
        local
        for _, target, local in imports(tree, path)
        if target
        in {"app.core.telemetry.domain_operation", "app.core.telemetry.domain_span"}
    )
    return {
        name
        for call in ast.walk(tree)
        if isinstance(call, ast.Call)
        and callee(call) in names
        and call.args
        and isinstance(name := literal(call.args[0]), str)
    }


def audit(root: Path = ROOT) -> Iterator[str]:
    features = {
        p.name
        for p in (root / "app/modules").iterdir()
        if p.is_dir() and not p.name.startswith(".") and p.name != "__pycache__"
    }
    if not (root / "app/main.py").is_file():
        yield "app/main.py:1: Provide the FastAPI composition root."
    for feature in sorted(features):
        if not re.fullmatch(r"[a-z][a-z0-9_]*", feature):
            yield f"app/modules/{feature}:1: Use a snake_case feature name."
        for role in ("__init__", "router", "schemas", "service"):
            if not (root / "app/modules" / feature / (role + ".py")).is_file():
                yield f"app/modules/{feature}:1: Add {role}.py to the feature."
    routes = []
    spans: dict[str, set[str]] = {}
    for file in sorted((root / "app").rglob("*.py")):
        path = file.relative_to(root)
        if (
            path.parts[1]
            not in {
                "core",
                "modules",
                "lib",
                "main.py",
                "__init__.py",
            }
            or path.name.startswith("test_")
            or (
                path.parts[1] == "modules"
                and len(path.parts) == 3
                and path.name != "__init__.py"
            )
            or not re.fullmatch(r"(__init__|[a-z][a-z0-9_]*)\.py", path.name)
        ):
            yield f"{path}:1: Keep application code in core, modules or lib and tests under tests/app/."
        try:
            tree = ast.parse(file.read_text(encoding="utf-8"), filename=str(path))
        except SyntaxError as error:
            yield f"{path}:{error.lineno}: {error.msg}"
            continue
        for line, problem in checks(path, tree):
            yield f"{path}:{line}: {problem}"
        if path.parts[1] == "modules":
            spans.setdefault(path.parts[2], set()).update(feature_spans(path, tree))
            if path.name == "router.py":
                routes.extend((route, path.parts[2]) for route in endpoints(tree))
        if path == Path("app/main.py"):
            for problem in composition(tree, features):
                yield f"{path}:1: {problem}"
    operations = CONTRACT["aiOperations"]
    paths = [route for route, _ in routes]
    if sorted(paths) != sorted(operations):
        mismatch = set(paths) ^ set(operations) | {
            r for r in paths if paths.count(r) > 1
        }
        yield f"app/main.py:1: Align POST routes with packages/observability/contract.json. Missing, extra or duplicate paths: {sorted(mismatch)}."
    for route, feature in routes:
        if route not in operations:
            continue
        segment = route.lstrip("/").partition("/")[0]
        domain = CONTRACT["aliases"].get(segment, segment)
        operation = operations[route]
        if (
            domain not in CONTRACT["domains"]
            or not isinstance(operation, str)
            or not operation.startswith(domain + ".")
            or list(operations.values()).count(operation) != 1
            or operation not in spans[feature]
        ):
            yield f"app/modules/{feature}/router.py:1: Give {route} a unique {domain} operation in contract.json and a matching feature span."
    for path, problem in layout(root):
        yield f"{path}:1: {problem}"


if __name__ == "__main__":
    issues = list(audit())
    if issues:
        raise SystemExit("\n".join(f"apps/ai/{message}" for message in issues))
