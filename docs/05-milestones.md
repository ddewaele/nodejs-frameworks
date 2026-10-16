# Milestones

The whole functional spec, cut into slices that every stack builds in the same order. [04-milestone-1.md](04-milestone-1.md) defines the first slice in full; this document defines all of them, says which requirement lands where, and fixes the order.

Why slices and not "build everything": a stack comparison is only fair if all five stacks have done the same work at the same moment. After each milestone the numbers can be compared, and a stack that is clearly failing shows it early.

## 1. How the order was chosen

1. **Risk first, not feature size.** The stacks differ most in async work, real-time, integrations and operations. Those come as early as their dependencies allow.
2. **Every milestone is a vertical slice.** UI, API, persistence, tests and shared Playwright specs, not "all the backend first".
3. **Nothing is built twice.** A milestone only needs what earlier ones left behind. Notifications come before the features that notify; background jobs come before imports.
4. **Each milestone is small enough to compare.** Relative size is given as S, M or L (S: a few days of work, M: about a week, L: one to two weeks, for one developer on a familiar stack). It is a planning aid, not a measurement.

## 2. Overview

| # | Milestone | Size | What a user can do afterwards | Stack differences it exposes |
|---|---|---|---|---|
| M0 | Foundations | done | Nothing yet: the spec, the dataset, the mock IdP and webhook target, the page-object contract | n/a |
| M1 | Vertical slice | L | Sign in, create an org, invite, create an expense with a receipt, submit, approve | Auth, tenancy, ORM, upload, module layout |
| M2 | Expense lifecycle | M | Edit, delete, withdraw, reject and resubmit, bulk decide, reimburse, filter and page the list, manage categories | Forms, lists, URL state, state machine |
| M3 | Multi-currency | S | Enter an expense in any currency, see the converted amount | External HTTP, caching, scheduled refresh |
| M4 | Identity, members and audit | M | GitHub login with linking, profile, sessions, member management, audit viewer, GDPR export and delete | Auth libraries, authorization depth, CSRF |
| M5 | Background jobs | M | Receipt thumbnails, scheduled purges, jobs survive restarts | Queues, schedulers, image processing on the runtime |
| M6 | CSV imports | L | Upload 100 000 rows, map columns, watch progress, download the error report | Long-running work, chunking, real-time, performance |
| M7 | Notifications | M | In-app bell, emails, per-type preferences | Email, batching, push to the browser |
| M8 | Budgets, dashboard, reporting | L | Budgets, charts, exports, nightly over-budget alerts | Aggregation, charts, bundle budget, web vitals |
| M9 | Integrations | L | Google Sheets sync, Slack posts, signed webhooks with a delivery log | OAuth, retries, token encryption, durable delivery |
| M10 | Public API | M | API keys, REST API with OpenAPI docs, idempotency, rate limits | OpenAPI generation, type sharing, rate limiting |
| M11 | Language, mobile, accessibility | L | Dutch UI, phone layout with camera capture, WCAG 2.2 AA | i18n, responsive design, a11y tooling |
| M12 | Operability and security | M | Traces, metrics, error tracking, backups, security headers, threat model | Observability across hops, security posture |
| M13 | Delivery and evaluation | L | CI/CD, preview environments, production deploy, load tests, cost, scores | Deployment, IaC, lock-in, total cost |

Phases, for planning: **A core** (M1 to M4), **B asynchronous work** (M5 to M7), **C product features** (M8 to M10), **D cross-cutting and delivery** (M11 to M13).

## 3. Rules that apply to every milestone

These are not repeated below.

