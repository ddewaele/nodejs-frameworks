# Evaluation Criteria and Definition of Done

Companion to `01-functional-spec.md`. This document defines **what every implementation must deliver beyond the functional requirements** (so the comparison is fair) and **how each implementation is scored**.

---

## 1. Definition of Done per implementation

An implementation is "done" when every box below is ticked. The checklist is deliberately long: half the value of the benchmark is finding out how much friction each stack adds to the non-feature work.

### 1.1 Functional
- [ ] Every mandatory `FR-*` in the functional spec passes its acceptance criteria
- [ ] Seed command produces the reference dataset (§9 of the spec)
- [ ] All 15 screens exist with empty / loading / error states

### 1.2 Code structure
- [ ] Monorepo with one root install and the command contract of §1.8 (`pnpm bootstrap`, `dev`, `check`, `test`, `verify`, ...), spelled identically in all five stacks
- [ ] Each bounded context is a separate package or library with an explicit public API (index/barrel) and a documented dependency direction
- [ ] Dependency rule enforced by tooling (lint rule, module-boundary rule, or package visibility), not convention
- [ ] Shared validation schemas used by UI, API, jobs, and public API
- [ ] No `any` in application code; `strict` TypeScript everywhere; no `@ts-ignore` without a linked issue

### 1.3 Testing (see §3 for the full pyramid)
- [ ] Unit tests for domain logic (state machines, money/FX, CSV parsing, tenant guard)
- [ ] Component tests for the five most complex UI components
- [ ] Integration tests for every API route and every job against a **real database**
- [ ] Contract tests of the public API against the OpenAPI document
- [ ] End-to-end tests (Playwright) for the eight golden paths listed in §3.5
- [ ] Accessibility checks (axe) inside component and e2e tests
- [ ] Tenant isolation test proving cross-org access by ID fails
- [ ] A load test script for the list endpoint and the import flow
- [ ] Coverage reported; threshold ≥ 80 % lines on domain packages

### 1.4 Quality gates in CI
- [ ] Lint, format check, typecheck, unit + integration tests, build, e2e on every PR
- [ ] Dependency vulnerability scan; fail on high/critical
- [ ] Secret scanning
- [ ] Bundle-size check against the budget
- [ ] Lighthouse CI (or equivalent) against the performance budget
- [ ] Preview environment per PR with its own database branch or isolated schema
- [ ] Pipeline total time recorded (it is one of the benchmark numbers)

### 1.5 Operations
- [ ] One-command local setup: `pnpm bootstrap` once, then `pnpm dev` (§1.8), including local or branched database, object storage emulator, queue, mail catcher and the shared mock identity provider
- [ ] Database migrations versioned, applied in CI, rollback documented
- [ ] Structured logging, tracing, metrics, error tracking wired and demonstrated with a screenshot of one import traced end to end
- [ ] `/healthz` and `/readyz`
- [ ] Infrastructure as code, or the hosting platform's declarative config, committed
- [ ] Documented cost estimate for 10 orgs / 100 users / 50k expenses per month and for 10× that
- [ ] Backup and point-in-time recovery verified once and documented
- [ ] Runbook: what to do when the queue backs up, when an integration fails, when a migration fails

### 1.6 Documentation
- [ ] `README.md`: what, how to run, how to test, how to deploy, in under five minutes of reading, and containing the quick start, commands table and services table required by §1.8
- [ ] Architecture overview with a C4 context and container diagram
- [ ] Architecture Decision Records (ADRs) for every non-obvious choice, in `docs/adr/`
- [ ] Generated API reference (OpenAPI → hosted docs page)
- [ ] Storybook (or equivalent) for shared UI components
- [ ] `CONTRIBUTING.md` with branching, commit convention, review rules
- [ ] `AGENTS.md` / `CLAUDE.md` so AI coding assistants can navigate the repo; this is itself a measured criterion (§2, "AI-assisted development")
- [ ] Changelog generated from conventional commits or changesets

