# Stack 3 – Cloudflare edge: Hono + React/Vite + D1

**Hypothesis:** one vendor's edge primitives can host the entire application: compute, SQL database, queue, storage, realtime, cron. We want to know where the edge runtime's limits bite (no Node APIs, CPU time limits, SQLite semantics) and what the developer experience is when everything runs in `wrangler`.

## Summary

*Runs on* says where the code of that concern executes: **Client** (the user's browser), **Server** (a process or function we deploy, or the vendor runs for us), **Both**, **Service** (a managed system we only configure) or **Build/Ops** (tooling, no runtime). Definitions and the cross-stack comparison are in [README.md](README.md#client-side-vs-server-side).

| Concern | Runs on | Choice | Notes |
|---|---|---|---|
| Web framework | **Client** – static SPA served as Worker assets (SSR is an optional later step) | React 19 + Vite SPA served as static assets by the same Worker | Optional later: Vite SSR via `@cloudflare/vite-plugin` |
| Routing | **Client** | TanStack Router |  |
| API style | **Both** – Hono on the Worker; the Hono RPC client runs in the browser | Hono app in a Worker; **Hono RPC** (`hc<AppType>`) gives the SPA an end-to-end typed client with no codegen; public API routes use `@hono/zod-openapi` so the OpenAPI document is generated from the same Zod schemas | Scored: Hono RPC vs tRPC vs generated clients |
| Data fetching | **Client** – TanStack Query in the browser | TanStack Query + Hono RPC client |  |
| Monorepo | Build/Ops | Turborepo + pnpm |  |
| Auth | **Server** – Better Auth in the Worker; the browser holds the session cookie | Better Auth (Workers-compatible) with Google and GitHub, organisation plugin, D1 adapter via Drizzle | Sessions stored in D1; session cache in KV |
| Authorization | **Server** | `authorize()` middleware in `packages/auth`; org-scoped Drizzle wrapper identical in shape to stack 1 so the two can be compared directly |  |
| ORM | **Server** | Drizzle ORM with `drizzle-orm/d1`; migrations via `wrangler d1 migrations` |  |
| Database | **Service** – managed (D1) | Cloudflare D1 (SQLite) | Tests SQLite as a serverless DB: no `numeric` type, limited concurrent writes, 10 GB limit, read replication. Money as integers makes SQLite viable |
| Jobs & scheduling | **Server** – Queues, Workflows and Cron Triggers run in Workers | Cloudflare Queues for import chunks and webhook deliveries; **Cloudflare Workflows** for the import orchestration (validate → chunk → process → finalize, durable, retryable, cancellable); Cron Triggers for nightly recalculation and purge | Workflows is the direct comparison to Inngest (stack 1) and Step Functions (stack 5) |
| File storage | **Both** – server presigns, the browser uploads to R2, a Queue consumer makes thumbnails | R2 with presigned PUT URLs; thumbnails via Cloudflare Images (binding) or `@cf-wasm/photon` in a Queue consumer, since `sharp` does not run on Workers | Scored: image processing without Node |
| Real-time | **Both** – Durable Object holds the sockets, the browser connects or polls | Durable Object per import job holding WebSocket connections (hibernation API); SPA falls back to polling |  |
| Email | **Server** | Resend HTTP API; React Email rendered at build time to static templates with placeholders if `react-dom/server` proves too heavy on Workers |  |
| Integrations | **Server** | Google Sheets and Slack via plain `fetch` (the SDKs are Node-heavy; measure whether `googleapis` works on Workers, likely not, use `googleapis-common`-free REST calls); webhooks via Queues with retry + DLQ | Delivery log in D1 |
| Public API | **Server** | Same Worker, `/api/v1`, API key middleware, rate limiting with the Workers Rate Limiting binding, idempotency keys in KV with 24 h TTL | Scalar docs page served statically |
| UI kit | **Client** | Tailwind v4 + shadcn/ui, TanStack Table |  |
| Forms | **Both** – React Hook Form in the browser; Zod schemas re-validate on the server | React Hook Form + Zod; shared schemas in `packages/contracts` |  |
| i18n | **Client** | `i18next` + ICU |  |
| Testing | Build/Ops | Vitest with `@cloudflare/vitest-pool-workers` running tests *inside* workerd against a local D1, Queue, R2, DO; Miniflare for integration; Playwright against a preview deployment (`wrangler versions upload`) | Scored: fidelity of the local runtime vs production |
| Observability | **Server** – otel-cf-workers, Workers Logs, Sentry Cloudflare SDK | OpenTelemetry via `@microlabs/otel-cf-workers` exporting to the OTel collector; Workers Logs; Sentry Cloudflare SDK | Trace must survive Queue hops (propagate context in message body) |
| Deployment | Build/Ops | `wrangler deploy` from GitHub Actions; preview per PR via Workers versions + preview URLs; D1 has no branching, so previews use a separate D1 database created per PR and destroyed on close | Scored: cost of missing DB branching |
| IaC | Build/Ops | `wrangler.jsonc` declares all bindings (D1, R2, KV, Queues, DO, Workflows, crons); Terraform Cloudflare provider for account-level resources | Closest to "everything in one file" |
| Local dev | Build/Ops | `wrangler dev` with local bindings; Docker Compose only for mail catcher, mock IdP, mock Google/Slack, OTel |  |

## Monorepo layout

```
apps/
  worker/                 # Hono app, Queue consumers, Workflow, DO, cron handlers, serves SPA assets
  web/                    # React + Vite SPA
packages/
  domain-*/               # same split as stack 1; must be runtime-agnostic (no Node APIs)
  db/                     # Drizzle schema (SQLite dialect), migrations, org-scoped client
  auth/
  contracts/              # Zod schemas, Hono RPC AppType export, OpenAPI
  ui/
  email/
  i18n/
  config/
tooling/
  seed/                   # runs via `wrangler d1 execute` and a seed Worker route
  e2e/
```

Domain packages are compiled with `"lib": ["ES2023"]` only, no `@types/node`, to prove they are runtime agnostic.

## Points of attention (expected findings)

- **SQLite semantics.** No `RETURNING` issues, but single-writer; three concurrent 100k imports will serialise. Measure.
- **CPU time limits** (30 s on paid Workers per invocation, Workflows steps separately). Chunk size must respect this.
- **Node API gaps.** `sharp`, `googleapis`, some Prisma-style tooling will not run. Count the workarounds.
- **D1 has no branching** → preview environment setup is manual compared to Neon.
- **Durable Objects** add a second programming model for realtime; measure the concept count for a new developer.
- **Lock-in** is total but explicit; count how many bindings an exit would need to replace.
- **Cheapest to run** at both reference scales, probably; verify.
