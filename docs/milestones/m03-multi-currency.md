# Milestone 3: Multi-currency

[All milestones](../04-milestones.md) · previous: [M2](m02-expense-lifecycle.md) · next: [M4](m04-identity-members-audit.md)

| | |
|---|---|
| Size | S |
| Depends on | M2: The list and detail screens show the converted amount and the warning |
| Status | Not started on any stack |

## Goal

Money with more than one currency, using an external feed. Small on purpose: it isolates "call an external HTTP source, cache it, refresh it on a schedule".

## In scope
- FR-EXP-01 remainder: a non-base currency amount is converted with the ECB reference rate for the expense date; `amountBaseMinor` and `fxRate` are fixed at creation (§5.2) and never recomputed.
- Rates cached locally; when the rate for a date is missing, fall back to the latest known rate and show a visible warning on the expense.
- A refresh job that pulls the ECB feed (a plain scheduled call is enough here; the real scheduler arrives in M5).
- Amount entry and display for currencies with other decimal rules where the dataset has them.

## Out of scope

Aggregates by currency (M8), per-locale currency formatting (M11).

## New shared assets

`shared-fixtures/mocks/fx-rates`, serving the frozen ECB-style rates the dataset was generated with, with a failure mode (feed down, date missing).

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Which currencies exist.** The set the dataset uses; no others.
- **The visible warning** for a fallback rate has a fixed test id (`fx-warning`) and appears on the form preview and on the expense detail.
- **Display:** the original amount and the converted base amount are both shown on the expense detail, each with its currency.
- **The FX mock's controls** (`/__inspect/config`): feed down, a missing date, a changed rate. Same shape as the other mocks.

## Done means

An expense in USD on an EUR org stores the exact converted amount the dataset's FX model produces. Rate history survives a feed change. Feed down: expense creation still works with the warning. A property test shows no floating point in the money path.

## Numbers to record

Where rates are cached (database, KV, memory) and what that cost; behaviour when two requests need the same missing rate at once.

## Where the stacks will differ

Edge runtimes and cache primitives (stack 3 KV versus a table), serverless cold fetch.
