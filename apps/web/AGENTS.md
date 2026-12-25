# Conventions and Practice

- We use Feature-based structure: each feature lives under `src/features/<feature>/`, with its own `components/`, `hooks/`, `lib/`, and `validations/` subfolders as needed. Keep `src/app/` for routes and Next.js conventions only. `src/components/`, `src/hooks/`, and `src/lib/` hold cross-feature shared code only.
- Use TanStack Query for API data fetching, mutations, and client-side server-state caching. Keep queries and mutations in feature hooks, reuse query keys, and invalidate or update affected queries after mutations. Do not use Next.js server-side data fetching, Server Actions, route handlers, or Next.js cache APIs for application data.
- Use React Hook Form with Zod validation through `zodResolver` and shared form components from `src/components/ui/form.tsx` for user input forms. Use a semantic `<form>` with `handleSubmit`, and submit API changes through TanStack Query mutations. Simple actions such as delete buttons and toggles can call mutations directly without a form.
- Follow [CSS conventions](../../docs/conventions/frontend/css.md).
- Use Tailwind theme tokens. Do not add arbitrary values or properties. Arbitrary variants are allowed. Add missing tokens in `apps/web/src/app/globals.css`.
- Preserve their established appearance: colors, typography, sizes, spacing, borders, radii, shadows, and interaction states. Use existing component props and variants for customization. Keep layout spacing in parent containers. When a new appearance is needed, always ask me first.
- Use Phosphor icons with individual imports from `@phosphor-icons/react/dist/ssr/<IconName>` and the shared `AppIcon` component in `src/components/ui/icon.tsx`. Icons must always use duotone; Use regular icons only for: Check, Plus, Cross, Chevrons, Ellipsis/Dot, and Arrows.

## Feature interfaces

- Give each feature a small public interface in `src/features/<name>/index.ts`. Use explicit named exports, including `export type` for public types. Export only what a route or another feature needs.
- Routes and other features import from `@/features/<name>`. Within a feature, import its implementation directly to avoid cycles through its own index. Keep dependencies one-way. Shared components, hooks and libraries cannot import features. Only routes may import from `src/app`.
- Keep modules deep. Expose the operation the caller needs and keep its ordering, state, validation, providers and side effects inside the feature. For example, Jobs Scraper passes a job ID to `useJobResume().download`. Resume Builder owns profile lookup, tailoring and PDF download.
- Keep route composition in `src/app`. Keep feature-specific form fields and provider setup inside the feature. Use `store/` for private feature state when needed.
- The Oxlint rule `quinchool/features` checks source imports and exports. Review interface depth and dependency cycles manually. Mirrored tests may access their own feature internals.

## Adding Tests

Tests live in a dedicated `tests/` folder at the same level as `src/`. The `tests/src/` tree mirrors `src/` exactly (`tests/src/features/<feature>/...`), containing only test files.

## App Router composition

- Compose route UI in the special file itself. Keep feature state, forms, hooks, and interactions in feature components. A re-export, a lone screen component, or a fragment or Suspense around that screen delegates the whole route.
- Use Server Components for `page`, `layout`, `template`, `loading`, `not-found`, `global-not-found`, `forbidden`, `unauthorized`, and `default`. Use `"use client"` in `error` and `global-error`. Compose the document shell in `global-error`.
- Use Next.js navigation exits for redirect-only routes. An empty parallel route fallback can return `null`. Keep HTTP handlers in `apps/api`.
- The Oxlint rule `quinchool/app-router` checks client directives and forbids route handlers. Review route composition manually.

## Shared UI controls

- Use named imports from `@/components/ui/*` throughout web. Compose these in feature components. Native controls and third-party UI primitives belong inside `src/components/ui/`.
- If a control or appearance is missing, describe the gap to the user and agree on the new UI before extending the shared library. Do not work around it with a clickable container, a feature-local imitation, or a lint suppression.
- Keep semantic HTML for structure, including forms, fieldsets, legends, headings, and links. The `quinchool/shared-ui` rule checks direct native JSX controls and static imports and re-exports of known UI libraries. Review component reuse manually.
