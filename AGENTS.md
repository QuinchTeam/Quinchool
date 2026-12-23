# About

Quinchool is my personal all-in-one toolkit app, we build anything here that helps me on my life and work, I'm building solo here. This monorepo has three apps:

- `apps/web`: Next.js, I keep this frontend only. No API route handlers or Server actions, it only calls `apps/api` and also never calls `apps/ai` directly.
- `apps/api`: NestJS, Its the central backend service app, the orchestrator. Owns auth, sockets, jobs, and the database. Delegates any AI/ML/RAG/Scraping works to `apps/ai` — it never performs that work here.
- `apps/ai`: FastAPI, This is my specialized service app, it owns all AI, Machine Learning, RAG, and Scraping logic. Only `apps/api` calls it.

My flow is linear: `web -> api -> ai` or just `web -> api`.

Each app has its own `AGENTS.md` which contains all info you need when working inside those apps. Check it on `apps/web/AGENTS.md`, `apps/api/AGENTS.md`, or `apps/ai/AGENTS.md`.

## AI Assistant Guide for coding and development

- We keep things Simple, use `ponytail` so we dont overengineer the code or overcomplicate our ideas.
- Use `i-have-adhd` and `caveman` when replying to me, I want dead-simple answer, and straight to the point. Do not give long lecture everytime you reply.
- We use pnpm. We work from the repo root; add app dependencies with `pnpm --filter @quinchool/<app> add <package>`.
- Do not run formatting, lint, Tailwind conventions, secret scans, type checks, tests, or builds after every code change. Pre-commit handles staged formatting, lint, Tailwind conventions, and secret scans. Run type checks, tests, and builds only when committing and pushing, or when explicitly requested.

## Infrastructure, Outside, and Deployment

- Manage infrastructure through `infra/terraform/`. Follow [deployment and rollback](docs/architecture/deployment.md). The previous Cloud Run resources remain under Terraform until cutover is verified.
- GitHub Actions deploys the Web and API Workers and the private Modal AI server. Worker routes and bindings live in Wrangler. There is no staging or preview environment. We push straight to main by default, creating PRs only for learning or when requested.
- Use GitHub Actions secrets for delivery, Worker secrets for the API, and Modal secrets for AI. Local `.env` files are for development only. Provider CLI sign-ins remain on the paired computer.
- Production uses Neon Postgres and the private `quinchool-uploads` R2 bucket. Serve uploads through the API only. The API owns scan state, queue processing, runner pairing and leases. AI owns every extraction strategy and validation.
- Run apps with `pnpm dev`. Docker Compose starts PostgreSQL with pgvector, Garage and the local OpenTelemetry Collector via `pnpm infra`. Chromium runs inside AI.
- See [observability](docs/architecture/observability.md) for the shared OpenTelemetry contract, Grafana exports and Sentry errors.
