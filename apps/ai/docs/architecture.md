# FastAPI architecture

`app/main.py` mounts feature routers and request telemetry. Each folder in
`app/modules/` keeps its HTTP routes in `router.py`, wire models in
`schemas.py`, and orchestration in `service.py`. Modules share infrastructure
through `app/core/` and domain functions through `app/lib/`.

- `chatbot` handles responses, summaries and titles. Nest owns conversation history and tool execution.
- `resume` tailors the supplied profile and job information.
- `text_generation` uses the ordered model catalog in `lib/llm/models.py`. Adapters in `lib/llm/providers.py` perform provider requests.
- `jobs_scraper` normalizes board URLs in `lib/scraping/discovery.py`. Only `lib/scraping/pages.py` makes bounded HTTP requests for public job cards and detail pages. It reads LinkedIn public job URLs directly and checks crawl rules for JobStreet and OnlineJobs.ph. `lib/scraping/alerts.py` parses live HTML and saved exports without executing scripts. Discovery merges evidence by board and numeric job ID before grading. Matching and Philippine date checks live in `lib/jobs_scraper/`.

The API authenticates to Modal with the proxy token. Local Uvicorn listens on
loopback. The AI middleware rejects browser POSTs and non-JSON bodies. FastAPI
caps input at 12 MiB, including grading requests with prepared documents.

The hosted scan streams newline-delimited progress and a terminal result or
error. Agentic work uses two finite requests. The API stores prepared documents
and sends them back with the runner's evidence for grading. FastAPI has no
database connection, runner credentials or callbacks to other Quinchool apps.

[Deployment](../../../docs/architecture/deployment.md) covers image startup,
authentication and rollback.
