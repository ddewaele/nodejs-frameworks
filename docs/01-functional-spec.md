# TeamSpend – Functional Specification

**Status:** Draft v0.1 – 2026-10-10
**Scope:** Technology agnostic. Every implementation of the reference app must satisfy this document in full. Technology choices live in `docs/stacks/`.

---

## 1. Purpose

TeamSpend is a team expense tracker. It exists as a *reference application* whose only purpose is to be implemented several times on different technology stacks so those stacks can be compared honestly.

The domain was chosen because it naturally exercises the concerns we want to benchmark:

| Concern | Where it shows up in TeamSpend |
|---|---|
| Authentication (social login) | Sign in with Google and GitHub |
| Authorization (roles, row-level) | Organisations, roles, "members see their own expenses, approvers see their team's" |
| Third-party integrations | Google Sheets sync, Slack notifications, outbound webhooks |
| Asynchronous processing | Bank statement CSV import, receipt processing, nightly budget recalculation |
| File handling | Receipt upload (image/PDF), thumbnails |
| Real-time | Import progress, approval notifications |
| Persistence | 10+ related entities, aggregations, pagination, migrations |
| Public API | REST API with API keys, OpenAPI, webhooks |
| Responsive design | Dense tables on desktop, card lists and camera capture on mobile |
| Modularity | Nine bounded contexts with explicit dependencies |
| i18n | Currencies, timezones, two UI languages |

A TODO app has one entity and no side effects. TeamSpend has money, teams, time, files, and external systems.

---

## 2. Glossary

| Term | Definition |
|---|---|
| **Organisation (org)** | A tenant. All business data belongs to exactly one organisation. |
| **Member** | A user who belongs to an organisation with a role. |
| **Role** | One of `owner`, `admin`, `approver`, `member`. |
| **Expense** | A single claimable cost (amount, currency, date, category, merchant, receipt). |
| **Report** | Optional grouping of expenses submitted together (e.g. "Berlin trip"). |
| **Category** | Org-defined label with an optional budget (Travel, Meals, Software…). |
| **Budget** | Monthly spending limit per category per org. |
| **Receipt** | A file (image or PDF) attached to an expense. |
| **Import** | An asynchronous job that turns a CSV file into draft expenses. |
| **Integration** | A connection to an external system (Google Sheets, Slack, webhook endpoint). |
| **API key** | Credential for machine access to the public API, scoped to one org. |
| **Audit event** | Immutable record of who changed what, when. |

---

## 3. Actors

| Actor | Description |
|---|---|
| **Visitor** | Unauthenticated. Can view landing page, sign in, accept an invitation. |
| **Member** | Creates and submits own expenses, uploads receipts, imports CSVs for themselves. |
| **Approver** | Everything a member can do, plus approve/reject expenses of members in the org. |
| **Admin** | Everything an approver can do, plus manage categories, budgets, members, integrations, API keys. |
| **Owner** | Everything an admin can do, plus delete the org, transfer ownership, manage billing details. Exactly one per org. |
| **API client** | Machine actor authenticated with an API key. Acts with the permissions assigned to the key. |
| **System** | Background jobs and schedulers. |

A user can belong to several organisations with different roles in each.

---

## 4. Bounded contexts

```
┌──────────────┐    ┌───────────────┐    ┌──────────────┐
│  Identity &  │───▶│ Organisations │◀───│    Audit     │
│   Access     │    │ & Membership  │    │              │
└──────────────┘    └───────┬───────┘    └──────▲───────┘
                            │                   │
        ┌───────────────────┼───────────────────┼─────────────┐
        ▼                   ▼                   │             ▼
┌──────────────┐    ┌──────────────┐    ┌──────┴───────┐  ┌──────────────┐
│   Expenses   │◀───│   Approvals  │    │ Notifications│  │ Integrations │
│  (+Receipts) │    │              │───▶│              │◀─│  & Public API│
└──────▲───────┘    └──────────────┘    └──────────────┘  └──────▲───────┘
       │                                                         │
┌──────┴───────┐    ┌──────────────┐                             │
│   Imports    │    │   Budgets &  │─────────────────────────────┘
│              │    │   Reporting  │
└──────────────┘    └──────────────┘
```

