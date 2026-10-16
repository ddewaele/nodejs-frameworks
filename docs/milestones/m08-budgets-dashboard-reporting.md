# Milestone 8: Budgets, dashboard, reporting

[All milestones](../04-milestones.md) · previous: [M7](m07-notifications.md) · next: [M9](m09-integrations.md)

| | |
|---|---|
| Size | L |
| Depends on | M3, M5, M7: Base-currency aggregates, background export, notifications for exports and over-budget alerts |
| Status | Not started on any stack |

## Goal

Aggregation, charts, exports and the performance budget. The first milestone where the web-vitals and bundle numbers are judged, not just recorded.

## In scope
- FR-RPT-01 budgets per category and month, copy from the previous month. FR-RPT-02 dashboard: month total (approved plus submitted), spend per category against budget, top 5 merchants, own pending and approved amounts; members see only their own, approvers and admins see org-wide. FR-RPT-03 charts (category bars, 12-month line, budget progress), keyboard accessible with a data-table alternative.
- FR-RPT-04 exports: filtered expenses as CSV, monthly summary as PDF; above 10 000 rows it runs as a background job and is announced by a notification with a download link.
- FR-RPT-05 nightly recalculation at 02:00 org-local time of per-category monthly aggregates, flagging over-budget categories and notifying admins.
- Aggregates are computed in the org base currency from `amountBaseMinor` (M3).
- Section 7.2 budgets: LCP at p75 on mobile 4G, INP, initial JS for the dashboard route, list endpoint p95 on 5 000 expenses.
- S4 (dashboard), budget part of S11.

## Out of scope

Spreadsheet sync (M9), public summary endpoint (M10).

## New shared assets

`benchmark/k6` scripts for the list and summary endpoints; `benchmark/lighthouse` config and budgets; expected dashboard numbers per org computed from the dataset.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Definitions:** "current month" is the calendar month of the org's timezone at the dataset's fixed now (2026-10-20); "spent" is approved plus submitted in base currency; top merchants rank by base amount.
- **Expected numbers:** a file per org computed from the dataset, checked by `dataset:verify`.
- **Chart accessibility:** each chart has a data table with the same numbers, reachable by keyboard.
- **Export:** CSV columns, the PDF's required content (org, month, totals per category), and the file naming.
- **Budget copy:** copies only categories that are not archived; never overwrites an existing budget.

## Done means

Dashboard numbers equal the values computed from the dataset. Charts have working keyboard access and a table alternative. A 12 000-row export is delivered through a notification. Initial JS for the dashboard is within 250 kB gzipped; LCP and INP meet section 7.2 on the reference throttling profile.

## Numbers to record

Lighthouse and k6 results (three runs, median); dashboard query time; bundle size by route; aggregation approach (SQL, precomputed table, Convex aggregate component) and its cost.

## Where the stacks will differ

Document stores without SQL aggregation (stack 4), SQLite concurrency (stack 3), SSR versus SPA first paint (stacks 1 and 4 versus 2, 3, 5).
