# Conventions and Practice

- Each feature owns its code under `src/features/<feature>/`. Keep route composition and Next.js conventions under `src/app/`. Use `src/shared/` for reusable UI and infrastructure. Group files by responsibility. Never introduce a generic `lib/` directory.
- Use TanStack Query for API data fetching, mutations, and client-side server-state caching. Keep queries and mutations in feature hooks, reuse query keys, and invalidate or update affected queries after mutations. Keep new application data fetching client-side. The existing dashboard tile loader reads cookies and caches requests on the server. Do not add Server Actions or route handlers.
- Use React Hook Form with Zod validation through `zodResolver` and shared form components from `src/shared/components/ui/form.tsx` for user input forms. Use a semantic `<form>` with `handleSubmit`, and submit API changes through TanStack Query mutations. Simple actions such as delete buttons and toggles can call mutations directly without a form.
- Follow [CSS conventions](../../docs/conventions/frontend/css.md).
- Use Tailwind theme tokens. Do not add arbitrary values or properties. Arbitrary variants are allowed. Add missing tokens in `apps/web/src/app/globals.css`.
- Preserve their established appearance: colors, typography, sizes, spacing, borders, radii, shadows, and interaction states. Use existing component props and variants for customization. Keep layout spacing in parent containers. When a new appearance is needed, always ask me first.
- Use Phosphor icons with individual imports from `@phosphor-icons/react/dist/ssr/<IconName>` and the shared `AppIcon` component in `src/shared/components/ui/icon.tsx`. Icons must always use duotone; Use regular icons only for: Check, Plus, Cross, Chevrons, Ellipsis/Dot, and Arrows.

## Shared code

- Compose reusable UI in `components/`. Keep primitives in `components/ui/`. Primitives may use other primitives, generic hooks and utilities. Keep React behavior in `hooks/`.
- Put reusable HTTP and authentication infrastructure in `clients/`. Keep the base HTTP client independent of tracing. `observability/` handles telemetry and may use the base HTTP client.
- Keep `utils/` limited to focused framework-independent helpers. Leave single-use details with their owners. A workflow or business rule belongs in its feature.
- Never import routes or features from shared code, including types. Pass data and callbacks in. Keep navigation and theme controls in `components/layout/`, status and error displays in `components/feedback/`, composed form controls in `components/forms/` and visual effects in `components/graphics/` under `src/shared/`. Put app-wide React providers in `src/shared/providers/` and compose them in layouts. Keep business rules, domain models and workflows in their owning feature, even when multiple features use them.
- Import shared modules directly, for example `@/shared/clients/http`. Mirror these paths under `tests/src/shared/`. The `quinchool/features` rule enforces placement and import direction. Review domain ownership manually.

## Feature interfaces

- Give each feature a small public interface in `src/features/<name>/index.ts`. Use explicit named exports, including `export type` for public types. Export only what a route or another feature needs.
- Routes and other features import from `@/features/<name>`. Within a feature, import its implementation directly to avoid cycles through its own index. Keep dependencies one-way. Shared components, hooks and clients cannot import features. Only routes may import from `src/app`.
- Keep modules deep. Expose the operation the caller needs and keep its ordering, state, validation, providers and side effects inside the feature. For example, Jobs Scraper passes a job ID to `useJobResume().download`. Resume Builder owns profile lookup, tailoring and PDF download.
- Keep route composition in `src/app`. Keep feature-specific form fields and provider setup inside the feature. Use `store/` for private feature state when needed.
- The Oxlint rule `quinchool/features` checks source imports and exports. Review interface depth and dependency cycles manually. Mirrored tests may access their own feature internals.

## Responsibility and execution constraints

- Create only folders the feature needs. Use `api/` for HTTP operations, `hooks/` for React queries and mutations, `schemas/` for runtime validation, `types/` for declarations, and `constants/` for static values. Keep inferred types next to their schemas. Use `import type` and `export type` in type-only modules.
- Prefer domain names such as `matching/`, `tailoring/`, `pdf/`, `models/` and `scenes/` for cohesive implementations. Update the feature rule and its tests when introducing a responsibility.
- Name deterministic computation modules `*.pure.ts` when the stricter rules are useful. Pass time and randomness as inputs. Rules catch direct uses of common side effects. Review indirect calls and mutations manually.
- Mark server-dependent implementations `*.server.ts` or `*.server.tsx` and import `server-only`. Keep Next.js route filenames unchanged. Keep browser APIs out of shared computation.
- The root `pnpm check` regenerates Next.js route types after Vinext builds and runs Web formatting, lint, type checks, Tailwind conventions and Fallow. Cycles and unused files fail the check. Unused exports and types are advisory. Run `pnpm --filter @quinchool/web exec fallow dead-code --unused-exports --unused-types` for details. Run `pnpm test` for the Web and architecture tests.

## Adding Tests

Tests live in a dedicated `tests/` folder at the same level as `src/`. The `tests/src/` tree mirrors `src/` exactly (`tests/src/features/<feature>/...`), containing only test files.

## App Router composition

- Reserve `src/app/` for Next.js special files, metadata, styles and assets. Keep standalone components, providers and helpers outside the route tree. The App Router lint rule checks JavaScript and TypeScript filenames.

- Compose route UI in the special file itself. Keep feature state, forms, hooks, and interactions in feature components. A re-export, a lone screen component, or a fragment or Suspense around that screen delegates the whole route.
- Use Server Components for `page`, `layout`, `template`, `loading`, `not-found`, `global-not-found`, `forbidden`, `unauthorized`, and `default`. Use `"use client"` in `error` and `global-error`. Compose the document shell in `global-error`.
- Use Next.js navigation exits for redirect-only routes. An empty parallel route fallback can return `null`. Keep HTTP handlers in `apps/api`.
- The Oxlint rule `quinchool/app-router` checks client directives and forbids route handlers. Review route composition manually.

## Shared UI controls

- Use named imports from `@/shared/components/ui/*` throughout web. Compose these in feature components. Native controls and third-party UI primitives belong inside `src/shared/components/ui/`.
- If a control or appearance is missing, describe the gap to the user and agree on the new UI before extending the shared library. Do not work around it with a clickable container, a feature-local imitation, or a lint suppression.
- Keep semantic HTML for structure, including forms, fieldsets, legends, headings, and links. The `quinchool/shared-ui` rule checks direct native JSX controls and static imports and re-exports of known UI libraries. Review component reuse manually.