| Context | Responsibility | Depends on |
|---|---|---|
| **Identity & Access** | Sign-in, sessions, social providers, account linking, sign-out everywhere | – |
| **Organisations & Membership** | Orgs, invitations, roles, org switching | Identity |
| **Expenses & Receipts** | CRUD of expenses, categories, receipt files, search and filtering | Organisations |
| **Approvals** | Submission workflow, approve/reject, reimbursement marking | Expenses, Notifications |
| **Imports** | CSV upload, validation, async conversion into draft expenses, progress reporting | Expenses |
| **Budgets & Reporting** | Budgets per category, monthly aggregates, charts, CSV/PDF export | Expenses |
| **Integrations & Public API** | Google Sheets sync, Slack, outbound webhooks, API keys, REST API | Expenses, Approvals, Organisations |
| **Notifications** | Email and in-app notifications, user preferences | Identity |
| **Audit** | Immutable audit log for every state change in the org | all |

Each context must be a separately identifiable module in the codebase (package, folder, or library) with an explicit public interface. Cross-context calls go through that interface, never through another context's database tables directly.

---

## 5. Domain model

### 5.1 Entities

**User**
- id, email (unique), displayName, avatarUrl, locale (`en` | `nl`), timezone (IANA), createdAt
- Linked identities: list of (provider, providerAccountId)

**Organisation**
- id, name, slug (unique), baseCurrency (ISO 4217), createdAt, deletedAt (soft delete)

**Membership**
- userId, orgId, role, joinedAt
- Unique on (userId, orgId)

**Invitation**
- id, orgId, email, role, token (hashed), invitedByUserId, expiresAt, acceptedAt, status

**Category**
- id, orgId, name, colour, isArchived
- Unique on (orgId, name)

**Budget**
- id, orgId, categoryId, month (YYYY-MM), amountMinor (integer, org base currency)
- Unique on (categoryId, month)

**Expense**
- id, orgId, ownerUserId, categoryId, reportId (nullable)
- amountMinor (integer), currency (ISO 4217), amountBaseMinor (converted to org base currency at creation), fxRate
- merchant, description, expenseDate (date, no time), status, submittedAt, decidedAt, decidedByUserId, decisionNote, reimbursedAt
- source (`manual` | `import` | `api`), importJobId (nullable), externalRef (nullable, unique per org when set)
- createdAt, updatedAt, deletedAt (soft delete)

**Receipt**
- id, expenseId, storageKey, fileName, mimeType, sizeBytes, thumbnailKey (nullable), uploadedAt, processingStatus

**Report**
- id, orgId, ownerUserId, title, createdAt

**ImportJob**
- id, orgId, requestedByUserId, fileName, storageKey, status, totalRows, processedRows, createdRows, skippedRows, errorRows, startedAt, finishedAt, failureReason
- ImportRowError: jobId, rowNumber, field, message

**Integration**
- id, orgId, type (`google_sheets` | `slack` | `webhook`), config (JSON, encrypted where secret), status, lastSyncAt, lastError, createdByUserId

**ApiKey**
- id, orgId, name, keyHash, prefix (first 8 chars for display), scopes[], createdByUserId, lastUsedAt, expiresAt, revokedAt

**Notification**
- id, userId, type, payload, readAt, createdAt

**AuditEvent**
- id, orgId, actorType (`user` | `apikey` | `system`), actorId, action, entityType, entityId, before (JSON), after (JSON), ip, userAgent, createdAt

### 5.2 Invariants

- All money is stored as integer minor units. Never floating point.
- Every expense has exactly one `amountBaseMinor` in the org base currency, fixed at creation; later FX changes do not alter history.
- An org has exactly one owner at all times.
- An expense can only be edited by its owner while in `draft` or `rejected`.
- Approvers cannot approve their own expenses.
- Receipts are immutable once uploaded; replace means delete + upload.
- Audit events are append-only. No update or delete path exists.
- Soft-deleted records never appear in lists or aggregates.
- `externalRef` makes imports and API writes idempotent per org.

### 5.3 Lifecycles

**Expense**

```
draft ──submit──▶ submitted ──approve──▶ approved ──markReimbursed──▶ reimbursed
  ▲                   │
  │                   └──reject──▶ rejected ──edit──▶ draft
  └──────────────────────────────────────────────┘
draft/rejected ──delete──▶ (soft deleted)
submitted ──withdraw (owner)──▶ draft
```

**ImportJob**

```
queued ──▶ validating ──▶ processing ──▶ completed
                │              │
                └──▶ failed    └──▶ cancelled (user) / failed (system)
```

**Invitation**

```
pending ──accept──▶ accepted
   │
   ├──revoke──▶ revoked
   └──(time)──▶ expired
```

---

## 6. Functional requirements

Format: `FR-<context>-<nn>` – user story – acceptance criteria. All are mandatory unless marked *optional*.

### 6.1 Identity & Access (IAM)

