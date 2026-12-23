# Quinchool AI

FastAPI owns model calls, résumé tailoring, chat and job extraction. Only the
API calls it. All durable state belongs to the API.

## Local setup

From `apps/ai` with Python 3.12 or later, create the virtual environment.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python -m playwright install --with-deps chromium
```

On Windows activate with `.venv\Scripts\Activate.ps1`. Run `pnpm dev:ai`
from the repository root. The [production image](Dockerfile) installs the same
browser. No separate crawler or model key is needed to grade pasted jobs with rules.

Set local values in `apps/ai/.env`. Production reads the `quinchool-ai` Modal secret.

| Setting                                                       | Purpose                                                                                                    |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`               | Workers AI inference and model catalog. Required for LLM job extraction.                                   |
| `EXTRACTION_MODEL`                                            | Optional Workers AI JSON model override.                                                                   |
| `GROQ_API_KEY`                                                | Primary provider for GPT-OSS 120B (default), GPT-OSS 20B and Qwen. Workers AI can also serve these models. |
| `OPENROUTER_API_KEY`                                          | Free Gemma and GLM routes. The key's daily free request counter is shared across these models.             |
| `AUTHORIZED_JOB_SOURCES`                                      | Comma-separated board names with permission to fetch. Empty by default.                                    |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_HOST` | Optional model observations.                                                                               |
| `OTEL_EXPORTER_OTLP_ENDPOINT`                                 | Optional local collector, normally `http://127.0.0.1:4318`.                                                |

See [architecture](docs/architecture.md), [job scans](../../docs/features/jobs-scraper.md)
and [provider order](../../docs/features/text-generation.md).
