# Milestone 12: Operability and security

[All milestones](../04-milestones.md) · previous: [M11](m11-language-mobile-accessibility.md) · next: [M13](m13-delivery-evaluation.md)

| | |
|---|---|
| Size | M |
| Depends on | M5, M6, M9: Hops to trace: browser, API, job, outbound call |
| Status | Not started on any stack |

## Goal

What running it means, beyond features. Most of it can be built earlier; this milestone finishes and proves it.

## In scope
- Section 7.4: structured logs with a correlation id from browser through API and job to outbound calls; OpenTelemetry traces across HTTP, database, queue publish and consume, and outbound HTTP; metrics (request rate, latency and errors per route, job duration and failures, queue depth, webhook success rate); error tracking with source maps and org context; one import traced end to end, as a screenshot.
- Section 7.3: backups with point-in-time recovery of at least 7 days, **verified once** and documented; object storage versioning or soft delete for receipts.
- Section 7.1 completion: dependency vulnerability scan failing on high and critical, secret scanning, a one-page STRIDE threat model, a pass through OWASP ASVS L2 with findings logged. Section 7.8: no plain-text emails or names in logs.
- Runbooks: queue backed up, integration failing, migration failing.

## Out of scope

Deployment pipeline (M13).

## New shared assets

A trace-continuity checker (does one request id appear in browser, API, job and outbound call), a log scanner for PII.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Correlation:** W3C `traceparent` plus `x-request-id`, and the hops that must carry them.
- **PII scan:** the patterns (email addresses, display names from the dataset) and what counts as a hit.
- **Restore drill:** the steps, the dataset check afterwards, and the time budget.
- **Where the threat model and the ASVS checklist live** (`docs/security/`).

## Done means

One import is visible as a single trace across every hop. A restore from backup is demonstrated and timed. The scanners are green in `pnpm verify`. ASVS findings are triaged by severity.

## Numbers to record

Number of hops where trace context was lost and why; restore time; ASVS findings by severity (scoring dimension 21).

## Where the stacks will differ

Convex has no native OpenTelemetry (stack 4, record the gap); trace propagation over SQS, Step Functions and Queues.
