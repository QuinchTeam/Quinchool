# Quinchool

Quinchool is a solo developer’s personal toolkit. Read the guide for each app you touch.

- [Web](apps/web/AGENTS.md) is the Next.js frontend. It talks only to the API. Keep HTTP handlers and backend logic in the API.
- [API](apps/api/AGENTS.md) owns auth, sockets, jobs, persistence and access to private uploads. It coordinates scans, queues, runner pairing and leases.
- [AI](apps/ai/AGENTS.md) owns AI, ML, RAG, scraping, extraction and validation of extracted data. Only the API calls it.

## Working here

- Use `ponytail` for simple solutions and `i-have-adhd` and `caveman` for short, direct replies.
- Default to no comment. Keep one line only when the code cannot express a constraint, risk or reason. Fix shortcuts instead of defending them in comments.
- Run pnpm from the root. Start local services with `pnpm infra` and apps with `pnpm dev`. Add dependencies with `pnpm --filter @quinchool/<app> add <package>`.
- Let pre-commit handle staged formatting, lint, Tailwind conventions and secret scans. Run type checks, tests and builds only when committing and pushing or when explicitly requested.

## Production

A push to `main` deploys after CI passes. There is no staging or preview environment. When asked to push, use `main` by default. Create PRs only for learning or on request.

Follow [deployment and rollback](docs/architecture/deployment.md) for Terraform, Wrangler and production secrets. Preserve the Cloud Run rollback resources. Keep local `.env` files for development and provider CLI sign-ins on the paired computer. Follow the [observability contract](docs/architecture/observability.md) for telemetry.