**FR-IAM-01 Social sign-in.** As a visitor I can sign in with Google or GitHub.
- First sign-in creates a user with email, name, avatar from the provider.
- Same email from a second provider links to the existing user after an explicit confirmation step.
- Sessions survive a browser restart for 30 days; idle timeout 7 days.

**FR-IAM-02 Sign out everywhere.** As a user I can revoke all my sessions from the profile page.

**FR-IAM-03 Profile.** As a user I can set display name, locale, and timezone.

**FR-IAM-04 Account deletion.** As a user I can delete my account. Expenses I own are anonymised (owner replaced with a tombstone user), not deleted, so org history stays intact. If I am the sole owner of an org I must transfer ownership or delete the org first.

### 6.2 Organisations & Membership (ORG)

**FR-ORG-01 Create org.** A signed-in user can create an organisation with a name and base currency. Creator becomes owner. Default categories are seeded (Travel, Meals, Accommodation, Software, Office, Other).

**FR-ORG-02 Invite.** Admins invite by email with a role. Invitation email contains a single-use link valid 7 days. Accepting while signed out leads through sign-in and back.

**FR-ORG-03 Manage members.** Admins can change roles and remove members. Owner role can only be transferred by the owner. Removing a member keeps their expenses.

**FR-ORG-04 Switch org.** Users in multiple orgs switch via a menu; the active org is part of the URL (`/o/{slug}/...`), not hidden session state.

**FR-ORG-05 Delete org.** Owner can delete the org after typing its name. Data is soft-deleted and purged after 30 days by a scheduled job.

### 6.3 Expenses & Receipts (EXP)

**FR-EXP-01 Create expense.** Members create an expense with amount, currency, date, category, merchant, optional description, optional receipt. Amount in a non-base currency is converted using the ECB reference rate for the expense date (rates cached locally; fallback to latest known rate with a visible warning).

**FR-EXP-02 Edit / delete.** Owner can edit or delete while `draft` or `rejected`.

**FR-EXP-03 List and filter.** Expense list supports filtering by status, category, owner (approvers+), date range, amount range, and free-text search on merchant/description. Sorting on date, amount, status. Cursor-based pagination, 50 per page. Filters live in the URL so lists are shareable.

**FR-EXP-04 Receipt upload.** Upload JPEG, PNG, HEIC, PDF up to 10 MB. Upload goes directly from the browser to object storage via a short-lived signed URL; the API never proxies file bytes. After upload a background task generates a 400px thumbnail for images and the first page of PDFs.

**FR-EXP-05 Mobile capture.** On mobile the receipt field offers the camera directly.

**FR-EXP-06 Reports (grouping).** Members can group expenses into a report and submit the report as a whole. *Optional.*

**FR-EXP-07 Categories.** Admins create, rename, recolour, archive categories. Archived categories remain on historical expenses but cannot be chosen for new ones.

### 6.4 Approvals (APR)

**FR-APR-01 Submit.** Owner submits a draft; status becomes `submitted`; approvers in the org get an in-app and email notification (batched: at most one email per approver per 15 minutes).

**FR-APR-02 Approve / reject.** Approvers see a queue of submitted expenses with receipt preview. Reject requires a note. Decision is recorded with actor and timestamp. Owner is notified.

**FR-APR-03 Bulk decide.** Approvers can approve several expenses at once.

**FR-APR-04 Mark reimbursed.** Admins mark approved expenses as reimbursed, individually or in bulk, with a date.

**FR-APR-05 Withdraw.** Owner can withdraw a submitted expense back to draft as long as no decision was made.

### 6.5 Imports (IMP)

**FR-IMP-01 Upload CSV.** Members upload a CSV (up to 50 MB, up to 100 000 rows) of bank or card transactions. The file goes directly to object storage; an import job is created and queued. The UI returns immediately.

**FR-IMP-02 Column mapping.** After upload, the user maps CSV columns to date, amount, currency, merchant, description, external reference. Mapping can be saved per org as a named preset. Date and number formats are configurable (e.g. `dd/MM/yyyy`, `1.234,56`).

**FR-IMP-03 Validation phase.** The job first validates every row. If more than 5 % of rows are invalid the job fails before creating anything, with the first 100 errors shown.

**FR-IMP-04 Processing phase.** Valid rows become `draft` expenses owned by the requester, with `source = import`. Rows whose `externalRef` already exists in the org are skipped, not duplicated. Processing is chunked (e.g. 500 rows per unit of work) so a crash mid-way can resume without duplicates.

**FR-IMP-05 Progress.** The user sees live progress (processed/total, created, skipped, errors) without refreshing. If real-time transport is unavailable the UI falls back to polling every 3 seconds.

