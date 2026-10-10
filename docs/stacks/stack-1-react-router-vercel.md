# Stack 1 – React Router v7 (framework mode) on Vercel

**Hypothesis:** a Vite-based full-stack React framework with server rendering, colocated loaders and actions, and a vendor platform is the fastest route to Definition of Done. We want to know what that speed costs in lock-in, in modularity, and in control over async work. This is the "integrated SSR framework" slot; stack 4 (TanStack Start) is its closest sibling, so the two can be compared directly on framework ergonomics while the data layer differs completely.

## Summary

| Concern | Choice | Notes |
|---|---|---|
| Web framework | React Router v7 in framework mode (the Remix lineage), Vite, React 19, SSR with streaming | Route modules export `loader`, `action`, and the component |
| Routing | File or config-based routes under `/o/:orgSlug/…`; typed route params and `loaderData` via the generated route types | Org slug in URL per FR-ORG-04 |
| API style | Loaders for reads and actions for mutations from the UI (form-first, progressive enhancement); resource routes (routes that return `Response`, not JSX) for the public REST API `/api/v1`, webhooks, OAuth callbacks | One API style for the UI, one for machines. Scored against stacks that need a separate client |
| Data fetching | Loaders on navigation; `useFetcher` for in-page mutations and live lists; TanStack Query only where revalidation granularity is insufficient (import progress polling fallback) | Scored: can the app stay on loaders alone? |
| Monorepo | Turborepo + pnpm | Remote cache on Vercel |
| Auth | Better Auth with Google and GitHub providers, organisation plugin for memberships and roles, account linking enabled; mounted as a resource route at `/api/auth/*` | Sessions in DB, cookie-based |
| Authorization | Central `authorize(ctx, action, resource)` in `packages/auth`; every loader and action calls `withOrg(request, params)` which resolves membership and injects an org-scoped DB handle | Row-level isolation enforced by a Drizzle wrapper that forces `where orgId = ?` |
| ORM | Drizzle ORM + drizzle-kit migrations | `@neondatabase/serverless` driver in functions (WebSocket mode where transactions are needed), `pg` driver in long-running scripts |
| Database | Neon Postgres (serverless, scale to zero, branching) | Branch per PR via the Neon GitHub integration; branch per integration-test worker |
| Jobs & scheduling | Inngest: `import/csv.requested` event → step function with chunked steps (`step.run` per 500 rows), retries, cancellation via event; cron functions for nightly recalculation and purge; Inngest handler served from a resource route | Inngest dev server locally |
| File storage | Vercel Blob for receipts and import files (S3-compatible fallback documented), client-side upload with a signed token from an action | Thumbnail generation in an Inngest function using `sharp` |
| Real-time | Inngest Realtime for import progress; fallback to polling with `useFetcher` + `useRevalidator` | Long-lived connections on Vercel functions are constrained; polling fallback must be measured |
| Email | Resend + React Email | |
| Integrations | `googleapis` Sheets API; Slack via `@slack/web-api` + OAuth v2 with callbacks as resource routes; webhooks delivered by an Inngest function with backoff | Delivery log table |
| Public API | Resource routes under `/api/v1`, OpenAPI document generated from Zod schemas with `zod-openapi`; Scalar docs page at `/api/docs` | Rate limiting with Upstash Ratelimit (Redis) or Vercel WAF rules; API keys hashed with SHA-256; idempotency keys in Redis with 24 h TTL |
| UI kit | Tailwind v4 + shadcn/ui, TanStack Table | |
| Forms | Native `<Form>` + Conform (Zod-based, progressive enhancement, server errors mapped to fields); `useFetcher` optimistic UI for approve/reject | Scored: form-first model vs React Hook Form in the SPA stacks |
| i18n | `remix-i18next` / `i18next` with ICU, locale from user profile, SSR-aware | |
| Testing | Vitest for unit and component tests (Testing Library with `createRoutesStub`); integration tests call loaders and actions directly with a `Request` against a Neon branch per CI job; Playwright against the Vercel preview URL | Docker mock OIDC IdP for e2e |
| Observability | `@vercel/otel` → OTel collector; Sentry React Router SDK (server + client) | Trace must continue into Inngest steps |
| Deployment | Vercel via the React Router Vercel preset (Git integration, preview per PR) | `vercel.json` committed; environment variables via Vercel CLI pull. Exit path: the same app builds to a plain Node server (`react-router-serve`) in a Docker image; document the delta |
| IaC | Vercel + Neon + Inngest configured via their dashboards and Terraform providers where available | Scored: how much lives in dashboards |
| Local dev | `pnpm dev` runs the React Router dev server, Inngest dev server, Docker Compose (mail catcher, mock IdP, mock Google/Slack, OTel) | |

## Monorepo layout

```
apps/
  web/                    # React Router app: routes (UI + resource routes), loaders, actions
  docs/                   # Storybook + architecture docs site (optional)
packages/
  domain-expenses/        # Entities, state machine, money, pure logic
  domain-approvals/
  domain-imports/         # CSV parsing, mapping, validation
  domain-reporting/
  domain-integrations/    # Sheets, Slack, webhooks clients + delivery logic
  db/                     # Drizzle schema, migrations, org-scoped client
  auth/                   # Better Auth config, authorize(), withOrg()
  jobs/                   # Inngest client + function definitions
  api-contract/           # Zod schemas + OpenAPI generation for /api/v1
  ui/                     # shadcn components, charts, table primitives
  email/                  # React Email templates
  i18n/                   # messages, formatting helpers
  config/                 # shared tsconfig, biome, tailwind preset
tooling/
  seed/                   # deterministic seed + CSV fixtures
  e2e/                    # Playwright
```

Boundary rule enforced with Biome `noRestrictedImports` plus `dependency-cruiser` in CI: `apps/*` may import `packages/*`; `domain-*` may not import `db`, `jobs`, or anything from `apps`.

## Points of attention (expected findings)

- **Loaders and actions as the only UI API.** Measure whether live lists, bulk actions, and import progress fit the revalidation model or force a second data layer (TanStack Query) in anyway.
- **Authorization in every loader and action.** Each must call `withOrg()`; a lint rule should enforce it. Record how easy it is to forget.
- **Connection model.** Neon HTTP driver per request has no multi-statement transactions; imports and bulk approvals need the WebSocket driver or Inngest steps. Document the choice.
- **Realtime on Vercel.** This is the stack most likely to fall back to polling.
- **Vendor lock-in.** Count the services that must be replaced to run on a plain Node container: Vercel Blob, Inngest Cloud, Vercel OTel, remote cache. The framework itself is portable, which is the point of choosing it over Next.js.
- **Form-first model.** Conform and progressive enhancement should reduce client JS; verify the 250 kB budget and compare form DX with React Hook Form in stacks 2, 3, 5.
- **Framework maturity.** React Router v7 framework mode is the Remix successor; note any migration churn (middleware API, RSC support) hit during the project.