- **Done means `pnpm verify` is green** ([02 §1.8](02-evaluation-and-definition-of-done.md#18-command-contract)) with the milestone's shared specs added to the e2e suite, plus the milestone's own "done" list.
- **Specs before code.** The page-object contract in `benchmark/e2e-shared` is extended and the new shared specs are written before any stack starts the milestone, so "create an expense" cannot drift between stacks.
- **Tenant isolation, every time.** Each new org-scoped entity gets a cross-org test by id at the API layer, and the browser-level spec covers it where the entity has a page.
- **Audit completeness.** Every new state change writes an audit event with before and after (FR-AUD-01). An integration test per milestone checks that no new write path skips it.
- **Dataset and mocks grow with the milestones.** A milestone lists the shared assets it needs; they are built before the milestone starts, in `shared-fixtures`, and verified by `dataset:verify`.
- **Numbers to record**, in each implementation's `BENCHMARK.md`: the milestone's own measurements (listed below), plus effort, test durations and the friction log, as defined in [04 §5](04-milestone-1.md).
- **Gates** ([§6](#6-decision-gates)) compare all stacks in one sitting. A stack is not "behind" until a gate says so.

## 4. The milestones

### M0. Foundations (done)

The spec, the evaluation criteria, `shared-fixtures` (deterministic dataset with checksums, OIDC and webhook-target mocks, mock kit), the shared page-object contract and its first specs, the command contract, Mailpit and Postgres in compose. Anything a later milestone needs from `shared-fixtures` is built when that milestone is next in line.

### M1. Vertical slice

Defined in [04-milestone-1.md](04-milestone-1.md). Covers: FR-IAM-01 (Google), FR-ORG-01, 02, 04, FR-EXP-01 (base currency), FR-EXP-04 (upload, no thumbnails), FR-APR-01 (no notifications), FR-APR-02 (approve; reject as stretch), FR-AUD-01 (writes), tenant isolation, module layout.
Status: stack 2 passes. Stacks 1, 3, 4, 5 not started.

### M2. Expense lifecycle

**Goal.** Finish the expense workflow so a team can use it daily without leaving the happy path. Tests forms, list screens with URL state, and the full state machine.

**In scope**
- FR-EXP-02: edit and delete (soft) while `draft` or `rejected`.
- FR-APR-02: reject with a mandatory note, shown to the owner; the owner edits and resubmits (`rejected → draft → submitted`).
- FR-APR-03: bulk approve.
- FR-APR-04: admins mark approved expenses as reimbursed, singly or in bulk, with a date.
- FR-APR-05: the owner withdraws a submitted expense back to draft while no decision exists.
- FR-EXP-03: list with filters (status, category, owner for approvers, date range, amount range, free text on merchant and description), sorting, cursor pagination at 50 per page, filters in the URL.
- FR-EXP-07: admins create, rename, recolour and archive categories; archived ones stay on history and leave the picker.
- FR-EXP-06: reports (grouping and submitting as a whole). **Optional**; decide at the start of the milestone and record the decision.
- Invariants of §5.2: a receipt is immutable once uploaded (replace is delete plus upload, both audited); soft-deleted expenses never appear in lists.
- S5 (expense list), S6 (detail and edit), S8 (queue with bulk actions), category part of S11.

**Out.** Notifications of any decision (M7), FX (M3), CSV import.

**New shared assets.** Shared spec for golden path 4 (reject with note, edit, resubmit, approve). A few soft-deleted expenses in the dataset (a known gap today).

**Done means.** Golden path 4 passes unchanged on every stack. A list of 5 000 expenses filters and pages correctly; two browsers cannot both decide the same expense. Attempting an invalid transition is rejected by the server whatever the UI shows. axe runs on the new pages in component tests.

**Record.** List endpoint p95 on the 5 000-expense org; files and lines touched to add a filter to the list; lines of code of the filter-in-URL implementation.

**Watch for.** Loader and action stacks (1, 4) versus REST stacks (2, 3, 5) on bulk actions and optimistic updates; how each stack keeps list filters in the URL.

### M3. Multi-currency

**Goal.** Money with more than one currency, using an external feed. Small on purpose: it isolates "call an external HTTP source, cache it, refresh it on a schedule".

**In scope**
- FR-EXP-01 remainder: a non-base currency amount is converted with the ECB reference rate for the expense date; `amountBaseMinor` and `fxRate` are fixed at creation (§5.2) and never recomputed.
- Rates cached locally; when the rate for a date is missing, fall back to the latest known rate and show a visible warning on the expense.
- A refresh job that pulls the ECB feed (a plain scheduled call is enough here; the real scheduler arrives in M5).
- Amount entry and display for currencies with other decimal rules where the dataset has them.

**Out.** Aggregates by currency (M8), per-locale currency formatting (M11).

**New shared assets.** `shared-fixtures/mocks/fx-rates`, serving the frozen ECB-style rates the dataset was generated with, with a failure mode (feed down, date missing).

**Done means.** An expense in USD on an EUR org stores the exact converted amount the dataset's FX model produces. Rate history survives a feed change. Feed down: expense creation still works with the warning. A property test shows no floating point in the money path.

**Record.** Where rates are cached (database, KV, memory) and what that cost; behaviour when two requests need the same missing rate at once.

**Watch for.** Edge runtimes and cache primitives (stack 3 KV versus a table), serverless cold fetch.

### M4. Identity, members and audit

**Goal.** Everything about people and accountability that is not an expense: the second login provider, linking, sessions, member management, and the audit viewer.

**In scope**
- FR-IAM-01 remainder: GitHub sign-in; same verified email from a second provider links to the existing user **after an explicit confirmation step** (replaces M1's silent link); sessions last 30 days with a 7-day idle timeout.
- FR-IAM-02: revoke all sessions. FR-IAM-03: profile with display name, locale and timezone (stored now, used by the UI in M11). FR-IAM-04: delete account with anonymisation to a tombstone user; a sole owner must transfer or delete the org first.
- FR-ORG-03: change roles, remove members, transfer ownership (owner only; exactly one owner at all times). FR-ORG-05: delete org after typing its name; soft delete now, the 30-day purge lands in M5.
- FR-AUD-02: audit viewer with filters by actor, entity, action, date. FR-AUD-03: CSV export for a date range (bounded size here; large exports are M8).
- Section 7.8: user data export as JSON.
- Section 7.1: CSRF protection on every state-changing browser request; security headers (CSP without `unsafe-inline` scripts, HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy) with an automated check.
- S10 (profile, sessions), S11 (members), S14 (audit log).

**Out.** Notification preferences (M7), language switching (M11).

**New shared assets.** OIDC mock user with the same email on both providers (the dataset already has the identities for it); shared specs for linking, session revocation and the audit viewer (golden path 8).

**Done means.** Golden path 8 passes. A CSRF test shows a cross-site POST fails. Removing a member keeps their expenses. Deleting an account leaves org history readable. The security-header check runs in `pnpm verify`.

**Record.** Lines of hand-written auth code versus library; number of security-relevant decisions left to the developer (scoring dimension 1); effort to enforce the single-owner invariant.

**Watch for.** Managed IdPs (Auth0, Clerk, Cognito, stack 4) versus library auth (Better Auth) on linking, revocation and tombstone users.

### M5. Background jobs

**Goal.** Introduce the stack's queue and scheduler with the simplest real jobs, before the heavy ones. This is the first milestone where the hosting model decides the design.

**In scope**
- FR-EXP-04 remainder: after upload a background task makes a 400px thumbnail for images and for the first page of a PDF; thumbnail available within 30 seconds; `processingStatus` reflects it.
- Scheduled jobs: purge of soft-deleted organisations after 30 days (FR-ORG-05, section 7.8), purge of import files after 30 days (used in M6), the nightly slot for later jobs.
- Section 7.3: jobs are idempotent and re-runnable; if the job system is down, uploads still succeed and the jobs run later.
- Retries with backoff and a dead-letter path; a correlation id that flows from the browser request through the job (section 7.4).
- `/readyz` also checks the queue.

**Out.** Imports (M6), notifications (M7).

**New shared assets.** A shared "kill the worker mid-job" test harness and a thumbnail checker (dimensions, content) used by every stack.

**Done means.** Thumbnails for JPEG, PNG, HEIC and PDF appear within 30 seconds. Killing the worker mid-job and restarting it produces exactly one thumbnail per receipt. A purge run is safe to repeat. Taking the queue down does not break uploads.

**Record.** Time to thumbnail (median of three); lines of queue and scheduler configuration; what image processing needed on this runtime (native library, WASM, a managed service).

**Watch for.** Stack 3: `sharp` does not run on Workers; stack 1: Inngest steps; stack 4: scheduled functions; stack 5: SQS and EventBridge. This is the first big divergence.

### M6. CSV imports at scale

**Goal.** The long-running, chunked, resumable job with live progress. The most stack-defining milestone.

**In scope**
- FR-IMP-01 to 08 in full: upload to storage (up to 50 MB, 100 000 rows), column mapping with saved presets and date and number formats, validation phase (more than 5 % invalid rows fails before creating anything, first 100 errors shown), chunked processing (500 rows per unit) that resumes without duplicates, `externalRef` idempotency, cancel, result summary with downloadable error CSV, 30-day retention, 100 000 rows within 5 minutes.
- Live progress (FR-IMP-05): the stack's real-time transport, with polling every 3 seconds as the fallback.
- S9 (upload, mapping, progress, history, error report).

**Out.** The import-completed notification and webhook (M7, M9), CSV export (M8).

**New shared assets.** `shared-fixtures/csv/` (`import-1k`, `10k`, `100k`, `invalid-10pct`, `duplicates`, each in two date and number formats) with `expected/` outcomes; a shared spec for golden path 5 on the 10k file; a harness that kills the worker at 40 % and checks no duplicates.

**Done means.** Golden path 5 passes. `import-100k.csv` completes within 5 minutes on the stack's default production tier. The invalid file fails with no expenses created. The duplicates file creates each `externalRef` once, also after a mid-job crash. Cancelling keeps the already created expenses. Progress works with real-time disabled (polling).

**Record.** 100k import duration (median of three) and the tier it ran on; rows per second; peak memory; queue and runtime limits hit; whether real-time worked on the hosting platform or fell back.

**Watch for.** Function time limits (stacks 1, 3, 5), Workflows versus Step Functions versus BullMQ flows versus Convex scheduled mutations, database write throughput (D1, Convex, Aurora).

### M7. Notifications and email

**Goal.** Fan-out from domain events to in-app and email, with batching and preferences. Needs M5 for scheduling and M6 for the import-complete event.

**In scope**
- FR-NTF-01 bell with unread count and mark as read; FR-NTF-02 transactional email for invitations, submissions (batched: at most one email per approver per 15 minutes), decisions, import completion, over-budget alerts (wired in M8), export ready (wired in M8); FR-NTF-03 per-type, per-org email preferences.
- FR-APR-01 and 02 notifications: approvers on submit, the owner on decision.
- The browser receives new notifications without refreshing (the real-time transport from M6, or polling).
- Email templates in English only here; Dutch comes with M11. Resend plus React Email, with Mailpit as the local catcher.
- S15 (notifications panel), notification preferences in S10.

**Out.** Slack and webhooks (M9), Dutch templates (M11).

**New shared assets.** Shared specs that read Mailpit and the in-app list for the same event; a clock control for the 15-minute batching test.

**Done means.** Five submissions within 15 minutes produce one email per approver. A preference switched off stops that email, not the in-app item. Decisions notify the owner. Email content is built from the same event as the in-app item (no drift).

**Record.** Latency from event to bell update; lines of notification plumbing; how batching state is stored.

**Watch for.** Email rendering on the edge runtime (stack 3), batching without a long-lived process (serverless stacks), Convex components (stack 4).

### M8. Budgets, dashboard and reporting

**Goal.** Aggregation, charts, exports and the performance budget. The first milestone where the web-vitals and bundle numbers are judged, not just recorded.

**In scope**
- FR-RPT-01 budgets per category and month, copy from the previous month. FR-RPT-02 dashboard: month total (approved plus submitted), spend per category against budget, top 5 merchants, own pending and approved amounts; members see only their own, approvers and admins see org-wide. FR-RPT-03 charts (category bars, 12-month line, budget progress), keyboard accessible with a data-table alternative.
- FR-RPT-04 exports: filtered expenses as CSV, monthly summary as PDF; above 10 000 rows it runs as a background job and is announced by a notification with a download link.
- FR-RPT-05 nightly recalculation at 02:00 org-local time of per-category monthly aggregates, flagging over-budget categories and notifying admins.
- Aggregates are computed in the org base currency from `amountBaseMinor` (M3).
- Section 7.2 budgets: LCP at p75 on mobile 4G, INP, initial JS for the dashboard route, list endpoint p95 on 5 000 expenses.
- S4 (dashboard), budget part of S11.

**Out.** Spreadsheet sync (M9), public summary endpoint (M10).

**New shared assets.** `benchmark/k6` scripts for the list and summary endpoints; `benchmark/lighthouse` config and budgets; expected dashboard numbers per org computed from the dataset.

**Done means.** Dashboard numbers equal the values computed from the dataset. Charts have working keyboard access and a table alternative. A 12 000-row export is delivered through a notification. Initial JS for the dashboard is within 250 kB gzipped; LCP and INP meet section 7.2 on the reference throttling profile.

**Record.** Lighthouse and k6 results (three runs, median); dashboard query time; bundle size by route; aggregation approach (SQL, precomputed table, Convex aggregate component) and its cost.

**Watch for.** Document stores without SQL aggregation (stack 4), SQLite concurrency (stack 3), SSR versus SPA first paint (stacks 1 and 4 versus 2, 3, 5).

### M9. Integrations

**Goal.** Talking to the outside world reliably: OAuth, durable retries, secrets at rest.

**In scope**
- FR-INT-01 Google Sheets: admin connects with OAuth, picks or creates a spreadsheet; every approved expense is appended within 60 seconds; reimbursement updates the row; disconnect stops syncing and keeps what was written.
- FR-INT-02 Slack: OAuth, choose a channel; submissions, approvals and rejections post amount, merchant, owner and a deep link.
- FR-INT-03 outbound webhooks: HTTPS endpoints for `expense.submitted`, `.approved`, `.rejected`, `.reimbursed`, `import.completed`; HMAC-SHA256 signed over timestamp and body; up to 8 retries over 24 hours with exponential backoff; delivery log with request and response bodies.
- FR-INT-07 integration health: last success, last error, a test button.
- Section 7.1: integration tokens encrypted at rest with a key outside the database; webhook payloads validated with the shared schemas.
- S12 (integrations with the delivery log).

**Out.** API keys and the public API (M10).

**New shared assets.** `shared-fixtures/mocks/google-sheets` and `mocks/slack` (OAuth, the used API calls, failure and latency modes, inspectable state); the webhook-target mock exists; a shared spec for golden path 6; a token-encryption check that scans the database for plaintext tokens.

**Done means.** Golden path 6 passes. A failing webhook target is retried on the documented schedule (clock-controlled in tests) and the log shows each attempt. Killing the delivery worker loses no event. The database contains no plaintext integration token.

**Record.** Time from approval to row (p50 and max); retry mechanism and its configuration; where secrets live and how the key is supplied.

**Watch for.** Which Google and Slack SDKs run on the runtime (stack 3 is likely REST only); durable delivery primitives (queues versus workflows versus scheduled functions).

### M10. Public API

**Goal.** A second, machine-facing API on the same data, with documentation that cannot drift.

**In scope**
- FR-INT-04 API keys with scopes `expenses:read`, `expenses:write`, `reports:read`; shown once, hashed at rest, revocable, optional expiry; actions audited as `apikey` actors.
- FR-INT-05 `/api/v1`: list, create, get and update expenses, list categories, monthly summary, trigger an import from a URL; cursor pagination, the error envelope `{ error: { code, message, details[] } }`, `Idempotency-Key` honoured on POST for 24 hours, `externalRef` idempotency (§5.2).
- OpenAPI 3.1 document and a hosted interactive docs page, with a drift test between document and behaviour.
- FR-INT-06 rate limiting: 600 requests per minute per key, 60 per minute per IP unauthenticated, `RateLimit-*` headers.
- S13 (API keys and docs link).

**Out.** Webhook management through the API.

**New shared assets.** `shared-fixtures/api-consumer-tests`: a stack-agnostic client that runs the OpenAPI contract tests and the rate-limit checks; a shared spec for golden path 7.

**Done means.** Golden path 7 passes. The consumer tests pass against the generated document. A repeated POST with the same idempotency key returns the first response. A scope violation is refused. The rate-limit headers count down and reset.

**Record.** Whether the OpenAPI document is generated or hand-written, and the drift incidents found; where rate-limit state lives; lines for the public API on top of the internal API (scoring dimension 8).

**Watch for.** Convex has no generated OpenAPI (stack 4); decorator-based generation (stack 2) versus schema-first (stacks 1, 3, 5).

### M11. Language, mobile and accessibility

**Goal.** The cross-cutting UI requirements, done once the screens exist, with the tooling each stack has for them.

**In scope**
- Section 7.6 / FR-NTF-02: English and Dutch UI from the profile locale with browser fallback; dates in the user's timezone, expense dates as calendar dates; currency formatting per locale; ICU plurals, no string concatenation; Dutch email templates.
- Section 7.7 / FR-EXP-05: phone breakpoint (bottom navigation, card lists, full-screen forms), camera capture in the receipt field, no horizontal scroll at 320 px; desktop with sidebar and a dense table (column visibility, sticky header). Dark mode is optional.
- Section 7.5: WCAG 2.2 AA with keyboard operation of forms, tables, dialogs and charts; axe on every page in e2e; a manual screen-reader pass of three core flows.
- All S1 to S15 have the empty, loading, error and "no results for these filters" states.

**Out.** Native apps, PWA and offline (deferred).

**New shared assets.** Shared spec for golden path 3 (mobile viewport with a fake camera); axe runner and a keyboard-only runner for golden paths 2 and 4; a string-extraction check that fails on hard-coded UI text.

**Done means.** Golden path 3 passes. Switching to Dutch changes every visible string, date and amount; a grep finds no untranslated string. Axe reports no serious or critical violation on any visited page. All states exist on every list screen.

**Record.** Axe violation counts; effort to add a third language (files touched); hard-coded strings found by grep; mobile LCP.

**Watch for.** SSR-aware i18n (stacks 1, 4) versus client-only (2, 3, 5); email rendering of two languages on the edge.

### M12. Operability and security

**Goal.** What running it means, beyond features. Most of it can be built earlier; this milestone finishes and proves it.

**In scope**
- Section 7.4: structured logs with a correlation id from browser through API and job to outbound calls; OpenTelemetry traces across HTTP, database, queue publish and consume, and outbound HTTP; metrics (request rate, latency and errors per route, job duration and failures, queue depth, webhook success rate); error tracking with source maps and org context; one import traced end to end, as a screenshot.
- Section 7.3: backups with point-in-time recovery of at least 7 days, **verified once** and documented; object storage versioning or soft delete for receipts.
- Section 7.1 completion: dependency vulnerability scan failing on high and critical, secret scanning, a one-page STRIDE threat model, a pass through OWASP ASVS L2 with findings logged. Section 7.8: no plain-text emails or names in logs.
- Runbooks: queue backed up, integration failing, migration failing.

**Out.** Deployment pipeline (M13).

**New shared assets.** A trace-continuity checker (does one request id appear in browser, API, job and outbound call), a log scanner for PII.

**Done means.** One import is visible as a single trace across every hop. A restore from backup is demonstrated and timed. The scanners are green in `pnpm verify`. ASVS findings are triaged by severity.

**Record.** Number of hops where trace context was lost and why; restore time; ASVS findings by severity (scoring dimension 21).

**Watch for.** Convex has no native OpenTelemetry (stack 4, record the gap); trace propagation over SQS, Step Functions and Queues.

### M13. Delivery and evaluation

**Goal.** Ship it and score it. The remaining Definition of Done items and the numbers that make the stacks comparable.

**In scope**
- Section 1.4 of the evaluation: CI on every PR (lint, format, typecheck, unit and integration tests, build, e2e); bundle-size check; Lighthouse CI; preview environment per PR with its own database branch or isolated schema; total pipeline time recorded.
- Infrastructure as code or the platform's declarative config committed; production deploy on the stack's default tier; time from merge to live; rollback documented; steps to leave the platform written down.
- Section 7.2 verification on the deployed tier: cold start of the API (serverless), 100k import, thumbnail latency, list p95, web vitals.
- Load tests (k6) for the list endpoint and the import flow.
- Documented cost for 10 orgs, 100 users, 50 000 expenses a month, and for ten times that.
- Documentation set: README, C4 diagrams, ADRs, API reference, Storybook, CONTRIBUTING, AGENTS.md or CLAUDE.md, changelog.
- Scoring: the 24-row matrix filled in with a reason and a number for every row; `results/collect.ts` gathers the `BENCHMARK.md` files.

**Out.** Anything in [01 §10](01-functional-spec.md) and [02 §5](02-evaluation-and-definition-of-done.md) (deferred).

**New shared assets.** `results/collect.ts`, the k6 and Lighthouse suites in CI form, an agent task script for dimension 20 (the same three feature tasks run on each repo).

**Done means.** All boxes of the Definition of Done (02 §1) are ticked or have a written reason. All eight golden paths pass against the deployed preview. The comparison table is complete and reviewed.

**Record.** Everything in 02 §4, with three runs and the median for each timing.

## 5. Where every requirement lands

Use this to check that nothing in the spec is orphaned. "M1 then M4" means the first part is built early and completed later.

### 5.1 Functional requirements

| Requirement | Milestone(s) |
|---|---|
| FR-IAM-01 social sign-in | M1 (Google), M4 (GitHub, linking with confirmation, session lifetimes) |
| FR-IAM-02 sign out everywhere | M4 |
| FR-IAM-03 profile | M4 (stored), M11 (used) |
| FR-IAM-04 account deletion | M4 |
| FR-ORG-01 create org | M1 |
| FR-ORG-02 invite | M1 |
| FR-ORG-03 manage members | M4 |
| FR-ORG-04 switch org | M1 |
| FR-ORG-05 delete org | M4 (soft delete), M5 (purge) |
| FR-EXP-01 create expense | M1 (base currency), M3 (FX) |
| FR-EXP-02 edit and delete | M2 |
| FR-EXP-03 list and filter | M2 |
| FR-EXP-04 receipt upload | M1 (upload), M5 (thumbnails) |
| FR-EXP-05 mobile capture | M11 |
| FR-EXP-06 reports (optional) | M2 |
| FR-EXP-07 categories | M2 |
| FR-APR-01 submit | M1 (no notification), M7 (notifications) |
| FR-APR-02 approve and reject | M1 (approve), M2 (reject, resubmit), M7 (owner notified) |
| FR-APR-03 bulk decide | M2 |
| FR-APR-04 mark reimbursed | M2 |
| FR-APR-05 withdraw | M2 |
| FR-IMP-01 to 08 | M6 (retention purge scheduled in M5) |
| FR-RPT-01 to 03 | M8 |
| FR-RPT-04 export | M8 |
| FR-RPT-05 nightly recalculation | M8 |
| FR-INT-01 Google Sheets | M9 |
| FR-INT-02 Slack | M9 |
| FR-INT-03 webhooks | M9 |
| FR-INT-04 API keys | M10 |
| FR-INT-05 public API | M10 |
| FR-INT-06 rate limiting | M10 |
| FR-INT-07 integration health | M9 |
| FR-NTF-01 in-app | M7 |
| FR-NTF-02 email | M7 (English), M11 (Dutch) |
| FR-NTF-03 preferences | M7 |
| FR-AUD-01 record | M1, checked in every milestone |
| FR-AUD-02 view | M4 |
| FR-AUD-03 export | M4 (bounded), M8 (background for large ranges) |

### 5.2 Non-functional requirements

| Requirement | Milestone(s) |
|---|---|
| 7.1 Tenant isolation in one place, with a test | M1, repeated for each new entity |
| 7.1 Cookies, upload validation by magic bytes, hashed invitation tokens | M1 |
| 7.1 CSRF, security headers | M4 |
| 7.1 Encrypted integration tokens, validated webhook payloads | M9 |
| 7.1 Hashed API keys | M10 |
| 7.1 Dependency scan, secret scan, ASVS L2 | M12 (scans wired into CI in M13) |
| 7.2 Initial JS budget | recorded from M1, enforced from M8 |
| 7.2 Import 100k in 5 minutes | M6, verified on the production tier in M13 |
| 7.2 Thumbnail within 30 seconds | M5 |
| 7.2 LCP, INP, list p95 | M8, verified on the production tier in M13 |
| 7.2 API cold start | M13 |
| 7.3 Idempotent jobs, graceful degradation | M5 |
| 7.3 Backups with PITR, storage versioning | M12 |
| 7.4 `/healthz` and `/readyz`, structured logs | M1 (queue check in M5) |
| 7.4 Correlation id across a job | M5 |
| 7.4 Traces, metrics, error tracking | M12 |
| 7.5 Accessibility | axe in component tests from M2, full WCAG pass in M11 |
| 7.6 Internationalisation | M11 |
| 7.7 Responsive design | M11 |
| 7.8 Data export and deletion | M4 |
| 7.8 Retention | M5 (purge jobs), M6 (import files) |
| 7.8 No PII in logs | M12 |

### 5.3 Screens

| Screen | Milestone(s) |
|---|---|
| S1 sign-in, S2 accept invitation, S3 org switcher and create | M1 |
| S4 dashboard | M8 |
| S5 expense list | M2 |
| S6 expense detail and edit | M1 (detail), M2 (edit) |
| S7 new expense | M1 (desktop), M11 (mobile with camera) |
| S8 approval queue | M1, M2 (bulk) |
| S9 imports | M6 |
| S10 settings: profile, preferences, sessions | M4, M7 (preferences) |
| S11 org settings: members, invitations, categories, budgets | M1 (invitations), M2 (categories), M4 (members), M8 (budgets) |
| S12 integrations | M9 |
| S13 API keys and docs | M10 |
| S14 audit log | M4 |
| S15 notifications panel | M7 |

### 5.4 The eight end-to-end golden paths ([02 §3.5](02-evaluation-and-definition-of-done.md))

| # | Path | Milestone |
|---|---|---|
| 1 | Sign in, create org, invite, accept | M1 |
| 2 | Create expense with receipt (desktop) | M1 |
| 3 | Create expense with camera capture (mobile) | M11 |
| 4 | Submit, reject with note, edit, resubmit, approve | M2 |
| 5 | 10k CSV import with progress and error review | M6 |
| 6 | Google Sheets row appended on approval | M9 |
| 7 | API key, public API call, rate-limit headers | M10 |
| 8 | Audit log view and CSV export | M4 |

## 6. Decision gates

A gate is a sitting where all stacks are compared, with the numbers recorded so far, before anyone continues. A stack is reconsidered, not automatically dropped.

| Gate | After | Question | Reconsider a stack if |
|---|---|---|---|
| G1 | M1 | Is any stack clearly the wrong shape? | The three conditions in [04 §6](04-milestone-1.md) |
| G2 | M6 | Did the stack survive its first heavy asynchronous workload? | The 100k import misses 5 minutes on the default tier, or needs a workaround that every later job would repeat; the queue or scheduler cannot be run locally with fidelity; M2 to M6 took more than twice the median of the other stacks |
| G3 | M13 | Final scores | n/a: this is the evaluation |

Why G2 sits after M6: the stacks differ most in asynchronous work, real-time and function limits, and M6 is where all three bite at once. After M6 a stack change costs real work, because M7 to M10 all build on the queue, the scheduler and the real-time transport.

**Inconsistency to resolve:** [04 §6](04-milestone-1.md) ends with "Changing a stack choice after M1 is cheap. After M3 it is not." With the milestones above, M3 is the small multi-currency slice and the sentence no longer matches the plan. Recommended replacement: "after M6".

## 7. Dependencies

| Milestone | Needs | Because |
|---|---|---|
| M2 | M1 | Expenses, approvals and the page-object contract |
| M3 | M2 | The list and detail screens show the converted amount and the warning |
| M4 | M1 | Sessions, memberships and the audit writes already exist |
| M5 | M1 | Receipts and the upload flow |
| M6 | M2, M5 | Draft expenses to create, the queue, the scheduler, import-file retention |
| M7 | M5, M6 | Scheduling for batching, the import-completed event |
| M8 | M3, M5, M7 | Base-currency aggregates, background export, notifications for exports and over-budget alerts |
| M9 | M5, M7 | Durable delivery, notifications and the integration events |
| M10 | M2, M6 | Expense CRUD and the list through the API, "trigger an import from a URL" |
| M11 | M1 to M10 | Every screen and every email template exists |
| M12 | M5, M6, M9 | Hops to trace: browser, API, job, outbound call |
| M13 | all | Deploys and scores the finished product |

Parallel work is possible where "Needs" does not overlap: M2 and M4 after M1, M3 after M2, M5 any time after M1 (G2 still waits for M6), and M9 and M10 after their dependencies. The cheap parts of M11 to M13 (axe in component tests, bundle size logged, structured logs, CI for lint and unit tests) run from the first milestone.

## 8. Open questions

1. **FR-EXP-06 reports are optional.** Decide at the start of M2 and record it, so all five stacks do or skip it together.
2. **Dark mode is optional** (M11), same rule.
3. **Where does the gate really belong?** G2 after M6 is a recommendation. If the stacks should be compared earlier, the next candidate is after M5 (queue and scheduler only), at the cost of not yet seeing the heavy workload.
4. **Milestone sizes** are guesses until M1 has been timed on at least two stacks. Re-estimate M2 to M13 at G1 from the measured M1 effort.
