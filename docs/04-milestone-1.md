# Milestone 1 – the vertical slice

Every stack reaches this checkpoint **before anyone goes deep**. It is small enough to finish in days, broad enough to touch every layer, and identical across stacks, so the first honest comparison happens while changing a stack choice is still cheap.

## 1. What is in

| Layer exercised | Requirement |
|---|---|
| Authentication | FR-IAM-01 with **Google only**, through `shared-fixtures/mocks/oidc`. First sign-in creates the user. A verified email that already belongs to a user (every dataset persona) is linked silently; the explicit confirmation step of FR-IAM-01 comes with GitHub. No GitHub, no profile page |
| Authorization | Roles `owner` / `member` / `approver` enforced server-side. Approval queue only for approver+. No self-approval (§5.2) |
| Tenancy | Org in the URL (FR-ORG-04). Tenant isolation enforced in one auditable place (spec §7.1) and proven by test |
| Organisations | FR-ORG-01 create org with default categories. FR-ORG-02 invite by email and accept through a single-use link; mail goes to Mailpit |
| Persistence | Users, orgs, memberships, invitations, categories, expenses, receipts, audit events, with migrations, and the **seed command loading the committed dataset** |
| File upload | FR-EXP-04 minus thumbnails: browser uploads straight to object storage with a short-lived signed URL; JPEG, PNG, HEIC, PDF up to 10 MB; magic-byte validation |
| Expenses | FR-EXP-01 in the org's base currency only. Draft, then submit (FR-APR-01 without notifications) |
| Approvals | FR-APR-02 for a single expense: approve. Rejecting is a stretch for M1 (the note is required when it exists) |
| Audit | FR-AUD-01 *writes* an event for every state change above. There is no viewer yet; an integration test reads the table |
| Module layout | The context boundaries from spec §4 exist for what is built: identity, organisations, expenses, approvals, audit, with explicit public interfaces |
| Quality gates | Strict TypeScript, lint, typecheck, unit + integration tests against a real DB, and the four shared Playwright specs, all runnable from one root command |

## 2. What is out (on purpose)

Imports, budgets and dashboard, reports, integrations and webhooks, public API and API keys, notifications beyond the invitation email, i18n (English only), mobile layout and camera capture, thumbnails and any background job, non-base currencies and FX, rate limiting, observability beyond structured logs and `/healthz`, preview environments, deployment. Each of them is a later milestone, in roughly that order of risk.

## 3. Contracts every stack must honour

These exist so the shared Playwright specs (`benchmark/e2e-shared`) run unchanged.

- **Routes**: `/` (sign-in), `/orgs/new`, `/o/{slug}`, `/o/{slug}/expenses/new`, `/o/{slug}/expenses/{id}`, `/o/{slug}/approvals`, `/o/{slug}/settings/members`, `/invitations/{token}`.
- **Ids**: the `{id}` in an expense URL is the UUID. Seeded expenses therefore keep the dataset's deterministic ids.
- **Slug**: lower-case, hyphenated name (`Hooli` becomes `hooli`).
- **Not found = no access**: a foreign org, a foreign expense, and an id that does not exist render the same not-found page. Never a "forbidden" page.
- **Invitation email**: contains exactly one link, to `{baseURL}/invitations/{token}`; tokens are stored hashed. The link works once.
- **Mail**: SMTP to `localhost:1125` (Mailpit). **Identity provider**: the stack's Google/OIDC config points at `http://localhost:4400/google`, client id `teamspend`.
- **Seed**: `pnpm seed` (or the documented equivalent) loads `shared-fixtures/dataset/data` and puts receipt files in object storage. The adapter's `resetToSeed()` calls it.
- **Adapter**: `e2e/adapter.ts` in the implementation default-exports an `Adapter` (see `benchmark/e2e-shared/src/contract.ts`). Selectors and URLs live there and nowhere else.

## 4. Done means

1. `pnpm verify` ([02 §1.8](02-evaluation-and-definition-of-done.md#18-command-contract)) green from a clean checkout: `check`, integration tests against a real database, and the shared e2e specs.
2. `pnpm e2e` green for all four shared specs (it sets `TEAMSPEND_ADAPTER` itself).
3. Tenant isolation proven twice: shared spec `04`, and an API-layer integration test in the implementation.
4. `shared-fixtures` `dataset:verify` passes, and the implementation's seed reproduces the same row counts.
5. `BENCHMARK.md` has the M1 rows below filled in.

## 5. Numbers to record at M1

Fill these into the implementation's `BENCHMARK.md` the day M1 passes.

| Metric | How |
|---|---|
| Wall-clock effort to M1 | Hours from first commit to done, split into setup, auth, persistence, upload, UI |
| Cold install, cold build, dev server start | From a clean clone, with warm and cold package cache |
| Files and lines touched to add one field to Expense, end to end | Count them for real: add `reference` (nullable text) |
| Test runtime | Unit, integration, e2e separately |
| Seed time | The full dataset (15 000 expenses, 40 980 audit events) |
| Production bundle, dashboard-equivalent route | gzipped JS of the expense-create route |
| Friction log | One line per time a doc, tool or error cost more than 30 minutes |

## 6. The decision gate

When all five stacks have passed (or been abandoned), compare them in one sitting before continuing. Stop and reconsider a stack if any of these is true:

- M1 took more than twice the median of the other stacks.
- A spec contract above cannot be satisfied without a workaround that would repeat in every later feature.
- Tenant isolation cannot be enforced in a single place on that stack.

Changing a stack choice after M1 is cheap. After M3 it is not.
