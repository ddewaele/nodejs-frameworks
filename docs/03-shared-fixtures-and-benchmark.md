# Shared Fixtures and Benchmark Harness

Everything that must be **identical across the five implementations** lives outside them, in two top-level folders: `shared-fixtures/` (inputs and test doubles) and `benchmark/` (measurement scripts and result collection). Implementations consume these; they never copy or modify them.

```
shared-fixtures/
  dataset/                # canonical seed dataset as JSON + the generator that produced it
  csv/                    # CSV import fixtures
  mocks/                  # mock servers for every external system
    oidc/                 # Google- and GitHub-shaped identity providers
    google-sheets/
    slack/
    webhook-target/
    fx-rates/
  compose/                # docker-compose.yml wiring mocks + off-the-shelf services
  api-consumer-tests/     # black-box test suite for the public API (spec §FR-INT-05)
benchmark/
  k6/                     # load test scripts
  lighthouse/             # Lighthouse CI config and budgets
  e2e-shared/             # Playwright page-object contract + golden-path specs
  results/                # one BENCHMARK.md per implementation, generated from results.json
```

All code here is TypeScript on Node 24 with pnpm, Hono for the mock servers, and Vitest for their own tests. It is a monorepo of its own.

---

## 1. Canonical dataset (`shared-fixtures/dataset`)

### 1.1 Principle

The dataset is **generated once, committed as JSON, and never regenerated** unless the spec changes. Each implementation has its own `seed` command that reads these JSON files and writes them to its own store. Implementations must not generate their own random data, because then timings and e2e assertions would differ.

Generation is deterministic anyway (seeded PRNG, seed `20261010`), so regeneration is reproducible when needed.

### 1.2 Files

| File | Rows | Notes |
|---|---|---|
| `users.json` | 25 | id, email, displayName, avatarUrl, locale, timezone, identities[] |
| `organisations.json` | 3 | id, name, slug, baseCurrency |
| `memberships.json` | 29 | userId, orgId, role |
| `invitations.json` | 6 | 2 pending, 2 expired, 1 accepted, 1 revoked |
| `categories.json` | 30 | 10 per org (6 default + 4 custom), 1 archived per org |
| `budgets.json` | 324 | per org × 9 non-archived categories × 12 months (2025-11 … 2026-10, current month included) |
| `expenses.json` | 15 000 | 5 000 per org, 14 months, all statuses, sources manual/import/api |
| `receipts.json` | 4 500 | 30 % of expenses; references files in `receipts/` |
| `receipts/` | 40 files | real JPEG, PNG, HEIC, PDF samples reused across receipts via `fileKey` |
| `reports.json` | 45 | optional grouping (FR-EXP-06) |
| `import-jobs.json` | 9 | 3 per org: completed, failed, cancelled, with row errors |
| `integrations.json` | 12 | per org: 1 Google Sheets, 1 Slack, 2 webhook (one healthy, one failing) |
| `api-keys.json` | 6 | 2 per org: one full scope, one read-only; plaintext key in `api-keys.secrets.json` for tests |
| `notifications.json` | 300 | mix of read/unread |
| `audit-events.json` | 40 980 | one event per expense state transition (create, submit, decide, reimburse) plus org, membership, invitation, category, budget, integration, API key, report and import events; derived from the records, so consistent by construction |
| `invitations.secrets.json` | 6 | plaintext invitation tokens for tests (stored hashed in `invitations.json`) |
| `manifest.json` | – | seed value, generator version, row counts, checksums of every file and every receipt sample |

### 1.3 Stable identities

- Every id is a UUID v5 derived from a fixed namespace and a readable key, e.g. `user:alice`, `org:acme`, `expense:acme:00042`. Tests reference entities by these keys, not by magic UUIDs.
- Named personas used by every e2e test:

