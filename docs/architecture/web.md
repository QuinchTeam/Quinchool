# Web architecture

Quinchool’s [Web app](../../apps/web/) uses the Next.js App Router. It renders pages and handles interactions. The NestJS API validates sessions, owns persistent data and coordinates background work. When a feature needs AI or scraping, the API calls the private AI service. Web has no route handlers or Server Actions.

The source tree separates three kinds of decisions.

| Directory                                      | Responsibility                                                                  | Example                                                                            |
| ---------------------------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [`src/app`](../../apps/web/src/app/)           | Which sections appear at a URL and which layouts surround them                  | The transaction history page sits inside the dashboard layout.                     |
| [`src/features`](../../apps/web/src/features/) | How a workflow behaves, what data it needs and what changes after a user action | Finance Tracker knows which balances a transaction affects.                        |
| [`src/shared`](../../apps/web/src/shared/)     | UI and infrastructure that work across features                                 | A date picker accepts a value and a callback. It knows nothing about transactions. |

## Opening transaction history

When a user opens `/finance-tracker/transactions`, the [Next.js proxy](../../apps/web/src/proxy.ts) checks for a session cookie. If it’s missing, the proxy redirects to login. Cookie presence is enough to choose a page. The API still validates the session when Web requests data.

The [root layout](../../apps/web/src/app/layout.tsx) sets up the theme, TanStack Query client, tooltips and notifications. The [dashboard layout](<../../apps/web/src/app/(dashboard)/layout.tsx>) adds navigation and a scrollable content area. The [page](<../../apps/web/src/app/(dashboard)/finance-tracker/transactions/page.tsx>) composes two exports from Finance Tracker.

1. [`FinanceSession`](../../apps/web/src/features/finance-tracker/components/finance-session.server.tsx) runs on the server. It hashes the session cookie and passes the result to a client provider. Finance queries use that value to separate cached data by login without exposing the cookie to client components.
2. [`TransactionHistory`](../../apps/web/src/features/finance-tracker/components/transaction-history.tsx) runs as a Client Component. It reads the selected filters and page, requests matching transactions and renders the list, pagination and loading or error states.

The [Zustand store](../../apps/web/src/features/finance-tracker/store/finance-tracker-store.ts) remembers the user’s selections across navigation. Changing a filter resets the page to one. TanStack Query owns the returned rows. Its [query key](../../apps/web/src/features/finance-tracker/hooks/queries.ts) includes the session scope, filters, page and page size, so each selection identifies its own result.

## Saving a transaction

The [transaction form](../../apps/web/src/features/finance-tracker/components/transactions/transaction-form.tsx) keeps edits in React Hook Form and validates them with Zod. On submit, [`useSaveTransaction`](../../apps/web/src/features/finance-tracker/hooks/use-transactions.ts) chooses `POST` for a new transaction or `PUT` for an existing one.

The [finance client](../../apps/web/src/features/finance-tracker/api/finance.ts) builds the request using [shared HTTP helpers](../../apps/web/src/shared/clients/http.ts) for the API URL, credentials and response envelope. [`apiFetch`](../../apps/web/src/shared/observability/operation.ts) adds trace context to API requests so a browser action can be followed through the backend.

One edit can change transaction history, wallet balances and summaries. After a successful save, the hook invalidates the session’s finance query prefix. Active queries refetch and inactive results become stale. If the save fails, the form keeps the entered values and displays the error.

## Why dashboard tiles load differently

Most feature data loads in the browser. The [home dashboard](<../../apps/web/src/app/(dashboard)/page.tsx>) also renders independent server-side summaries. Its [tile loader](../../apps/web/src/features/dashboard/api/load.server.ts) forwards the incoming cookies to the API and uses React’s `cache` to deduplicate reads within a request. A failed read returns `null`, so other tiles can still render.

This distinction matters when debugging stale data. Invalidating a TanStack Query key refreshes browser data. The dashboard’s server-rendered snapshot changes on a new server render.

## How features collaborate

Routes and other features import a feature’s public operations, components and types through `@/features/<name>`. Inside the feature, modules import one another directly. Shared code accepts data and callbacks and never imports a feature or route.

For example, [Jobs Scraper](../../apps/web/src/features/jobs-scraper/hooks/use-generate-resume.ts) passes a job ID to [Resume Builder](../../apps/web/src/features/resume-builder/hooks/use-job-resume.ts). Jobs Scraper tracks which row is busy and reports the outcome. Resume Builder retrieves the career profile, requests tailoring through the API and downloads the PDF. Changes to PDF rendering stay inside Resume Builder.

The same boundary applies to UI. The [design system](../../apps/web/src/app/design-system/page.tsx) shows the available [shared controls](../../apps/web/src/shared/components/ui/). Features compose them into domain-specific forms and dialogs. The [theme](../../apps/web/src/app/globals.css) supplies their visual tokens.

## Where the boundaries are enforced

[Oxlint rules](../../apps/web/scripts/lint/rules/) check route placement, feature imports, shared controls and module constraints. The [Tailwind checker](../../apps/web/scripts/lint/check-tailwind-arbitrary.mjs) catches arbitrary values and properties. It also runs the [CSS checks](../../apps/web/scripts/lint/check-css.mjs) for theme consistency, stylesheet order and browser overrides. [Fallow](../../apps/web/.fallowrc.json) flags dependency cycles and unused files. [Rule tests](../../apps/web/scripts/tests/lint/) exercise those lint boundaries, while [application tests](../../apps/web/tests/src/) mirror the source tree.

Local development uses Next.js. Production uses [Vinext and Vite](../../apps/web/vite.worker.config.mts) to build the [Cloudflare Worker](../../apps/web/worker.mjs). See [deployment and rollback](deployment.md) and [observability](observability.md) for runtime details.