**FR-IMP-06 Cancel.** The requester can cancel a running job. Already-created expenses remain.

**FR-IMP-07 Result.** Finished jobs show a summary and a downloadable error report CSV. Jobs and their files are retained 30 days.

**FR-IMP-08 Performance target.** A 100 000-row file completes within 5 minutes on the stack's default production tier.

### 6.6 Budgets & Reporting (RPT)

**FR-RPT-01 Budgets.** Admins set a monthly budget per category. Budgets can be copied from the previous month.

**FR-RPT-02 Dashboard.** Every member sees for the current month: total spent (approved + submitted), spend per category vs budget, top 5 merchants, and their own pending/approved amounts. Approvers and admins see org-wide numbers; members see only their own.

**FR-RPT-03 Charts.** Spend per category (bar), spend over time for the last 12 months (line), budget utilisation (progress). Charts must be keyboard accessible and have a data table alternative.

**FR-RPT-04 Export.** Admins export filtered expenses as CSV and a monthly summary as PDF. Exports over 10 000 rows run as a background job and are delivered via a notification with a download link.

**FR-RPT-05 Nightly recalculation.** A scheduled job recomputes per-category monthly aggregates at 02:00 org-local time and flags categories over budget (notification to admins).

### 6.7 Integrations & Public API (INT)

**FR-INT-01 Google Sheets sync.** An admin connects a Google account (OAuth, Sheets scope) and picks or creates a spreadsheet. Every approved expense is appended as a row within 60 seconds. Reimbursement updates the row. Disconnecting stops syncing; data already written stays.

**FR-INT-02 Slack notifications.** An admin connects a Slack workspace (OAuth) and chooses a channel. Submissions, approvals, rejections post a message with amount, merchant, owner, and a deep link.

**FR-INT-03 Outbound webhooks.** Admins register HTTPS endpoints for events: `expense.submitted`, `expense.approved`, `expense.rejected`, `expense.reimbursed`, `import.completed`. Deliveries are signed (HMAC-SHA256 over body, timestamp header), retried with exponential backoff up to 8 times over 24 hours, and visible in a delivery log with request/response bodies.

**FR-INT-04 API keys.** Admins create API keys with scopes (`expenses:read`, `expenses:write`, `reports:read`). The full key is shown once. Keys can be revoked and have an optional expiry.

**FR-INT-05 Public REST API.** Versioned under `/api/v1`, documented with OpenAPI 3.1 and a hosted interactive doc page. Endpoints: list/create/get/update expenses, list categories, get monthly summary, trigger an import from a URL. Cursor pagination, consistent error envelope (`{ error: { code, message, details[] } }`), `Idempotency-Key` header honoured on POST for 24 hours.

**FR-INT-06 Rate limiting.** 600 requests per minute per API key, 60 per minute per IP for unauthenticated routes. Responses carry `RateLimit-*` headers.

**FR-INT-07 Integration health.** Each integration shows last success, last error, and a "test" button.

### 6.8 Notifications (NTF)

**FR-NTF-01 In-app.** Bell icon with unread count; list with mark as read.

**FR-NTF-02 Email.** Transactional email for invitations, submissions (batched), decisions, import completion, over-budget alerts, export ready. Templates localised in `en` and `nl`.

**FR-NTF-03 Preferences.** Users toggle each email type per org.

### 6.9 Audit (AUD)

**FR-AUD-01 Record.** Every create/update/delete/state transition on org data writes an audit event with before/after snapshots. API key and system actions are attributed accordingly.

**FR-AUD-02 View.** Admins browse the audit log filtered by actor, entity, action, and date. Entries are read-only.

**FR-AUD-03 Export.** Admins export the audit log as CSV for a date range.

---

## 7. Non-functional requirements

### 7.1 Security

- OWASP ASVS Level 2 as the target.
- All org-scoped queries must enforce tenant isolation at a single, auditable place (middleware, repository base, or database policy). A test must prove that user A cannot read org B's data by ID.
- Sessions in HttpOnly, Secure, SameSite=Lax cookies. CSRF protection on all state-changing browser requests.
- Security headers: CSP (no `unsafe-inline` scripts), HSTS, X-Content-Type-Options, Referrer-Policy, Permissions-Policy.
- Secrets never in the repository. Integration tokens encrypted at rest with a key outside the database.
- API keys stored hashed. Invitation tokens stored hashed.
- Input validation on every boundary (HTTP, job payloads, CSV rows, webhook payloads) with the same schema definitions used by the UI.
- Dependency vulnerability scanning in CI; build fails on high/critical.
- Upload validation by magic bytes, not extension.

