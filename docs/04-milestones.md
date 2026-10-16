# Milestones

The big picture. The whole functional spec is cut into slices that every stack builds in the same order. This document holds what is true of all of them: the order and why, the overview table, the rules every milestone follows, where each requirement lands, the decision gates and the dependencies. Each milestone has its own document in [`milestones/`](milestones/) with its scope, contracts, definition of done and numbers to record.

Why slices and not "build everything": a stack comparison is only fair if all five stacks have done the same work at the same moment. After each milestone the numbers can be compared, and a stack that is clearly failing shows it early.

## 1. How the order was chosen

1. **Risk first, not feature size.** The stacks differ most in async work, real-time, integrations and operations. Those come as early as their dependencies allow.
2. **Every milestone is a vertical slice.** UI, API, persistence, tests and shared Playwright specs, not "all the backend first".
3. **Nothing is built twice.** A milestone only needs what earlier ones left behind. Notifications come before the features that notify; background jobs come before imports.
4. **Each milestone is small enough to compare.** Relative size is given as S, M or L (S: a few days of work, M: about a week, L: one to two weeks, for one developer on a familiar stack). It is a planning aid, not a measurement.

## 2. Overview

| # | Milestone | Size | What a user can do afterwards | Stack differences it exposes |
|---|---|---|---|---|
| M0 | [Foundations](milestones/m00-foundations.md) | done | Nothing yet: the spec, the dataset, the mock IdP and webhook target, the page-object contract | n/a |
| M1 | [Vertical slice](milestones/m01-vertical-slice.md) | L | Sign in, create an org, invite, create an expense with a receipt, submit, approve | Auth, tenancy, ORM, upload, module layout |
| M2 | [Expense lifecycle](milestones/m02-expense-lifecycle.md) | M | Edit, delete, withdraw, reject and resubmit, bulk decide, reimburse, filter and page the list, manage categories | Forms, lists, URL state, state machine |
| M3 | [Multi-currency](milestones/m03-multi-currency.md) | S | Enter an expense in any currency, see the converted amount | External HTTP, caching, scheduled refresh |
| M4 | [Identity, members and audit](milestones/m04-identity-members-audit.md) | M | GitHub login with linking, profile, sessions, member management, audit viewer, GDPR export and delete | Auth libraries, authorization depth, CSRF |
| M5 | [Background jobs](milestones/m05-background-jobs.md) | M | Receipt thumbnails, scheduled purges, jobs survive restarts | Queues, schedulers, image processing on the runtime |
| M6 | [CSV imports](milestones/m06-csv-imports.md) | L | Upload 100 000 rows, map columns, watch progress, download the error report | Long-running work, chunking, real-time, performance |
| M7 | [Notifications](milestones/m07-notifications.md) | M | In-app bell, emails, per-type preferences | Email, batching, push to the browser |
| M8 | [Budgets, dashboard, reporting](milestones/m08-budgets-dashboard-reporting.md) | L | Budgets, charts, exports, nightly over-budget alerts | Aggregation, charts, bundle budget, web vitals |
| M9 | [Integrations](milestones/m09-integrations.md) | L | Google Sheets sync, Slack posts, signed webhooks with a delivery log | OAuth, retries, token encryption, durable delivery |
| M10 | [Public API](milestones/m10-public-api.md) | M | API keys, REST API with OpenAPI docs, idempotency, rate limits | OpenAPI generation, type sharing, rate limiting |
| M11 | [Language, mobile, accessibility](milestones/m11-language-mobile-accessibility.md) | L | Dutch UI, phone layout with camera capture, WCAG 2.2 AA | i18n, responsive design, a11y tooling |
| M12 | [Operability and security](milestones/m12-operability-security.md) | M | Traces, metrics, error tracking, backups, security headers, threat model | Observability across hops, security posture |
| M13 | [Delivery and evaluation](milestones/m13-delivery-evaluation.md) | L | CI/CD, preview environments, production deploy, load tests, cost, scores | Deployment, IaC, lock-in, total cost |

Phases, for planning: **A core** (M1 to M4), **B asynchronous work** (M5 to M7), **C product features** (M8 to M10), **D cross-cutting and delivery** (M11 to M13).

## 3. Rules that apply to every milestone

These are not repeated below.

