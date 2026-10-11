# Stack 4 – TanStack Start + Convex + Clerk

**Hypothesis:** a backend-as-a-service with a reactive database removes four layers at once: the REST/RPC API, the ORM, the job queue, and the realtime transport. We want to know how much of the spec can be expressed with no infrastructure at all, and what it costs in modularity, portability, SQL-style reporting, and public-API design when the data layer is proprietary and document-shaped.

## Summary

*Runs on* says where the code of that concern executes: **Client** (the user's browser), **Server** (a process or function we deploy, or the vendor runs for us), **Both**, **Service** (a managed system we only configure) or **Build/Ops** (tooling, no runtime). Definitions and the cross-stack comparison are in [README.md](README.md#client-side-vs-server-side).

| Concern | Runs on | Choice | Notes |
|---|---|---|---|
| Web framework | **Both** – SSR and hydration; server functions only for SSR and OAuth redirects | TanStack Start (Vite-based, SSR, server functions) with React 19 | Server functions used only for SSR hydration and the OAuth redirects; business logic lives in Convex |
| Routing | **Both** | TanStack Router (built in) with type-safe search params |  |
| API style | **Both** – Convex functions run on Convex cloud; the generated typed client runs in the browser | Convex **queries** (reactive, cached), **mutations** (transactional), **actions** (side effects, external HTTP); UI calls them through the generated typed client. Public REST API implemented as **Convex HTTP actions** under `/api/v1` with Zod validation and a hand-maintained OpenAPI document (Convex does not generate one) | Scored: public API ergonomics on a BaaS |
| Data fetching | **Both** – live subscriptions in the browser, SSR preloading on the server | `convex/react` hooks (subscriptions) + TanStack Query integration (`@convex-dev/react-query`) for SSR |  |
| Monorepo | Build/Ops | Turborepo + pnpm |  |
| Auth | **Both** – Clerk UI components in the browser; Convex validates the JWT on the server | Clerk (Google, GitHub, account linking, organisations feature for memberships and roles); Convex validates Clerk JWTs | Second managed-IdP stack (with Auth0 in stack 2) but with a hosted UI component library; compare DX |
| Authorization | **Server** – `requireOrg` inside every Convex function | Clerk organisation roles mapped to TeamSpend roles; every Convex function starts with `const ctx = await requireOrg(ctx, orgId)` which checks membership and returns a scoped helper; Convex has no row-level policies, so scoping is enforced in code and verified by tests |  |
| ORM | **Server** – Convex schema and queries; no ORM | None. Convex schema (`defineSchema`, `defineTable`, validators) with indexes; queries via `ctx.db.query("expenses").withIndex(...)` | Scored: aggregations without SQL (monthly totals, top merchants) need precomputed aggregate tables or the `@convex-dev/aggregate` component |
| Database | **Service** – Convex | Convex (serverless, transactional, reactive, document store) | Tests the "no SQL" hypothesis. Money stored as integers; FX at creation |
| Jobs & scheduling | **Server** – scheduled functions and crons | Convex scheduled functions (`ctx.scheduler.runAfter`) and `crons.ts`; import chunking as a chain of scheduled mutations, each processing 500 rows and scheduling the next; `@convex-dev/workpool` for concurrency limits and retries; cancellation by flag checked per chunk | No queue infra at all |
| File storage | **Both** – server issues the upload URL, the browser uploads, an action makes thumbnails | Convex file storage with upload URLs; thumbnails in an action using `sharp` (Node runtime action) |  |
| Real-time | **Both** – reactive queries pushed to the browser | Built in: import progress is just a reactive query on the `importJobs` document | Expected best-in-class; measure |
| Email | **Server** | Resend via Convex action; `@convex-dev/resend` component for batching and status |  |
| Integrations | **Server** – actions, plus TanStack Start routes for OAuth callbacks | Google Sheets and Slack via actions; OAuth callback handled by TanStack Start server routes, tokens stored encrypted in Convex; webhooks via `@convex-dev/action-retrier` with backoff and a `webhookDeliveries` table |  |
| Public API | **Server** – Convex HTTP actions | Convex HTTP actions; API keys hashed in a `apiKeys` table; rate limiting via `@convex-dev/rate-limiter`; idempotency keys as a table with TTL cleanup cron | OpenAPI document hand-written in `packages/contracts` and validated against responses in contract tests |
| UI kit | **Both** – rendered during SSR and hydrated | Tailwind v4 + shadcn/ui, TanStack Table |  |
| Forms | **Both** – React Hook Form in the browser; Zod schemas shared with Convex validators | React Hook Form + Zod; Zod schemas shared with Convex via `convex-helpers/server/zod` |  |
| i18n | **Both** – SSR-aware | `i18next` + ICU; SSR-aware |  |
| Testing | Build/Ops | Vitest for domain packages; `convex-test` runs Convex functions against an in-memory backend for integration tests; Playwright against a preview deployment (Convex preview deployments + Netlify/Vercel preview) | Scored: fidelity of `convex-test` vs real backend |
| Observability | **Both** – Convex logs and Sentry on the server, Sentry in the browser | Convex dashboard logs and function metrics; Axiom or Datadog log streaming; Sentry in Convex functions and browser; OpenTelemetry **not** natively supported for the backend | Record the gap honestly |
| Deployment | Build/Ops | Netlify (or Vercel) for the TanStack Start app; Convex Cloud for backend, `npx convex deploy` in CI; preview deployments per PR |  |
| IaC | Build/Ops | Convex is configured by code (`convex/` folder is the deployment); Clerk via Terraform provider; hosting via `netlify.toml` |  |
| Local dev | Build/Ops | `npx convex dev` (cloud dev deployment) or local Convex backend (open source binary); Docker Compose for mail catcher, mock Google/Slack, OTel | Clerk dev instance needed; no mock IdP |

## Monorepo layout

```
apps/
  web/                    # TanStack Start app
  convex/                 # Convex backend: schema, functions, crons, http
    expenses/
    approvals/
    imports/
    reporting/
    integrations/
    organisations/
    audit/
    _lib/                 # requireOrg, audit helper, money
packages/
  domain-*/               # pure logic shared by web and convex (state machine, CSV parsing, money)
  contracts/              # Zod schemas, hand-written OpenAPI
  ui/
  email/
  i18n/
  config/
tooling/
  seed/                   # Convex mutation + script
  e2e/
```

Modularity inside `apps/convex` is by folder; Convex has no package boundary concept, so the boundary rule is enforced with `dependency-cruiser` only.

## Points of attention (expected findings)

- **Portability.** Convex is open source and self-hostable, but the data model and function model are Convex-specific. Estimate the rewrite cost to leave.
- **Reporting.** Monthly aggregates, top merchants, budget utilisation over 5 000 expenses per org: measure whether aggregate components are enough or whether the dashboard gets slow.
- **Transaction limits.** Convex mutations have size and time limits; 500-row chunks may need to shrink.
- **Audit log.** Must be written inside the same mutation as the change to be atomic; verify no path bypasses it.
- **Public API and OpenAPI drift.** Hand-written OpenAPI is the obvious weak point; contract tests must catch drift.
- **Observability gap.** No OTel for the backend; traces will stop at the Convex boundary.
- **Fewest moving parts** of the five; expect the lowest effort to Definition of Done, and the lowest score on modularity enforcement and infra portability. Verify both.