| Key | Role(s) | Purpose |
|---|---|---|
| `user:alice` | owner of Acme | admin flows, org deletion |
| `user:bob` | approver in Acme | approval queue |
| `user:carol` | member in Acme | create/submit/import |
| `user:dave` | member in Acme, admin in Globex, owner in Initech | org switching, mixed roles |
| `user:erin` | no memberships | invitation acceptance |

- Organisations: `org:acme` (EUR), `org:globex` (USD), `org:initech` (GBP).

### 1.4 Distribution rules (for the generator, documented so numbers make sense)

- Expense dates: uniform over the 14 months ending at a **fixed "now"** of `2026-10-20T12:00:00Z` (window start `2025-08-20`). Implementations must seed with the same fixed now; the dashboard "current month" is therefore October 2026, and it contains 20 days of expenses. (An earlier draft used 2026-10-01, which left the current month empty.)
- Status mix per org: 15 % draft, 10 % submitted, 55 % approved, 10 % rejected, 10 % reimbursed.
- Amounts: log-normal, median 42.00 in org currency, 2 % above 1 000.00, none above 10 000.00.
- Currencies: 80 % org base currency, 20 % spread over EUR/USD/GBP/CHF/JPY (JPY tests zero-decimal currencies).
- 25 % of expenses have `externalRef`, used by the duplicate-import fixtures.
- Audit events are generated from the expense state histories so the audit log is internally consistent.

### 1.5 Validation

`pnpm dataset:verify` checks referential integrity, invariants from spec §5.2 (one owner per org, no approver approving own expense, money as integers), and the checksums in `manifest.json`. Each implementation's seed command is expected to run this verifier against its own store afterwards and report the same counts.

---

## 2. CSV import fixtures (`shared-fixtures/csv`)

Two formats, because the spec requires configurable date and number formats:

| Format | Separator | Date | Number | Encoding | Header |
|---|---|---|---|---|---|
| `A` | `,` | `yyyy-MM-dd` | `1234.56` | UTF-8 | `date,amount,currency,merchant,description,reference` |
| `B` | `;` | `dd/MM/yyyy` | `1.234,56` | UTF-8 with BOM | `Datum;Bedrag;Valuta;Handelaar;Omschrijving;Referentie` |

| File | Rows | Purpose |
|---|---|---|
| `import-1k-{A,B}.csv` | 1 000 | functional tests |
| `import-10k-{A,B}.csv` | 10 000 | e2e golden path 5 |
| `import-100k-{A,B}.csv` | 100 000 | performance target FR-IMP-08 (≈ 9 MB) |
| `import-invalid-3pct-A.csv` | 10 000 | 3 % invalid rows: must complete with errors |
| `import-invalid-10pct-A.csv` | 10 000 | 10 % invalid: must fail in validation phase (FR-IMP-03) |
| `import-duplicates-A.csv` | 2 000 | 500 references already present in `expenses.json` for `org:acme`, 200 duplicated within the file |
| `import-edge-cases-A.csv` | 50 | negative amounts, zero, JPY, quoted commas, newlines in description, 300-char merchant, leap day, future date |
| `import-wrong-encoding-B.csv` | 100 | Latin-1 encoded; must produce a clear error, not mojibake |
| `import-oversize.csv` | – | 51 MB; must be rejected before upload completes |

Invalid rows are of five kinds, evenly mixed: unparseable date, unparseable amount, unknown currency, missing merchant, amount over 10 000 000.00. `expected/` holds, for every file, the expected summary (`created`, `skipped`, `errors`) and the expected error list, so every implementation asserts against the same outcome.

---

## 3. Mock servers (`shared-fixtures/mocks`)

Every mock is a small Hono app on Node with the same conventions:

- `GET /__inspect/requests` returns every request received (method, path, headers, body, timestamp) since last reset.
- `DELETE /__inspect/reset` clears state.
- `POST /__inspect/config` sets failure modes (see each mock).
- `GET /__health`.
- Runs via `pnpm start --port N` for Playwright and as a Docker image via `compose/`.