### 1.7 Security review
- [ ] Threat model (one page, STRIDE per bounded context is enough)
- [ ] Security headers verified with an automated check
- [ ] Manual pass through OWASP ASVS L2 checklist with findings logged

### 1.8 Command contract

Every implementation answers the same commands, run from the implementation's root, spelled the same way. How a command is implemented differs per stack (that difference is the point of the benchmark); that it exists and what it promises does not. A new developer, or an AI agent, should never have to read a `package.json` to find out how to start, test or reset a stack.

| Command | Promise | Needs Docker / services? |
|---|---|---|
| `pnpm bootstrap` | **Once per clone, safe to repeat.** Install dependencies, start local services, apply migrations, load the seed dataset. After it, `pnpm dev` works | starts them |
| `pnpm dev` | **The one command for daily work.** Starts everything needed to use the app in a browser, in one terminal: the app, its API or functions, workers and the mock identity provider. Prints the URLs and the sign-in personas. Ctrl+C stops what it started; Docker services keep running | yes, assumes `bootstrap` ran |
| `pnpm infra:up` / `pnpm infra:down` | Start / stop the local services: database, object storage emulator, mail catcher, queue |  |
| `pnpm seed` | Reset the data to the reference dataset from `shared-fixtures`, verified against its manifest. Idempotent | database, storage |
| `pnpm db:migrate` | Developer workflow: create and apply a migration (or push the schema) | database |
| `pnpm db:deploy` | Apply committed migrations, the way CI and production do | database |
| `pnpm typecheck` · `pnpm lint` | Whole repo, including module-boundary rules | no |
| `pnpm format` · `pnpm format:check` | Write / verify formatting | no |
| `pnpm test` | Unit and component tests only. Fast enough for an agent loop (target: under 30 s) | **no** |
| `pnpm test:integration` | Integration tests against a real database, storage emulator and mocks | yes |
| `pnpm build` | Production build of every deployable | no |
| `pnpm check` | `format:check`, `typecheck`, `lint`, `test`, `build`. The fast gate before every commit | **no** |
| `pnpm e2e` | The shared Playwright specs. **A one-shot:** starts what it needs (reusing what is already running), runs the specs, stops what it started, exits with the result | starts them |
| `pnpm verify` | Everything from a clean state: services up, migrate, seed, `check`, `test:integration`, `e2e`. What CI runs, and the definition of "milestone passes" | starts them |

Later milestones add, under the same rules: `pnpm load` (k6), `pnpm bundle:size`, `pnpm deploy:preview`, `pnpm deploy:prod`, `pnpm docs` (Storybook and API reference).

Rules:

1. **Never delete a command because the stack has no such concept.** Map it to the nearest equivalent and say so in the README (`db:migrate` on Convex is a schema push, `infra:up` on Cloudflare is `wrangler dev` with local bindings). If it truly does nothing, it prints why and exits 0.
2. **Do not name a script after a pnpm built-in.** `pnpm setup`, `pnpm deploy`, `pnpm init` and `pnpm install` run pnpm's own command, not the script. This is why the contract says `bootstrap` and `deploy:preview`.
3. **`check` and `test` need no running services.** That keeps the pre-commit gate and agent loops fast and lets CI run them without Docker. Anything that touches a database is `test:integration`.
4. **`dev` prints a banner**: app URL, API URL, mail catcher URL, and which personas to sign in as. Nobody should have to remember a port.
5. **`bootstrap` and `dev` are measured** (dimension 17): time from clone to a signed-in browser following only the README, and time from `pnpm dev` to the first successful page load.
6. **The shared pieces are fixed across stacks**: the mock identity provider (4400), the webhook target (4401), Mailpit (SMTP 1125, UI 8125) and the dataset. The app port and the database port are stack-specific and listed in the README.
7. **Extra commands are allowed** (a stack may need `pnpm sst:diff`), but they come after the contract in the README and never replace one of its commands.

What each stack typically puts behind the two commands that differ most:

