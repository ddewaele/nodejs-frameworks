# Milestone 7: Notifications

[All milestones](../04-milestones.md) · previous: [M6](m06-csv-imports.md) · next: [M8](m08-budgets-dashboard-reporting.md)

| | |
|---|---|
| Size | M |
| Depends on | M5, M6: Scheduling for batching, the import-completed event |
| Status | Not started on any stack |

## Goal

Fan-out from domain events to in-app and email, with batching and preferences. Needs M5 for scheduling and M6 for the import-complete event.

## In scope
- FR-NTF-01 bell with unread count and mark as read; FR-NTF-02 transactional email for invitations, submissions (batched: at most one email per approver per 15 minutes), decisions, import completion, over-budget alerts (wired in M8), export ready (wired in M8); FR-NTF-03 per-type, per-org email preferences.
- FR-APR-01 and 02 notifications: approvers on submit, the owner on decision.
- The browser receives new notifications without refreshing (the real-time transport from M6, or polling).
- Email templates in English only here; Dutch comes with M11. Resend plus React Email, with Mailpit as the local catcher.
- S15 (notifications panel), notification preferences in S10.

## Out of scope

Slack and webhooks (M9), Dutch templates (M11).

## New shared assets

Shared specs that read Mailpit and the in-app list for the same event; a clock control for the 15-minute batching test.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Notification types** and their payload fields: one table shared by the in-app item and the email.
- **Email subjects and the one link rule:** each email contains exactly one link to `{baseURL}/o/{slug}/...`, like invitations.
- **Batching clock:** a documented test hook to advance the 15-minute window.
- **Bell and preferences test ids**, and the preference keys (one per email type per org).

## Done means

Five submissions within 15 minutes produce one email per approver. A preference switched off stops that email, not the in-app item. Decisions notify the owner. Email content is built from the same event as the in-app item (no drift).

## Numbers to record

Latency from event to bell update; lines of notification plumbing; how batching state is stored.

## Where the stacks will differ

Email rendering on the edge runtime (stack 3), batching without a long-lived process (serverless stacks), Convex components (stack 4).