### 3.1 OIDC / OAuth2 identity providers (`mocks/oidc`)

Replaces Google and GitHub in e2e and local dev for the stacks that own their auth (1, 3) and as a fake upstream for the managed IdPs where their dev tooling allows it (Auth0, Clerk, Cognito all support a custom OIDC connection).

- Google-shaped: OIDC discovery, JWKS, authorization code + PKCE, `id_token` with `email`, `email_verified`, `name`, `picture`.
- GitHub-shaped: OAuth2 authorization code, `/login/oauth/access_token`, `/user`, `/user/emails`.
- Test users: the 25 dataset users (which include `user:erin`) plus two users that are not in the dataset, `user:newcomer` and `user:unverified`, so first-sign-in and unverified-email flows can be tested; the login page is a form with a user dropdown and a "deny" button so consent-denied flows can be tested.
- Config: `{ "denyNext": true }` (the next authorization is denied, one shot), `{ "emailVerified": false }`, `{ "latencyMs": 3000 }`.
- The two providers share one port: `/google/*` (issuer `http://localhost:4400/google`) and `/github/*`. GitHub's `/user` returns `email: null`, like a private account, so clients have to call `/user/emails`.

### 3.2 Google Sheets (`mocks/google-sheets`)

Subset of Sheets API v4 plus the OAuth token endpoint:

- `POST /v4/spreadsheets` (create), `GET /v4/spreadsheets/{id}`, `GET /v4/spreadsheets/{id}/values/{range}`, `POST /v4/spreadsheets/{id}/values/{range}:append`, `PUT /v4/spreadsheets/{id}/values/{range}`.
- `POST /token` for refresh-token exchange; access tokens expire after 60 s so refresh logic gets exercised.
- Config: `{ "failAppendTimes": 2 }`, `{ "quotaExceeded": true }` (429 with Google's error shape), `{ "revokeToken": true }`.

### 3.3 Slack (`mocks/slack`)

- `POST /api/oauth.v2.access`, `GET /api/conversations.list`, `POST /api/chat.postMessage`, `POST /api/auth.test`.
- Returns Slack's `{ ok: false, error }` envelope on failure.
- Config: `{ "rateLimitNext": true }` (429 with `Retry-After`), `{ "channelNotFound": true }`.

### 3.4 Webhook target (`mocks/webhook-target`)

- Accepts `POST /hook/{name}` for any name; verifies the HMAC signature header when `POST /__inspect/config { "secret": "..." }` has been set and records whether it was valid.
- Config per name: `{ "failTimes": 3, "status": 503 }`, `{ "timeoutMs": 35000 }`, `{ "redirectTo": "..." }`.
- Signature scheme (this document defines it; FR-INT-03 only says "HMAC-SHA256 over body, timestamp header"): headers `X-TeamSpend-Timestamp: <unix seconds>` and `X-TeamSpend-Signature: sha256=<hex>`, where the HMAC input is `"<timestamp>.<raw body>"`.
- Config shape: `{ "secret": "..." }` globally, or `{ "hook": "<name>", "failTimes": 3, "status": 503 }`, `{ "hook": "<name>", "timeoutMs": 35000 }`, `{ "hook": "<name>", "redirectTo": "..." }` per hook name.
- This is how webhook retry and backoff (FR-INT-03) are asserted identically everywhere.

### 3.5 FX rates (`mocks/fx-rates`)

Serves a frozen copy of the ECB daily XML and the 90-day history as of the fixed "now". Also supports `{ "unavailable": true }` to test the fallback-to-last-known-rate warning in FR-EXP-01.

### 3.6 Off-the-shelf services (`compose/docker-compose.yml`)

| Service | Image | Used for |
|---|---|---|
| Mailpit | `axllent/mailpit` | SMTP catcher with REST API for email assertions; Resend is pointed at it via an SMTP-compatible shim or the implementation's "transport" abstraction |
| OTel collector + Grafana + Tempo + Loki + Prometheus | official images | Local traces/logs/metrics; the trace screenshot required by the Definition of Done is taken here |
| Postgres 17 | `postgres` | Only for stacks that run integration tests against a local Postgres (2, 5); stacks with branching use their provider |
| Redis | `redis` | Stack 2 (BullMQ) and any stack using Upstash Ratelimit locally |
| LocalStack | `localstack/localstack` | Stack 5 only |

One `docker compose --profile <stack> up` brings up exactly what a given stack needs.

---

## 4. Public API consumer tests (`shared-fixtures/api-consumer-tests`)

A black-box Vitest suite that only knows the base URL and the API keys from `api-keys.secrets.json`. It is the contract test from the evaluation document §3.4 and runs against every implementation's preview environment:

- CRUD on expenses, pagination cursors, filtering, error envelope shape, `Idempotency-Key` replay, scope enforcement (read-only key gets 403 on write), revoked and expired keys, rate-limit headers and 429 behaviour, OpenAPI document fetch and validation of every response against it.
- Tenant isolation: key of `org:acme` requesting an `org:globex` expense id gets 404, not 403 (no existence leak).

Any implementation that fails this suite is not "done", regardless of its own tests.

---

## 5. Benchmark harness (`benchmark/`)

### 5.1 Load tests (`benchmark/k6`)

| Script | Scenario | Pass criteria |
|---|---|---|
| `list-expenses.js` | 50 RPS for 5 min against `/api/v1/expenses` with mixed filters, `org:acme` | p95 ≤ 300 ms, error rate < 0.1 % |
| `dashboard.js` | 20 RPS on the dashboard page (SSR stacks) or its data calls (SPA stacks) | p95 ≤ 500 ms |
| `import-concurrent.js` | Upload `import-100k-A.csv` three times concurrently as three users, poll until completion | all three ≤ 5 min, zero duplicates |
| `cold-start.js` | After 15 min idle, one request; repeated 10 times | p50 ≤ 1 s (serverless stacks); recorded for the container stack |

### 5.2 Web performance (`benchmark/lighthouse`)

Lighthouse CI config with the budgets from spec §7.2, run against the seeded preview on five URLs (sign-in, dashboard, expense list, new expense on mobile, import progress) in mobile emulation. Results written as JSON to `results/`.

### 5.3 Shared e2e (`benchmark/e2e-shared`)

The eight golden paths from the evaluation document are written **once** as Playwright specs against a page-object interface (`TeamSpendApp`) with methods like `signInAs('user:carol')`, `createExpense({...})`, `approvalQueue().approve(id)`. Each implementation provides its own page-object implementation (selectors and URLs differ), the specs do not change. This keeps e2e coverage identical and stops implementations from quietly skipping a path.

### 5.4 Chaos (`benchmark/chaos`)

`kill-worker-mid-import.sh` per stack: starts a 100k import, waits for 30 % progress, kills or scales the job runner to zero, restores it, and asserts the final counts match `csv/expected/`.

### 5.5 Results (`benchmark/results`)

`collect.ts` gathers k6 summaries, Lighthouse JSON, e2e durations, CI pipeline time, bundle size, dev-server start time, and the manual scoring sheet into `results/<stack>/results.json`, then renders `BENCHMARK.md` from a template so the five reports have the same shape. The manual rows of the scoring matrix (evaluation §2) are filled in `scores.yaml` next to it, with the one-line justification mandatory.

---

## 6. Build order

1. `dataset/` generator and verifier, commit the JSON.
2. `csv/` generator and `expected/` outcomes (derived from the dataset, so it comes second).
3. `mocks/oidc` and `mocks/webhook-target` (needed by the first implementation on day one), then Sheets, Slack, FX.
4. `compose/`.
5. `api-consumer-tests/` and `e2e-shared/` page-object interface; these can be written against the spec before any implementation exists.
6. `benchmark/k6` and `lighthouse` configs.
7. `results/collect.ts` and the template.
