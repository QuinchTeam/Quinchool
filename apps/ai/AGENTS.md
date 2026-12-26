# AI

Run `pnpm lint:ai` from the repo root. [Ruff](../../ruff.toml) and the
[architecture check](scripts/lint/check_architecture.py) cover ownership,
HTTP contracts, provider access, telemetry and test layout.

- Only the API calls FastAPI. AI owns inference, RAG, scraping and extraction. Keep persistence and calls to Web or API out of this app.
- Keep each [feature](docs/architecture.md) in `app/modules/<feature>/` with `router.py`, `service.py` and `schemas.py`. Register new POST paths in the [shared contract](../../packages/observability/contract.json).
- Mirror `app/` under `tests/app/`, including `lib/` and `core/`. Add `__init__.py` in each test package. Name feature tests `test_<feature>_<scope>.py` and other tests `test_<source>.py`. Split tests by the source they exercise.
