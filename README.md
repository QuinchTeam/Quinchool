# Quinchool

Quinchool is Quinch's personal all-in-one toolkit, bringing together the
essential tools Quinch needs every day.

## Apps

| Path       | Stack   | Port |
| ---------- | ------- | ---- |
| `apps/web` | Next.js | 3000 |
| `apps/api` | NestJS  | 3001 |
| `apps/ai`  | FastAPI | 8000 |

`apps/web` renders the UI. `apps/api` owns auth and the database. `apps/ai`
handles stateless LLM, RAG, and scraping work. The request path is
`web -> api -> ai`.

## Run

Use Node 22.23.4+, pnpm 10 and Python 3.12+. Follow [AI setup](apps/ai/README.md)
to install the Python packages. Set `DATABASE_URL` in both the
root and `apps/api/.env` to the same local Postgres database. Compose uses
port 5433, user and password `quinchool` and database `quinchool`. Set a
private `BETTER_AUTH_SECRET` in `apps/api/.env`.

```sh
pnpm install
pnpm infra
pnpm db:generate
pnpm exec prisma migrate deploy
pnpm dev
```

`pnpm infra` starts Postgres with pgvector, the local OpenTelemetry Collector
and Garage. It creates the bucket and local key. For local uploads set
`S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` in `apps/api/.env` using the
values in [garage-init.mjs](scripts/dev/garage-init.mjs). The default Web and
API origins are `http://localhost:3000` and `http://localhost:3001`. Nest
contacts FastAPI at `http://127.0.0.1:8000`.

Run one app with `pnpm dev:web`, `pnpm dev:api` or `pnpm dev:ai`.
See [job scans and device pairing](docs/features/jobs-scraper.md) and
[text providers](docs/features/text-generation.md).

## Backend checks

Run `pnpm lint:backend` for API and AI lint and architecture checks without starting services.
Use `pnpm lint:api` or `pnpm lint:ai` to narrow the scope.
See the [API](apps/api/AGENTS.md) and [AI](apps/ai/AGENTS.md) guides for rule locations.

## Deployment

Cloudflare Workers serve Web and API. Private R2 stores uploads, Neon hosts
Postgres, and Modal runs FastAPI. Only AI needs an
application Dockerfile. GitHub Actions releases changes to `main` after CI
passes. See [deployment and rollback](docs/architecture/deployment.md)
for Terraform state, secrets and GitHub Actions, and
[observability](docs/architecture/observability.md) for Grafana logs, traces and metrics plus Sentry errors across all three apps.

### Web (`apps/web`)

| Area          | Tool                                                                      |
| ------------- | ------------------------------------------------------------------------- |
| Runtime       | **Node 22**                                                               |
| Framework     | **Next.js 16** + **React 19**, React Compiler                             |
| UI            | **shadcn/ui** + **Base UI**, **Tailwind CSS v4**, Phosphor (duotone only) |
| Data fetching | **TanStack Query**                                                        |
| Forms         | **React Hook Form** + **Zod**                                             |
| Auth          | **Better Auth** client                                                    |
| Extras        | React Flow (`@xyflow/react`), dnd-kit, React PDF                          |
| Errors        | **Sentry**                                                                |
| Tooling       | **Vite+**: Oxlint, Oxfmt, Vitest, type-check (`vite.config.ts`)           |

### API (`apps/api`)

| Area       | Tool                                                   |
| ---------- | ------------------------------------------------------ |
| Runtime    | **Node 22**                                            |
| Framework  | **NestJS 12** on Express 5                             |
| Database   | **Neon** (Postgres) + **Prisma 7** (`packages/prisma`) |
| Auth       | **Better Auth**                                        |
| Storage    | R2 binding in Workers, S3 SDK for Garage               |
| Validation | **Zod**                                                |
| Tests      | `node:test`                                            |

### AI (`apps/ai`)

| Area        | Tool                         |
| ----------- | ---------------------------- |
| Runtime     | **Python 3.12**              |
| Framework   | **FastAPI** + Uvicorn        |
| Config      | **pydantic-settings**        |
| LLM         | Workers AI, Groq, OpenRouter |
| LLM tracing | **OpenTelemetry**            |
| Scraping    | Search snippets, pasted text |
| Tests       | **pytest**                   |
