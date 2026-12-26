# API

Run `pnpm lint:api` from the repo root. The [Oxlint rules](scripts/lint/rules)
and [architecture check](scripts/lint/check-architecture.mjs) cover module
ownership, imports, registration, HTTP contracts, security, leases and telemetry.

- Nest owns auth, persistence and orchestration. Delegate inference, RAG, scraping and extraction to AI.
- Keep each feature in `src/modules/<feature>/`. Use `<name>.<scope>.ts` even in optional subfolders. Mirror source paths under `test/` with `.test.ts` files only.
- Name routes after resources. Follow the [request](../../docs/conventions/backend/api-requests.md), [response](../../docs/conventions/backend/api-responses.md) and [status](../../docs/conventions/backend/http-status-codes.md) conventions.
- Sessions are required by default. Review any exception in [the HTTP rule](scripts/lint/rules/http.mjs). Keep privileged actions scoped to the authenticated owner.
- Persist scan ID and criteria before returning 202. Cloudflare Queues and local Nest use the same consumer. Only paired runners claim prepared work. Guard scan writes by scan and lease.
- Use `shared/clients/storage/storage-client.ts` for private R2 or local Garage. Serve files through API routes as in `modules/profile`.
