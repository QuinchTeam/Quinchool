# FastAPI architecture

`app/main.py` mounts feature routers and request telemetry. Each folder in
`app/modules/` keeps its HTTP routes in `router.py`, wire models in
`schemas.py`, and orchestration in `service.py`. Modules share infrastructure
through `app/core/` and domain functions through `app/lib/`.

- `chatbot` handles responses, summaries and titles. Nest owns conversation history and tool execution.
- `resume` tailors the supplied profile and job information.
- `text_generation` uses the ordered model catalog in `lib/llm/models.py`. Adapters in `lib/llm/providers.py` perform provider requests.
- `jobs_scraper` accepts permitted text or obtains documents through `lib/scraping/crawl4ai.py`. Its strategies produce quoted facts. Matching and Manila date rules live in `lib/jobs_scraper/rules.py`.

The hosted scan streams newline-delimited progress and a terminal result or
error. Agentic work uses two finite requests. The API stores prepared documents
and sends them back with the runner's evidence for grading. FastAPI has no
database connection, runner credentials or callbacks to other Quinchool apps.

[Deployment](../../../docs/architecture/deployment.md) covers image startup,
authentication and rollback.
