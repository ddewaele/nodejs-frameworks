# Stack 2 – Nx monorepo with NestJS API and React/Vite SPA

**Hypothesis:** the enterprise shape. An explicit, opinionated backend with dependency injection and decorators, a separate SPA, an IdP you do not operate yourself, and a monorepo tool that enforces module boundaries. We expect more ceremony and more structure. This is also the **control group**: the only stack with a long-running container, so cold starts and connection pooling are not an issue here.

## Summary

*Runs on* says where the code of that concern executes: **Client** (the user's browser), **Server** (a process or function we deploy, or the vendor runs for us), **Both**, **Service** (a managed system we only configure) or **Build/Ops** (tooling, no runtime). Definitions and the cross-stack comparison are in [README.md](README.md#client-side-vs-server-side).

| Concern | Runs on | Choice | Notes |
|---|---|---|---|
| Web framework | **Client** – static SPA, no server rendering | React 19 + Vite SPA | No SSR. Tests whether the spec's performance budget is reachable without SSR |
| Routing | **Client** | TanStack Router (file-based, type-safe search params for filters) | Org slug in URL |
| API style | **Both** – NestJS controllers on the server; the generated typed client runs in the browser | NestJS REST controllers; OpenAPI generated from decorators (`@nestjs/swagger`); typed client generated with `openapi-typescript` + `openapi-fetch` into a shared lib | The public API (`/api/v1`) and the UI API are the same Nest app, different modules and guards |
| Data fetching | **Client** – TanStack Query in the browser | TanStack Query with the generated client |  |
| Monorepo | Build/Ops | Nx (integrated repo) + pnpm | `@nx/enforce-module-boundaries` with tags per bounded context; Nx Cloud remote cache; generators for "new bounded context" |
| Auth | **Server** – Nest `AuthModule` and BFF session cookie; the browser holds no tokens | Auth0 as OIDC provider (Google, GitHub social connections, account linking rule); Nest `AuthModule` with Passport `openid-client` strategy; backend-for-frontend session cookie (no tokens in the browser) | Tests the "managed IdP" trade-off: less code, another vendor, local dev needs a mock IdP |
| Authorization | **Server** – CASL guard and the Prisma org-scope extension | CASL ability per request built from membership; `@Authorize()` guard on controllers; Prisma client extension that injects `orgId` into every query for org-scoped models |  |
| ORM | **Server** | Prisma (schema, migrate, typed client) | Allowed here because the API is a container, not a function |
| Database | **Service** – managed (Supabase) | Supabase Postgres via Supavisor transaction pooler | Supabase branching for preview environments; Supabase is "serverless-ish": managed, pauses when idle on free tier. Record the difference with Neon |
| Jobs & scheduling | **Server** – separate `worker` app | BullMQ on Upstash Redis; separate `worker` app in the monorepo sharing the domain libs; `@nestjs/schedule` cron in the worker | Chunked import via BullMQ flows (parent job + child jobs per 500 rows) |
| File storage | **Both** – server signs the URL, the browser uploads directly, the worker makes thumbnails | Supabase Storage with signed upload URLs; thumbnails via `sharp` in the worker | Locally an S3-compatible emulator (S3Proxy in compose) behind a small storage module: Supabase Storage has no light local emulator and MinIO's repository was archived in April 2026. Supabase Storage is reachable through its S3 endpoint, so deployment changes configuration, not code |
| Real-time | **Both** – Socket.IO gateway on the server, socket client in the browser | Socket.IO gateway in Nest (`@nestjs/websockets`), Redis adapter so API replicas share rooms | Native fit for a long-running container |
| Email | **Server** – rendered and sent by the worker | Resend + React Email (rendered in the worker) |  |
| Integrations | **Server** | `googleapis`, `@slack/web-api`; webhooks as a BullMQ queue with exponential backoff and a `WebhookDelivery` table |  |
| Public API | **Server** – same Nest app | Same Nest app, `ApiKeyGuard`, `@nestjs/throttler` with Redis storage for rate limits, idempotency interceptor backed by Redis | Scalar docs served from the generated OpenAPI |
| UI kit | **Client** | Tailwind v4 + shadcn/ui, TanStack Table |  |
| Forms | **Both** – React Hook Form in the browser; the same Zod schemas validate again on the server | React Hook Form + Zod; Zod schemas in `libs/shared/contracts` and reused in Nest with `nestjs-zod` for DTO validation | Scored: can Zod be the single source for OpenAPI, DTO, and form? |
| i18n | **Client** – messages bundled into the SPA | `react-i18next` with ICU |  |
| Testing | Build/Ops | Vitest (via `@nx/vite`) for libs and React; Nest integration tests with Testcontainers Postgres + Redis, one schema per worker; Supertest for controllers; Playwright e2e against a Docker Compose preview; Pact contract tests between SPA client and API | Nx `affected` to run only impacted projects |
| Observability | **Both** – OTel and Sentry on the API, Sentry in the browser | `@opentelemetry/sdk-node` auto-instrumentation (HTTP, Prisma, ioredis, Socket.IO); Sentry for API and browser; Pino logs with request ID |  |
| Deployment | Build/Ops | Docker images for `api`, `worker`, `web` (static, served by Caddy or a CDN); Fly.io with `fly.toml` per app; alternative documented for AWS ECS | Preview env per PR via Fly review apps |
| IaC | Build/Ops | Fly configuration files + Terraform for Auth0, Supabase project, Upstash |  |
| Local dev | Build/Ops | `nx run-many -t serve`; Docker Compose with Postgres, Redis, mail catcher, mock OIDC IdP (e.g. `oauth2-mock-server`), mock Google/Slack, OTel | Auth0 not needed locally |

## Monorepo layout

```
apps/
  api/                    # NestJS HTTP + WebSocket gateway
  worker/                 # NestJS standalone app consuming BullMQ queues + crons
  web/                    # React + Vite SPA
  web-e2e/                # Playwright
libs/
  domain/
    expenses/             # tags: scope:domain, context:expenses
    approvals/
    imports/
    reporting/
    integrations/
    organisations/
    audit/
  infra/
    prisma/               # schema, migrations, org-scoped client extension
    queue/                # BullMQ queue definitions and typed job payloads
    storage/              # Supabase storage adapter
    auth/                 # OIDC strategy, CASL abilities
    observability/
  shared/
    contracts/            # Zod schemas, generated OpenAPI client, event types
    ui/                   # shadcn components, charts
    i18n/
    testing/              # test containers helpers, factories
tools/
  generators/             # Nx generator: new bounded context with module, lib, tests
  seed/
```

Module boundary tags: `scope:domain` may depend only on `scope:domain` and `scope:shared`; `scope:infra` on `scope:shared`; `type:app` on anything. Violations fail lint.

## Points of attention (expected findings)

- **Ceremony.** Count files touched to add one field to Expense end to end (schema, DTO, controller, OpenAPI, generated client, form, table).
- **Decorator-based OpenAPI vs Zod.** Expect duplication between Prisma types, Nest DTOs, and Zod unless `nestjs-zod` is adopted fully.
- **Auth0 in local dev and CI.** Mock IdP needed; measure how often Auth0-specific behaviour (linking rule, custom claims) cannot be tested locally.
- **Nx learning curve** vs its generators and affected graph; measure CI time on a one-line change.
- **Two deployables plus Redis** means the most infrastructure of the five, but the simplest mental model.
- **SPA without SSR.** Verify LCP budget on mobile; may need route-level code splitting and a loading skeleton strategy.
