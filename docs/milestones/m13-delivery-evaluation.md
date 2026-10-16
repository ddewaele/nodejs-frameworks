# Milestone 13: Delivery and evaluation

[All milestones](../04-milestones.md) · previous: [M12](m12-operability-security.md)

| | |
|---|---|
| Size | L |
| Depends on | all: Deploys and scores the finished product |
| Gate after | G3, see [the overview](../04-milestones.md#6-decision-gates) |
| Status | Not started on any stack |

## Goal

Ship it and score it. The remaining Definition of Done items and the numbers that make the stacks comparable.

## In scope
- Section 1.4 of the evaluation: CI on every PR (lint, format, typecheck, unit and integration tests, build, e2e); bundle-size check; Lighthouse CI; preview environment per PR with its own database branch or isolated schema; total pipeline time recorded.
- Infrastructure as code or the platform's declarative config committed; production deploy on the stack's default tier; time from merge to live; rollback documented; steps to leave the platform written down.
- Section 7.2 verification on the deployed tier: cold start of the API (serverless), 100k import, thumbnail latency, list p95, web vitals.
- Load tests (k6) for the list endpoint and the import flow.
- Documented cost for 10 orgs, 100 users, 50 000 expenses a month, and for ten times that.
- Documentation set: README, C4 diagrams, ADRs, API reference, Storybook, CONTRIBUTING, AGENTS.md or CLAUDE.md, changelog.
- Scoring: the 24-row matrix filled in with a reason and a number for every row; `results/collect.ts` gathers the `BENCHMARK.md` files.

## Out of scope

Anything in [01 §10](../01-functional-spec.md) and [02 §5](../02-evaluation-and-definition-of-done.md) (deferred).

## New shared assets

`results/collect.ts`, the k6 and Lighthouse suites in CI form, an agent task script for dimension 20 (the same three feature tasks run on each repo).

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **CI provider and runner size** are the same for all stacks (GitHub Actions).
- **Production tier per stack** and its price, written down before measuring.
- **Cost model:** the two reference scales, with the usage assumptions behind each.
- **Scoring template:** one file with the 24 rows, a reason, a number and a date.

## Done means

All boxes of the Definition of Done ([02 §1](../02-evaluation-and-definition-of-done.md)) are ticked or have a written reason. All eight golden paths pass against the deployed preview. The comparison table is complete and reviewed.

## Numbers to record

Everything in [02 §4](../02-evaluation-and-definition-of-done.md), with three runs and the median for each timing.

## Gate G3

The final comparison. Not a go or no-go: this is the evaluation, using the scoring matrix of [02 §2](../02-evaluation-and-definition-of-done.md).
