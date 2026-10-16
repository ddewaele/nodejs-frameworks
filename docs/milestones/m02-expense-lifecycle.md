# Milestone 2: Expense lifecycle

[All milestones](../04-milestones.md) · previous: [M1](m01-vertical-slice.md) · next: [M3](m03-multi-currency.md)

| | |
|---|---|
| Size | M |
| Depends on | M1: Expenses, approvals and the page-object contract |
| Status | Not started on any stack |

## Goal

Finish the expense workflow so a team can use it daily without leaving the happy path. Tests forms, list screens with URL state, and the full state machine.

## In scope
- FR-EXP-02: edit and delete (soft) while `draft` or `rejected`.
- FR-APR-02: reject with a mandatory note, shown to the owner; the owner edits and resubmits (`rejected → draft → submitted`).
- FR-APR-03: bulk approve.
- FR-APR-04: admins mark approved expenses as reimbursed, singly or in bulk, with a date.
- FR-APR-05: the owner withdraws a submitted expense back to draft while no decision exists.
- FR-EXP-03: list with filters (status, category, owner for approvers, date range, amount range, free text on merchant and description), sorting, cursor pagination at 50 per page, filters in the URL.
- FR-EXP-07: admins create, rename, recolour and archive categories; archived ones stay on history and leave the picker.
- FR-EXP-06: reports (grouping and submitting as a whole). **Optional**; decide at the start of the milestone and record the decision.
- Invariants of §5.2: a receipt is immutable once uploaded (replace is delete plus upload, both audited); soft-deleted expenses never appear in lists.
- S5 (expense list), S6 (detail and edit), S8 (queue with bulk actions), category part of S11.

## Out of scope

Notifications of any decision (M7), FX (M3), CSV import.

## New shared assets

Shared spec for golden path 4 (reject with note, edit, resubmit, approve). A few soft-deleted expenses in the dataset (a known gap today).

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **List URL parameters (proposed):** `/o/{slug}/expenses?status=&category=&owner=&from=&to=&min=&max=&q=&sort=&cursor=`. Dates are `YYYY-MM-DD`, amounts decimal strings, the names are the same in the UI URL and the API.
- **Bulk actions:** how rows are selected, and whether a bulk call is all-or-nothing or per item with a result list (proposed: per item, with a summary).
- **Not found versus conflict (extends M1):** an expense the caller cannot read is 404; one they can read but cannot act on is 409 `invalid_state`.
- **Receipt replace** is delete plus upload, with two audit events.
- **New page-object methods:** `ExpensePage.edit()`, `delete()`, `withdraw()`; `OrgScope.expenseList(filters)`, `OrgScope.categories()`; `ApprovalQueue.bulkApprove(refs)`; `OrgScope.markReimbursed(refs, date)`.

## Done means

Golden path 4 passes unchanged on every stack. A list of 5 000 expenses filters and pages correctly; two browsers cannot both decide the same expense. Attempting an invalid transition is rejected by the server whatever the UI shows. axe runs on the new pages in component tests.

## Numbers to record

List endpoint p95 on the 5 000-expense org; files and lines touched to add a filter to the list; lines of code of the filter-in-URL implementation.

## Where the stacks will differ

Loader and action stacks (1, 4) versus REST stacks (2, 3, 5) on bulk actions and optimistic updates; how each stack keeps list filters in the URL.