### 7.2 Performance budgets

| Metric | Target |
|---|---|
| LCP, p75, dashboard on mobile 4G | ≤ 2.5 s |
| INP, p75 | ≤ 200 ms |
| Initial JS for dashboard route | ≤ 250 kB gzipped |
| API list endpoint, p95, 5 000 expenses in org | ≤ 300 ms |
| Cold start of API (if serverless) | ≤ 1 s |
| 100 000-row import | ≤ 5 min |
| Receipt thumbnail available | ≤ 30 s after upload |

### 7.3 Availability and data

- Database backups with point-in-time recovery of at least 7 days.
- Object storage versioning or soft delete for receipts.
- Idempotent jobs: any job can be re-run safely.
- Graceful degradation: if the job system is down, uploads still succeed and jobs run later.

### 7.4 Observability

- Structured JSON logs with a correlation ID that flows from browser request → API → job → outbound call.
- Distributed traces (OpenTelemetry) spanning HTTP handler, database queries, queue publish/consume, outbound HTTP.
- Metrics: request rate/latency/error per route, job duration and failure count, queue depth, webhook delivery success rate.
- Error tracking with source maps and user/org context (PII-minimised).
- `/healthz` (liveness) and `/readyz` (checks DB and queue) endpoints.

### 7.5 Accessibility

- WCAG 2.2 AA. Full keyboard operation of forms, tables, dialogs, charts.
- Automated axe checks in component tests and e2e, plus a manual screen-reader pass of the three core flows (create expense, approve, import).

### 7.6 Internationalisation

- UI languages: English and Dutch. Language from user profile, fallback to browser.
- All dates shown in the user's timezone; expense dates are calendar dates without timezone.
- Currency formatting per locale (`€1.234,56` vs `€1,234.56`).
- No string concatenation for translated text; ICU message format or equivalent for plurals.

### 7.7 Responsive design

- Breakpoints: ≤ 640 px (phone), ≤ 1024 px (tablet), > 1024 px (desktop).
- Phone: bottom navigation, card lists instead of tables, full-screen forms, camera capture.
- Desktop: sidebar navigation, dense data table with column visibility and sticky header.
- No horizontal scrolling at 320 px width.
- Dark mode following system preference. *Optional.*

### 7.8 Data protection

- GDPR: user can export their data (JSON) and delete their account (FR-IAM-04).
- Retention: import files 30 days, audit log 2 years, soft-deleted orgs 30 days.
- Email addresses and names are the only PII; never logged in plain text.

---

## 8. Screens

| # | Screen | Primary actor |
|---|---|---|
| S1 | Landing / sign-in | Visitor |
| S2 | Accept invitation | Visitor / user |
| S3 | Org switcher / create org | User |
| S4 | Dashboard (budgets, charts, my pending) | Member |
| S5 | Expense list (filters, bulk actions) | Member / approver |
| S6 | Expense detail / edit (receipt viewer) | Member |
| S7 | New expense (desktop form, mobile flow with camera) | Member |
| S8 | Approval queue | Approver |
| S9 | Imports: upload, mapping, progress, history, error report | Member |
| S10 | Settings: profile, notification preferences, sessions | User |
| S11 | Org settings: members, invitations, categories, budgets | Admin |
| S12 | Integrations: Google Sheets, Slack, webhooks (with delivery log) | Admin |
| S13 | API keys and API docs link | Admin |
| S14 | Audit log | Admin |
| S15 | Notifications panel | User |

Every list screen has defined empty, loading, error, and "no results for these filters" states.

---

## 9. Seed and benchmark data

Every implementation ships a seed command producing the same deterministic dataset so measurements are comparable:

- 3 organisations (EUR, USD, GBP base currency)
- 25 users spread across orgs, with one user in all three
- 6 default + 4 custom categories per org, budgets for the last 12 months
- 5 000 expenses per org across 14 months and all statuses, 30 % with receipts
- CSV fixtures: `import-1k.csv`, `import-10k.csv`, `import-100k.csv`, `import-invalid-10pct.csv`, `import-duplicates.csv`, each in two date/number formats
- 1 Google Sheets, 1 Slack, 2 webhook integrations per org (webhook targets pointing at a local echo server)

---

## 10. Out of scope

- Billing / subscriptions for TeamSpend itself
- Multi-level approval chains, per-category approvers
- OCR of receipts (may be added as an optional stretch goal to test AI integration)
- Mobile native apps
- SSO via SAML / enterprise IdPs
- Platform-level super-admin UI
