# Milestone 9: Integrations

[All milestones](../04-milestones.md) · previous: [M8](m08-budgets-dashboard-reporting.md) · next: [M10](m10-public-api.md)

| | |
|---|---|
| Size | L |
| Depends on | M5, M7: Durable delivery, notifications and the integration events |
| Status | Not started on any stack |

## Goal

Talking to the outside world reliably: OAuth, durable retries, secrets at rest.

## In scope
- FR-INT-01 Google Sheets: admin connects with OAuth, picks or creates a spreadsheet; every approved expense is appended within 60 seconds; reimbursement updates the row; disconnect stops syncing and keeps what was written.
- FR-INT-02 Slack: OAuth, choose a channel; submissions, approvals and rejections post amount, merchant, owner and a deep link.
- FR-INT-03 outbound webhooks: HTTPS endpoints for `expense.submitted`, `.approved`, `.rejected`, `.reimbursed`, `import.completed`; HMAC-SHA256 signed over timestamp and body; up to 8 retries over 24 hours with exponential backoff; delivery log with request and response bodies.
- FR-INT-07 integration health: last success, last error, a test button.
- Section 7.1: integration tokens encrypted at rest with a key outside the database; webhook payloads validated with the shared schemas.
- S12 (integrations with the delivery log).

## Out of scope

API keys and the public API (M10).

## New shared assets

`shared-fixtures/mocks/google-sheets` and `mocks/slack` (OAuth, the used API calls, failure and latency modes, inspectable state); the webhook-target mock exists; a shared spec for golden path 6; a token-encryption check that scans the database for plaintext tokens.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **OAuth flows** against the Google and Slack mocks, including a denied consent and a revoked token.
- **Sheets row format** (columns and order) and what an update to a reimbursed expense changes.
- **Slack message:** fields and the deep link format.
- **Webhook contract:** headers and signature as in [03 §3.2](../03-shared-fixtures-and-benchmark.md) (`X-TeamSpend-Signature: sha256=HMAC(timestamp.body)`), event names, payload shape, and the **retry schedule**: eight attempts, exponential backoff, over 24 hours.
- **Delivery log fields:** attempt, time, status, duration, request and response bodies (truncated at a documented size).

## Done means

Golden path 6 passes. A failing webhook target is retried on the documented schedule (clock-controlled in tests) and the log shows each attempt. Killing the delivery worker loses no event. The database contains no plaintext integration token.

## Numbers to record

Time from approval to row (p50 and max); retry mechanism and its configuration; where secrets live and how the key is supplied.

## Where the stacks will differ

Which Google and Slack SDKs run on the runtime (stack 3 is likely REST only); durable delivery primitives (queues versus workflows versus scheduled functions).
