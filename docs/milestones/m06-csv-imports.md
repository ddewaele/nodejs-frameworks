# Milestone 6: CSV imports

[All milestones](../04-milestones.md) · previous: [M5](m05-background-jobs.md) · next: [M7](m07-notifications.md)

| | |
|---|---|
| Size | L |
| Depends on | M2, M5: Draft expenses to create, the queue, the scheduler, import-file retention |
| Gate after | G2, see [the overview](../04-milestones.md#6-decision-gates) |
| Status | Not started on any stack |

## Goal

The long-running, chunked, resumable job with live progress. The most stack-defining milestone.

## In scope
- FR-IMP-01 to 08 in full: upload to storage (up to 50 MB, 100 000 rows), column mapping with saved presets and date and number formats, validation phase (more than 5 % invalid rows fails before creating anything, first 100 errors shown), chunked processing (500 rows per unit) that resumes without duplicates, `externalRef` idempotency, cancel, result summary with downloadable error CSV, 30-day retention, 100 000 rows within 5 minutes.
- Live progress (FR-IMP-05): the stack's real-time transport, with polling every 3 seconds as the fallback.
- S9 (upload, mapping, progress, history, error report).

## Out of scope

The import-completed notification and webhook (M7, M9), CSV export (M8).

## New shared assets

`shared-fixtures/csv/` (`import-1k`, `10k`, `100k`, `invalid-10pct`, `duplicates`, each in two date and number formats) with `expected/` outcomes; a shared spec for golden path 5 on the 10k file; a harness that kills the worker at 40 % and checks no duplicates.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Routes (proposed):** `/o/{slug}/imports`, `/o/{slug}/imports/new`, `/o/{slug}/imports/{id}`.
- **Progress shape:** `processed`, `total`, `created`, `skipped`, `errors`, `status`; the same fields on the real-time channel and on the polling endpoint.
- **Error report CSV columns:** `row,field,message`, sorted by row, UTF-8.
- **Timing:** the harness measures from the upload request to `status = completed`, not from the first chunk.
- **Mapping presets:** stored per org with a name; a preset's date and number formats are part of it.

## Done means

Golden path 5 passes. `import-100k.csv` completes within 5 minutes on the stack's default production tier. The invalid file fails with no expenses created. The duplicates file creates each `externalRef` once, also after a mid-job crash. Cancelling keeps the already created expenses. Progress works with real-time disabled (polling).

## Numbers to record

100k import duration (median of three) and the tier it ran on; rows per second; peak memory; queue and runtime limits hit; whether real-time worked on the hosting platform or fell back.

## Where the stacks will differ

Function time limits (stacks 1, 3, 5), Workflows versus Step Functions versus BullMQ flows versus Convex scheduled mutations, database write throughput (D1, Convex, Aurora).

## Gate G2

When all stacks have passed M6 (or been abandoned) they are compared in one sitting. Reconsider a stack if the 100k import misses 5 minutes on the default tier or needs a workaround every later job would repeat, if the queue or scheduler cannot be run locally with fidelity, or if M2 to M6 took more than twice the median of the other stacks. After this gate a stack change costs real work, because M7 to M10 build on the queue, the scheduler and the real-time transport. See [the overview](../04-milestones.md#6-decision-gates).