| Stack | `bootstrap` also does | `dev` starts |
|---|---|---|
| 1 React Router / Vercel | Postgres (local or Neon branch), Inngest dev server config | React Router dev server, Inngest dev server, mock IdP |
| 2 Nx / NestJS | Postgres, Mailpit, S3 emulator, Prisma migrate + generate | mock IdP, NestJS API, Vite SPA (later: worker, Redis) |
| 3 Cloudflare | local D1 and R2 state, `wrangler d1 migrations apply --local` | `wrangler dev` (Worker, Queues, Durable Objects, local bindings), Vite SPA, mock IdP |
| 4 TanStack Start / Convex | Convex dev deployment or local backend, Clerk test keys | `convex dev`, TanStack Start dev server, mock IdP |
| 5 AWS / SST | LocalStack, Step Functions Local, Postgres | `sst dev` or local Hono server against LocalStack, Vite SPA, mock IdP |

A README that follows the contract starts like this (stack 2 is the reference example in [`impl-2-nx-nestjs/README.md`](../impl-2-nx-nestjs/README.md)):

````md
## Quick start

```sh
nvm use          # Node 24
pnpm bootstrap   # once: install, services, migrate, seed
pnpm dev         # app on http://localhost:4200
```

Sign in as user:alice (owner), user:bob (approver) or user:carol (member).

## Commands <- the table above, with a "Maps to" column for this stack

## Services and ports <- every local URL and port, and what owns it

## Troubleshooting <- port clashes, stale containers, how to reset everything
````


---

## 2. Scoring matrix

Score each row 1–5 (5 is best) with a one-line justification and, where possible, a number. Keep the justification; the number without the reason is useless six months later.

| # | Dimension | What is measured | How |
|---|---|---|---|
| 1 | **Authentication** | Effort to add social login, account linking, session revocation; how much is library vs hand-rolled | Lines of code, days, number of security-relevant decisions left to the developer |
| 2 | **Authorization & multi-tenancy** | How hard it is to enforce org scoping everywhere; can a developer forget it? | Count of places that must be touched per new entity; result of tenant-isolation test; whether enforcement is centralised |
| 3 | **Persistence / ORM** | Schema definition, migrations, typed queries, aggregations, transactions, connection handling under serverless concurrency | Developer notes, p95 of list endpoint, connection errors under load test |
| 4 | **Async processing** | Queue, chunking, retries, idempotency, cancellation, scheduling | 100k-row import time, behaviour when worker is killed mid-job, lines of infra config |
| 5 | **Real-time** | Progress and notifications pushed to the browser | Works on the hosting platform? Latency? Fallback needed? |
| 6 | **File handling** | Signed uploads, thumbnails, storage emulation locally | Effort and local-dev story |
| 7 | **Integrations** | OAuth to Google and Slack, outbound webhooks with retries, token storage | Effort; how webhooks delivery log was built |
| 8 | **Public API** | OpenAPI generation, type sharing, versioning, rate limiting, idempotency keys | Is the OpenAPI document generated from code or hand-written? Drift test |
| 9 | **Type safety across boundaries** | UI ↔ API ↔ jobs ↔ DB without codegen drift | Can a schema change break the build everywhere it should? |
| 10 | **Forms & validation** | Shared schemas, server errors mapped to fields, optimistic updates | Developer notes, bugs found in e2e |
| 11 | **Responsive & accessibility** | Mobile flows, camera, axe results, keyboard-only pass | axe violations count, manual pass findings |
| 12 | **i18n** | Two languages, currency/date formatting, ICU plurals | Effort; any hard-coded strings found by grep |
| 13 | **Testing experience** | Speed of unit/integration/e2e, ease of DB isolation per test, flakiness | Suite durations, flaky-test count over 20 CI runs |
| 14 | **Observability** | Trace continuity browser→API→job→outbound; log correlation | Screenshot of one end-to-end trace; effort |
| 15 | **Performance** | Core Web Vitals, bundle size, cold start, API latency | Numbers from Lighthouse CI and k6 |
| 16 | **Deployment & infra** | IaC, preview envs, rollback, vendor lock-in | Time from merge to live, steps to leave the platform |
| 17 | **Local developer experience** | Cold start of dev server, HMR, typecheck time, monorepo caching, generators | Measured seconds; time from clone to a signed-in browser following only the README (`pnpm bootstrap`, `pnpm dev`, §1.8) |
| 18 | **Modularity** | Boundaries enforced by tooling, package graph clarity | Dependency graph image; number of violations blocked by tooling during development |
| 19 | **Documentation** | Quality of generated docs, ADRs, Storybook | Reviewer judgement |
| 20 | **AI-assisted development** | How well coding agents work in the repo: conventions discoverable, tests fast enough for agent loops, AGENTS.md | Run the same three feature tasks with the same agent on each repo; count iterations and review comments |
| 21 | **Security posture** | ASVS findings, headers, secret handling, upload validation | Findings count by severity |
| 22 | **Ecosystem & longevity** | Release cadence, breaking changes in last 24 months, LTS, bus factor, single-vendor risk | Research notes |
| 23 | **Cost** | Monthly cost at the two reference scales | Estimate from pricing pages plus measured usage |
| 24 | **Total effort** | Person-days to reach Definition of Done | Time tracking |

