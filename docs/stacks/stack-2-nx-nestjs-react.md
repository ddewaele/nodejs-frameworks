# Stack 2 – Nx monorepo with NestJS API and React/Vite SPA

**Hypothesis:** the enterprise shape. An explicit, opinionated backend with dependency injection and decorators, a separate SPA, an IdP you do not operate yourself, and a monorepo tool that enforces module boundaries. We expect more ceremony and more structure. This is also the **control group**: the only stack with a long-running container, so cold starts and connection pooling are not an issue here.

## Summary

| Concern | Choice | Notes |
|---|---|---|
| Web framework | React 19 + Vite SPA | No SSR. Tests whether the spec's performance budget is reachable without SSR |
| Routing | TanStack Router (file-based, type-safe search params for filters) | Org slug in URL |
| API style | NestJS REST controllers; OpenAPI generated from decorators (`@nestjs/swagger`); typed client generated with `openapi-typescript` + `openapi-fetch` into a shared lib | The public API (`/api/v1`) and the UI API are the same Nest app, different modules and guards |
| Data fetching | TanStack Query with the generated client | |
| Monorepo | Nx (integrated repo) + pnpm | `@nx/enforce-module-boundaries` with tags per bounded context; Nx Cloud remote cache; generators for "new bounded context" |
| Auth | Auth0 as OIDC provider (Google, GitHub social connections, account linking rule); Nest `AuthModule` with Passport `openid-client` strategy; backend-for-frontend session cookie (no tokens in the browser) | Tests the "managed IdP" trade-off: less code, another vendor, local dev needs a mock IdP |
| Authorization | CASL ability per request built from membership; `@Authorize()` guard on controllers; Prisma client extension that injects `orgId` into every query for org-scoped models | |
| ORM | Prisma (schema, migrate, typed client) | Allowed here because the API is a container, not a function |
| Database | Supabase Postgres via Supavisor transaction pooler | Supabase branching for preview environments; Supabase is "serverless-ish": managed, pauses when idle on free tier. Record the difference with Neon |
| Jobs & scheduling | BullMQ on Upstash Redis; separate `worker` app in the monorepo sharing the domain libs; `@nestjs/schedule` cron in the worker | Chunked import via BullMQ flows (parent job + child jobs per 500 rows) |
| File storage | Supabase Storage with signed upload URLs; thumbnails via `sharp` in the worker | |
| Real-time | Socket.IO gateway in Nest (`@nestjs/websockets`), Redis adapter so API replicas share rooms | Native fit for a long-running container |
| Email | Resend + React Email (rendered in the worker) | |
| Integrations | `googleapis`, `@slack/web-api`; webhooks as a BullMQ queue with exponential backoff and a `WebhookDelivery` table | |
| Public API | Same Nest app, `ApiKeyGuard`, `@nestjs/throttler` with Redis storage for rate limits, idempotency interceptor backed by Redis | Scalar docs served from the generated OpenAPI |
| UI kit | Tailwind v4 + shadcn/ui, TanStack Table | |
| Forms | React Hook Form + Zod; Zod schemas in `libs/shared/contracts` and reused in Nest with `nestjs-zod` for DTO validation | Scored: can Zod be the single source for OpenAPI, DTO, and form? |
| i18n | `react-i18next` with ICU | |
| Testing | Vitest (via `@nx/vite`) for libs and React; Nest integration tests with Testcontainers Postgres + Redis, one schema per worker; Supertest for controllers; Playwright e2e against a Docker Compose preview; Pact contract tests between SPA client and API | Nx `affected` to run only impacted projects |
| Observability | `@opentelemetry/sdk-node` auto-instrumentation (HTTP, Prisma, ioredis, Socket.IO); Sentry for API and browser; Pino logs with request ID | |
| Deployment | Docker images for `api`, `worker`, `web` (static, served by Caddy or a CDN); Fly.io with `fly.toml` per app; alternative documented for AWS ECS | Preview env per PR via Fly review apps |
| IaC | Fly configuration files + Terraform for Auth0, Supabase project, Upstash | |
| Local dev | `nx run-many -t serve`; Docker Compose with Postgres, Redis, mail catcher, mock OIDC IdP (e.g. `oauth2-mock-server`), mock Google/Slack, OTel | Auth0 not needed locally |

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