- **Done means `pnpm verify` is green** ([02 §1.8](02-evaluation-and-definition-of-done.md#18-command-contract)) with the milestone's shared specs added to the e2e suite, plus the milestone's own "done" list.
- **Specs before code.** The page-object contract in `benchmark/e2e-shared` is extended and the new shared specs are written before any stack starts the milestone, so "create an expense" cannot drift between stacks.
- **Tenant isolation, every time.** Each new org-scoped entity gets a cross-org test by id at the API layer, and the browser-level spec covers it where the entity has a page.
- **Audit completeness.** Every new state change writes an audit event with before and after (FR-AUD-01). An integration test per milestone checks that no new write path skips it.
- **Dataset and mocks grow with the milestones.** A milestone lists the shared assets it needs; they are built before the milestone starts, in `shared-fixtures`, and verified by `dataset:verify`.
- **Numbers to record**, in each implementation's `BENCHMARK.md`: the milestone's own measurements (listed in its document), plus effort, test durations and the friction log, as defined in [M1 §5](milestones/m01-vertical-slice.md).
- **Gates** ([§6](#6-decision-gates)) compare all stacks in one sitting. A stack is not "behind" until a gate says so.

## 4. The milestone documents

- [M0: Foundations](milestones/m00-foundations.md)
- [M1: Vertical slice](milestones/m01-vertical-slice.md)
- [M2: Expense lifecycle](milestones/m02-expense-lifecycle.md)
- [M3: Multi-currency](milestones/m03-multi-currency.md)
- [M4: Identity, members and audit](milestones/m04-identity-members-audit.md)
- [M5: Background jobs](milestones/m05-background-jobs.md)
- [M6: CSV imports](milestones/m06-csv-imports.md)
- [M7: Notifications](milestones/m07-notifications.md)
- [M8: Budgets, dashboard, reporting](milestones/m08-budgets-dashboard-reporting.md)
- [M9: Integrations](milestones/m09-integrations.md)
- [M10: Public API](milestones/m10-public-api.md)
- [M11: Language, mobile, accessibility](milestones/m11-language-mobile-accessibility.md)
- [M12: Operability and security](milestones/m12-operability-security.md)
- [M13: Delivery and evaluation](milestones/m13-delivery-evaluation.md)

Each one has the same shape: size, dependencies and status; goal; in and out of scope; new shared assets; contracts to pin before starting; definition of done; numbers to record; where the stacks will differ. The scope lists cite the spec ids, and section 5 below is the cross-check that none is orphaned.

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
| G1 | M1 | Is any stack clearly the wrong shape? | The three conditions in [M1 §6](milestones/m01-vertical-slice.md) |
| G2 | M6 | Did the stack survive its first heavy asynchronous workload? | The 100k import misses 5 minutes on the default tier, or needs a workaround that every later job would repeat; the queue or scheduler cannot be run locally with fidelity; M2 to M6 took more than twice the median of the other stacks |
| G3 | M13 | Final scores | n/a: this is the evaluation |

Why G2 sits after M6: the stacks differ most in asynchronous work, real-time and function limits, and M6 is where all three bite at once. After M6 a stack change costs real work, because M7 to M10 all build on the queue, the scheduler and the real-time transport.

The milestone documents carry the same gates: [M1](milestones/m01-vertical-slice.md#6-gate-g1), [M6](milestones/m06-csv-imports.md#gate-g2), [M13](milestones/m13-delivery-evaluation.md#gate-g3).

## 7. Dependencies

| Milestone | Needs | Because |
|---|---|---|
| [M2](milestones/m02-expense-lifecycle.md) | M1 | Expenses, approvals and the page-object contract |
| [M3](milestones/m03-multi-currency.md) | M2 | The list and detail screens show the converted amount and the warning |
| [M4](milestones/m04-identity-members-audit.md) | M1 | Sessions, memberships and the audit writes already exist |
| [M5](milestones/m05-background-jobs.md) | M1 | Receipts and the upload flow |
| [M6](milestones/m06-csv-imports.md) | M2, M5 | Draft expenses to create, the queue, the scheduler, import-file retention |
| [M7](milestones/m07-notifications.md) | M5, M6 | Scheduling for batching, the import-completed event |
| [M8](milestones/m08-budgets-dashboard-reporting.md) | M3, M5, M7 | Base-currency aggregates, background export, notifications for exports and over-budget alerts |
| [M9](milestones/m09-integrations.md) | M5, M7 | Durable delivery, notifications and the integration events |
| [M10](milestones/m10-public-api.md) | M2, M6 | Expense CRUD and the list through the API, "trigger an import from a URL" |
| [M11](milestones/m11-language-mobile-accessibility.md) | M1 to M10 | Every screen and every email template exists |
| [M12](milestones/m12-operability-security.md) | M5, M6, M9 | Hops to trace: browser, API, job, outbound call |
| [M13](milestones/m13-delivery-evaluation.md) | all | Deploys and scores the finished product |

Parallel work is possible where "Needs" does not overlap: M2 and M4 after M1, M3 after M2, M5 any time after M1 (G2 still waits for M6), and M9 and M10 after their dependencies. The cheap parts of M11 to M13 (axe in component tests, bundle size logged, structured logs, CI for lint and unit tests) run from the first milestone.

## 8. Open questions

1. **FR-EXP-06 reports are optional.** Decide at the start of M2 and record it, so all five stacks do or skip it together.
2. **Dark mode is optional** (M11), same rule.
3. **Where does the gate really belong?** G2 after M6 is a recommendation. If the stacks should be compared earlier, the next candidate is after M5 (queue and scheduler only), at the cost of not yet seeing the heavy workload.
4. **Milestone sizes** are guesses until M1 has been timed on at least two stacks. Re-estimate M2 to M13 at G1 from the measured M1 effort.
