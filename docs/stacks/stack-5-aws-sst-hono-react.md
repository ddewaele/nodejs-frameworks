# Stack 5 – AWS serverless composed with SST

**Hypothesis:** composing cloud primitives yourself (functions, queue, scheduler, workflow engine, object storage, managed auth, serverless Postgres) with infrastructure as code gives maximum control and the most "enterprise-acceptable" footprint. We want to know how much that costs in effort and local-dev friction compared with the integrated stacks.

## Summary

*Runs on* says where the code of that concern executes: **Client** (the user's browser), **Server** (a process or function we deploy, or the vendor runs for us), **Both**, **Service** (a managed system we only configure) or **Build/Ops** (tooling, no runtime). Definitions and the cross-stack comparison are in [README.md](README.md#client-side-vs-server-side).

| Concern | Runs on | Choice | Notes |
|---|---|---|---|
| Web framework | **Client** – static SPA on S3 and CloudFront | React 19 + Vite SPA on S3 + CloudFront | Same SPA shape as stacks 2 and 3 for direct comparison |
| Routing | **Client** | TanStack Router |  |
| API style | **Both** – Hono on Lambda; the ts-rest client runs in the browser | Hono on AWS Lambda (Node 24) behind API Gateway HTTP API; **ts-rest** contract in `packages/contracts` gives a typed client for the SPA and generates the OpenAPI document | Third flavour of "typed contract" next to tRPC/Hono RPC (1, 3) and decorator OpenAPI (2) |
| Data fetching | **Client** – TanStack Query in the browser | TanStack Query via ts-rest client |  |
| Monorepo | Build/Ops | Turborepo + pnpm |  |
| Auth | **Both** – Cognito hosted UI in the browser; a BFF Lambda sets the session cookie | Amazon Cognito user pool with Google and GitHub (GitHub via OIDC federation), hosted UI or `amazon-cognito-identity-js`; backend-for-frontend Lambda sets an HttpOnly session cookie after the code exchange; account linking via a pre-sign-up Lambda trigger | Tests the cloud-native IdP |
| Authorization | **Server** | Membership and roles in Postgres (Cognito groups are not used for org roles); `withOrg()` middleware in Hono; org-scoped Drizzle wrapper identical to stacks 1 and 3 | Also evaluate Postgres row-level security as the enforcement point (set `app.org_id` per transaction) and report which was used |
| ORM | **Server** | Drizzle + drizzle-kit; migrations run by a Lambda invoked from the SST deploy step | `pg` driver through RDS Proxy |
| Database | **Service** – managed (Aurora) | Aurora Serverless v2 PostgreSQL with scale-to-zero, RDS Proxy for connection pooling, Data API for scripts | Tests the AWS-native serverless Postgres; expect slower resume from zero than Neon. Preview envs use a schema per PR on a shared dev cluster (no branching) |
| Jobs & scheduling | **Server** – SQS consumers, Step Functions, EventBridge | SQS (standard) + Lambda consumers for webhook deliveries and thumbnails with DLQ; **Step Functions** state machine for the import (validate → Map state over chunks of 500 → finalize), with cancellation via `StopExecution`; EventBridge Scheduler for nightly recalculation and purge | Direct comparison to Inngest, BullMQ flows, Cloudflare Workflows, Convex scheduler |
| File storage | **Both** – server presigns, the browser uploads to S3, a Lambda makes thumbnails | S3 with presigned POST; thumbnails via Lambda with `sharp` layer |  |
| Real-time | **Both** – API Gateway WebSocket pushes to the browser, with polling fallback | API Gateway WebSocket API + Lambda, connection IDs in DynamoDB, progress pushed from the Step Function via `PostToConnection`; SPA fallback to polling | Most infrastructure-heavy realtime of the five |
| Email | **Server** | Resend (keep constant) or SES; document both |  |
| Integrations | **Server** | `googleapis`, `@slack/web-api` in Lambda; tokens encrypted with KMS before storage; webhooks via SQS consumer with backoff via visibility timeout and delivery log in Postgres |  |
| Public API | **Server** | Same Hono app, `/api/v1`, API keys hashed; rate limiting with API Gateway usage plans *or* a token bucket in DynamoDB (document which and why); idempotency keys in DynamoDB with TTL | Scalar docs page from ts-rest-generated OpenAPI |
| UI kit | **Client** | Tailwind v4 + shadcn/ui, TanStack Table |  |
| Forms | **Both** – React Hook Form in the browser; the ts-rest contract validates on the server | React Hook Form + Zod; schemas shared through ts-rest contract |  |
| i18n | **Client** | `i18next` + ICU |  |
| Testing | Build/Ops | Vitest for packages; Hono integration tests against Testcontainers Postgres and LocalStack (SQS, S3, DynamoDB); Step Functions Local for the import state machine; Playwright against a per-PR SST stage | Scored: how much of AWS can be tested locally with fidelity |
| Observability | **Both** – ADOT and Pino on Lambda, Sentry in the browser | AWS Lambda OTel layer (ADOT) → X-Ray and the OTel collector; CloudWatch structured logs via Pino with Lambda request ID; Sentry for browser and Lambda | Trace must cross SQS and Step Functions (propagate context in message attributes) |
| Deployment | Build/Ops | SST v3 (Ion, Pulumi-based): `sst deploy --stage pr-123` from GitHub Actions with OIDC role; stage removal on PR close |  |
| IaC | Build/Ops | Everything in `sst.config.ts` (Lambda, API GW, SQS, Step Functions, S3, CloudFront, Cognito, Aurora, RDS Proxy, DynamoDB, EventBridge, WebSocket API) | Scored: lines of IaC vs other stacks |
| Local dev | Build/Ops | `sst dev` (Live Lambda: functions run locally against real dev-stage AWS resources); Docker Compose for Postgres, mail catcher, mock IdP, mock Google/Slack, OTel | Local dev requires an AWS account; record onboarding time |

## Monorepo layout

```
apps/
  api/                    # Hono app + Lambda handlers (http, sqs consumers, step function tasks, websocket)
  web/                    # React + Vite SPA
packages/
  domain-*/               # pure logic, identical split to stacks 1 and 3
  db/                     # Drizzle schema, migrations, org-scoped client, RLS policies
  auth/                   # Cognito token verification, session cookie, withOrg()
  contracts/              # ts-rest contract, Zod schemas, OpenAPI
  jobs/                   # typed SQS message schemas, Step Function input/output types
  ui/
  email/
  i18n/
  config/
infra/
  sst.config.ts
  stacks/                 # one file per concern: database.ts, auth.ts, api.ts, jobs.ts, web.ts
tooling/
  seed/
  e2e/
```

## Points of attention (expected findings)

- **Most IaC and most services** (expect 12+ AWS services). Measure onboarding time for a developer who has never used SST.
- **Aurora resume latency** from zero ACU; may force a minimum capacity in production and therefore a floor cost.
- **Lambda cold starts** with Drizzle + `pg` + `googleapis`; check the 1 s budget, consider `esbuild` bundling and provisioned concurrency.
- **Local fidelity.** LocalStack and Step Functions Local lag behind AWS; count the tests that only pass against real AWS.
- **WebSocket API** is the most complex realtime path; evaluate whether polling would have been the pragmatic choice.
- **Cognito's social login and account linking** are known to be awkward (e.g. GitHub requires an OIDC shim). Record the workaround.
- **Cost** at the two scales, including the fixed costs (RDS Proxy, NAT if Lambda runs in a VPC).
- **Exit cost is low** at the code level (Hono runs anywhere) but high at the infra level; document both.