Weight the rows per audience before summing. A startup weights 17, 20, 24 heavily; an enterprise team weights 2, 18, 21, 22.

---

## 3. Testing pyramid (mandatory shape)

### 3.1 Unit
- Pure domain logic: expense state machine, money arithmetic and FX, CSV parsing and column mapping, budget aggregation, webhook signature, rate-limit algorithm.
- No database, no network, no framework. Runs in under 10 s for the whole suite.

### 3.2 Component
- UI components rendered in isolation (Testing Library or equivalent) with accessibility assertions.
- Minimum set: expense form, expense table/card list, column-mapping step, approval queue row, import progress panel.
- Visual regression on Storybook stories. *Optional but scored.*

### 3.3 Integration
- Every API route and every job handler executed against a real database (Testcontainers, database branch, or in-process engine, whichever the stack supports). Each test gets an isolated schema or transaction.
- External HTTP (Google, Slack, webhook targets, FX rates) replaced by a local mock server with recorded fixtures; the mock asserts outgoing requests.
- Email captured by a local SMTP catcher and asserted.

### 3.4 Contract
- Public API responses validated against the OpenAPI document in CI.
- A consumer-side test suite (plain `fetch` + schema validation) that a third party could run.

### 3.5 End-to-end (Playwright)
Golden paths, run against a deployed preview environment with the seed dataset:

1. Sign in with Google (mocked IdP), create org, invite member, member accepts
2. Create expense with receipt from desktop
3. Create expense with camera capture on a mobile viewport
4. Submit, approver rejects with note, owner edits and resubmits, approver approves
5. Upload 10k-row CSV, map columns, watch progress to completion, review errors
6. Connect Google Sheets (mock), approve an expense, verify row appended
7. Create API key, call public API from a test client, verify rate-limit headers
8. Admin views audit log for the above and exports CSV

Plus: keyboard-only navigation of path 2 and 4, and axe scan on every page visited.

### 3.6 Non-functional tests
- Load test (k6 or similar): list endpoint at 50 RPS for 5 minutes; import flow with three concurrent 100k imports.
- Chaos: kill the worker mid-import; expect resume without duplicates.
- Security: automated header check, dependency audit, a ZAP baseline scan against the preview environment. *ZAP optional.*

---

## 4. Measurement protocol

To make numbers comparable:

- Same machine for local measurements (document CPU, RAM, Node version).
- Same seed data, same CSV fixtures.
- Same CI provider and runner size.
- Each timing measured three times; report the median.
- Deploy to the stack's "default" production tier; document the tier and its price.
- Keep a `BENCHMARK.md` in each implementation with the raw numbers and the date.

---

## 5. Things explicitly deferred

Listed so nobody wonders whether they were forgotten:

- Feature flags (would be a good addition; low differentiation between stacks)
- Product analytics and cookie consent
- Payments (Stripe) – high effort, low differentiation
- Offline / PWA
- AI features (receipt OCR, auto-categorisation) – candidate for a second round once the five baselines exist
