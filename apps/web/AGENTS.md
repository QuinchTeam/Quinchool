# Web

[Web architecture](../../docs/architecture/web.md) traces a page load and a save across these boundaries.

## Who owns the change?

- Compose sections in the route, as in the [Jobs Scraper page](<src/app/(dashboard)/jobs-scraper/page.tsx>). A single screen wrapped in Suspense still hides the composition. Keep interactions, forms and feature providers inside the feature.
- Expose the operation the caller needs through the feature’s `index.ts`. [Jobs Scraper](src/features/jobs-scraper/hooks/use-resume-generation.workflow.ts) owns progress and notifications. It passes a job ID to [Resume Builder](src/features/resume-builder/hooks/use-resume-download.workflow.ts), which owns profile lookup, tailoring and PDF download.
- A second caller does not make a business rule shared. Keep it with its owner. Move UI or infrastructure into `src/shared` when it works without feature knowledge.

Follow the [hook naming and file rules](../../docs/architecture/web.md#hook-files). Add a one-line explanation above each deterministic check and cover it with a passing and failing fixture.

## What changes after a save?

- Fetch new application data client-side. The [dashboard loader](src/features/dashboard/api/load.server.ts) forwards cookies and deduplicates requests within one render. Keep that exception local.
- Reuse the feature’s API client and TanStack Query keys in feature hooks. Update or invalidate every affected view. For example, [saving a transaction](src/features/finance-tracker/hooks/use-transactions.mutation.ts) changes the list, summary and balances. Preserve the [session scope](src/features/finance-tracker/hooks/finance.query.ts) when refreshing them.
- For editable fields, follow the [settings form](src/features/jobs-scraper/components/settings/scraper-settings-form.tsx). Use React Hook Form, `zodResolver`, shared controls and a semantic form. A delete button or toggle can call a mutation directly.

## Does this need an Effect?

Use [React’s guide](https://react.dev/learn/you-might-not-need-an-effect) to identify the external system that needs synchronization. Handle user actions in event handlers or mutation callbacks. For browser state with a snapshot and a subscription, follow [useIsMobile](src/shared/hooks/use-is-mobile.ts).

## Does the design already exist?

Check [the design system](src/app/design-system/page.tsx) and [shared controls](src/shared/components/ui/) first. Preserve appearance and interaction states. Use existing variants, parent spacing and [theme tokens](src/app/globals.css). If a control or appearance is missing, describe the gap and get approval before extending the library. Never imitate a control locally or suppress the rule.

Use `AppIcon` for duotone icons. Reserve regular weight for checks, plus, close, chevrons, ellipses, dots and arrows.

## Where should a regression be caught?

Mirror source paths under `tests/src/`. For deterministic logic, use `*.pure.ts` and pass time or randomness in. Mark server dependencies with `*.server.ts` or `*.server.tsx`. For recurring structural mistakes, extend the [Web rules](scripts/lint/index.mjs) and their fixtures. Keep this guide for decisions those checks cannot make.
