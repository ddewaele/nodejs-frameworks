# Milestone 5: Background jobs

[All milestones](../04-milestones.md) · previous: [M4](m04-identity-members-audit.md) · next: [M6](m06-csv-imports.md)

| | |
|---|---|
| Size | M |
| Depends on | M1: Receipts and the upload flow |
| Status | Not started on any stack |

## Goal

Introduce the stack's queue and scheduler with the simplest real jobs, before the heavy ones. This is the first milestone where the hosting model decides the design.

## In scope
- FR-EXP-04 remainder: after upload a background task makes a 400px thumbnail for images and for the first page of a PDF; thumbnail available within 30 seconds; `processingStatus` reflects it.
- Scheduled jobs: purge of soft-deleted organisations after 30 days (FR-ORG-05, section 7.8), purge of import files after 30 days (used in M6), the nightly slot for later jobs.
- Section 7.3: jobs are idempotent and re-runnable; if the job system is down, uploads still succeed and the jobs run later.
- Retries with backoff and a dead-letter path; a correlation id that flows from the browser request through the job (section 7.4).
- `/readyz` also checks the queue.

## Out of scope

Imports (M6), notifications (M7).

## New shared assets

A shared "kill the worker mid-job" test harness and a thumbnail checker (dimensions, content) used by every stack.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Thumbnail:** 400 px on the long edge, JPEG, stored next to the receipt; the expense detail shows it only when `processingStatus` is `done`.
- **Stopping and starting the job runner for the kill-the-worker test.** This needs two new commands in the contract (proposed `pnpm jobs:stop` and `pnpm jobs:start`); add them to [02 §1.8](../02-evaluation-and-definition-of-done.md#18-command-contract) when this milestone starts.
- **Retention windows** are configurable through one environment variable per window so tests can shorten them.
- **Correlation id header:** `x-request-id`, carried into the job payload and logs.

## Done means

Thumbnails for JPEG, PNG, HEIC and PDF appear within 30 seconds. Killing the worker mid-job and restarting it produces exactly one thumbnail per receipt. A purge run is safe to repeat. Taking the queue down does not break uploads.

## Numbers to record

Time to thumbnail (median of three); lines of queue and scheduler configuration; what image processing needed on this runtime (native library, WASM, a managed service).

## Where the stacks will differ

Stack 3: `sharp` does not run on Workers; stack 1: Inngest steps; stack 4: scheduled functions; stack 5: SQS and EventBridge. This is the first big divergence.
