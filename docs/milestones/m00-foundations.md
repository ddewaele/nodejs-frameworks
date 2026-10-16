# Milestone 0: Foundations

[All milestones](../04-milestones.md) · next: [M1](m01-vertical-slice.md)

| | |
|---|---|
| Size | done |
| Status | Done |

## What exists

| Piece | Where | Notes |
|---|---|---|
| Functional spec | [01-functional-spec.md](../01-functional-spec.md) | Requirements, domain model, screens, non-functional targets |
| Evaluation criteria and Definition of Done | [02](../02-evaluation-and-definition-of-done.md) | Scoring matrix, testing pyramid, the command contract (§1.8) |
| Shared fixtures and benchmark design | [03](../03-shared-fixtures-and-benchmark.md) | Dataset, mocks, shared e2e, load harness |
| Deterministic dataset | `shared-fixtures/dataset` | Generator, verifier, committed JSON with checksums, 40 receipt samples. 15 000 expenses, 40 980 audit events |
| Mock identity provider | `shared-fixtures/mocks/oidc` | Google and GitHub shaped, PKCE, failure and latency modes |
| Mock webhook target | `shared-fixtures/mocks/webhook-target` | HMAC verification, per-hook failures, timeouts, redirects |
| Mock kit | `shared-fixtures/mocks/_kit` | `/__health`, `/__inspect/*` shared by every mock |
| Page-object contract and specs | `benchmark/e2e-shared` | `TeamSpendApp`, `OrgScope`, `ExpensePage`, `ApprovalQueue`, adapter interface, 11 tests in four specs (M1) |
| Local services | `shared-fixtures/compose` | Mailpit (1125, 8125), Postgres, Redis, S3Proxy |

## Built just in time

Shared assets are not built up front. Each is built when the milestone that needs it is next in line, and verified by `dataset:verify` where it is data.

| Asset | Needed by |
|---|---|
| `mocks/fx-rates` | [M3](m03-multi-currency.md) |
| Soft-deleted expenses in the dataset (a known gap) | [M2](m02-expense-lifecycle.md) |
| Worker-kill harness, thumbnail checker | [M5](m05-background-jobs.md) |
| `csv/` fixtures and `expected/` outcomes | [M6](m06-csv-imports.md) |
| `benchmark/k6`, `benchmark/lighthouse`, expected dashboard numbers | [M8](m08-budgets-dashboard-reporting.md) |
| `mocks/google-sheets`, `mocks/slack` | [M9](m09-integrations.md) |
| `api-consumer-tests` | [M10](m10-public-api.md) |
| `results/collect.ts` | [M13](m13-delivery-evaluation.md) |

## Known gaps in the foundations

- The dataset has no soft-deleted expenses and no seeded webhook delivery logs.
- Receipt files exist as 40 samples copied to many keys; the thumbnails (`thumbnailKey`) in the dataset point to files that are not generated yet.
