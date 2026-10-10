# Technology Stacks

Five stacks, each implementing the full `01-functional-spec.md` and judged against `02-evaluation-and-definition-of-done.md`.

The stacks are chosen so that **each one changes a few deliberate variables** while a shared baseline stays constant. That way a difference in the score can be attributed to a choice, not to noise.

---

## Constants across all five

| Concern | Choice | Why constant |
|---|---|---|
| Language | TypeScript, `strict`, latest stable | Not what we are comparing |
| Runtime | Node 24 LTS (or the platform's edge runtime where the stack mandates it) | |
| Package manager | pnpm workspaces | De-facto standard; isolates the monorepo-tool variable |
| Validation | Zod | Shared schemas are a benchmark criterion; keep the library fixed |
| Styling / UI kit | Tailwind CSS v4 + shadcn/ui | Keeps the UI identical in look; comparison is not about CSS |
| Charts | Recharts (or the stack's idiomatic equivalent only if Recharts is impossible) | |
| Server state (SPA stacks) | TanStack Query | |
| Email delivery | Resend + React Email templates | |
| FX rates | ECB daily XML feed, cached | |
| Google / Slack SDKs | `googleapis`, `@slack/web-api` | |
| OpenAPI | OpenAPI 3.1 document hosted with Scalar | How it is *produced* varies per stack and is scored |
| Observability | OpenTelemetry SDK exporting to a local Grafana stack (Tempo, Loki, Prometheus) in dev; Sentry for errors | |
| Unit / component tests | Vitest + Testing Library | |
| E2E | Playwright | |
| Load test | k6 | |
| Lint / format | Biome (ESLint only where a framework plugin is unavoidable) | |
| Commits / changelog | Conventional commits + Changesets | |
| CI | GitHub Actions | |
| Local services | Docker Compose for the mail catcher, mock OAuth IdP, mock Google/Slack server, OTel collector | |
| Documentation | Markdown, ADRs (MADR template), Storybook, C4 diagrams in Mermaid | |

## Variables per stack

| # | Stack | Web framework | API style | Monorepo tool | Auth | ORM / data access | Serverless database | Jobs & scheduling | File storage | Real-time | Hosting |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | [React Router v7 on Vercel](stack-1-react-router-vercel.md) | React Router v7 framework mode (Vite, SSR) | Loaders + actions for the UI; resource routes for the public REST API | Turborepo | Better Auth | Drizzle | Neon Postgres | Inngest | Vercel Blob / S3 | Inngest realtime or polling | Vercel |
| 2 | [Nx + NestJS + React/Vite](stack-2-nx-nestjs-react.md) | React + Vite SPA, TanStack Router | NestJS REST, OpenAPI from decorators, generated client | Nx | Auth0 (OIDC) via Passport | Prisma | Supabase Postgres (via pooler) | BullMQ + Upstash Redis, Nest Schedule | Supabase Storage | Socket.IO | Docker on Fly.io (or AWS ECS) |
| 3 | [Cloudflare edge](stack-3-cloudflare-hono-react.md) | React + Vite SPA, TanStack Router | Hono + Hono RPC | Turborepo | Better Auth | Drizzle | Cloudflare D1 (SQLite) | Cloudflare Queues + Cron Triggers, Workflows | R2 | Durable Objects (WebSocket) | Cloudflare Workers + Pages |
| 4 | [TanStack Start + Convex](stack-4-tanstack-start-convex.md) | TanStack Start (Vite, SSR) | Convex functions (queries/mutations/actions) + Convex HTTP actions for the public API | Turborepo | Clerk | Convex (no ORM; document DB with schema) | Convex | Convex scheduled functions + crons | Convex file storage | Convex reactive queries (built in) | Netlify or Vercel + Convex cloud |
| 5 | [AWS serverless with SST](stack-5-aws-sst-hono-react.md) | React + Vite SPA, TanStack Router | Hono on Lambda, ts-rest contract | Turborepo | Amazon Cognito (hosted UI, social IdPs) | Drizzle | Aurora Serverless v2 PostgreSQL (scale to zero) | SQS + Lambda, EventBridge Scheduler, Step Functions for the import | S3 | API Gateway WebSocket | AWS via SST (Pulumi) |

## What each stack is a hypothesis about

1. **React Router v7 / Vercel** – "An integrated SSR framework with loaders and actions plus a vendor platform is the fastest path." Tests the form-first, loader/action model as the only UI API and how much Vercel lock-in costs. Direct sibling of stack 4 for framework ergonomics.
2. **Nx / NestJS** – "The enterprise shape: an explicit backend with DI and decorators, an explicit SPA, a strong monorepo tool with enforced boundaries, a managed IdP." Tests whether structure and tooling pay off at the cost of ceremony. Only stack with a long-running container, so it is the control group for serverless cold starts and connection pooling.
3. **Cloudflare** – "Everything on the edge, one vendor, SQLite." Tests edge runtime limits (no Node APIs, CPU time limits), SQLite as the serverless DB, and how far one platform's primitives go.
4. **TanStack Start / Convex** – "Backend-as-a-service with a reactive database removes the API layer, the ORM, the queue, and the realtime layer." Tests how much of the spec can be expressed without infrastructure, and what happens to modularity, portability, and the public API when the data layer is proprietary.
5. **AWS / SST** – "Compose cloud primitives yourself." Tests the cost of assembling queue, scheduler, storage, auth, and DB from AWS services with IaC, versus the integrated options above. Closest to what an enterprise cloud team would accept.

## Deliberate omissions and why

- **Supabase as *the* BaaS stack** – Supabase appears as the Postgres + storage provider in stack 2. A full Supabase-centric stack (Supabase Auth, Realtime, Edge Functions, pgmq) overlaps heavily with stack 4's hypothesis; Convex is the sharper contrast because it abandons SQL.
- **Next.js** – Excluded by requirement. React Router v7 and TanStack Start cover the SSR-framework slot with Vite-based, portable alternatives.
- **Prisma on serverless functions** – Deliberately kept to stack 2 (container) where its engine size does not hurt cold starts; Drizzle is the serverless default.
- **Express / Fastify** – Hono covers the "minimal router" slot and runs on every target (Node, Lambda, Workers).
- **Angular** – Excluded by requirement.
