# Milestone 10: Public API

[All milestones](../04-milestones.md) · previous: [M9](m09-integrations.md) · next: [M11](m11-language-mobile-accessibility.md)

| | |
|---|---|
| Size | M |
| Depends on | M2, M6: Expense CRUD and the list through the API, "trigger an import from a URL" |
| Status | Not started on any stack |

## Goal

A second, machine-facing API on the same data, with documentation that cannot drift.

## In scope
- FR-INT-04 API keys with scopes `expenses:read`, `expenses:write`, `reports:read`; shown once, hashed at rest, revocable, optional expiry; actions audited as `apikey` actors.
- FR-INT-05 `/api/v1`: list, create, get and update expenses, list categories, monthly summary, trigger an import from a URL; cursor pagination, the error envelope `{ error: { code, message, details[] } }`, `Idempotency-Key` honoured on POST for 24 hours, `externalRef` idempotency (§5.2).
- OpenAPI 3.1 document and a hosted interactive docs page, with a drift test between document and behaviour.
- FR-INT-06 rate limiting: 600 requests per minute per key, 60 per minute per IP unauthenticated, `RateLimit-*` headers.
- S13 (API keys and docs link).

## Out of scope

Webhook management through the API.

## New shared assets

`shared-fixtures/api-consumer-tests`: a stack-agnostic client that runs the OpenAPI contract tests and the rate-limit checks; a shared spec for golden path 7.

## Contracts to pin before starting

These are decided before any stack begins, and then live in `benchmark/e2e-shared` and the shared mocks (as M1's contracts do). Proposals, to be confirmed at the start of the milestone.

- **Error codes** and the envelope `{ error: { code, message, details[] } }`.
- **Idempotency:** the same key with the same body returns the stored response; the same key with a different body is 422.
- **Scope matrix:** which endpoint needs which of `expenses:read`, `expenses:write`, `reports:read`.
- **Rate-limit headers:** `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`.
- **Locations:** the OpenAPI document at `/api/v1/openapi.json`, the interactive docs at `/api/docs`.

## Done means

Golden path 7 passes. The consumer tests pass against the generated document. A repeated POST with the same idempotency key returns the first response. A scope violation is refused. The rate-limit headers count down and reset.

## Numbers to record

Whether the OpenAPI document is generated or hand-written, and the drift incidents found; where rate-limit state lives; lines for the public API on top of the internal API (scoring dimension 8).

## Where the stacks will differ

Convex has no generated OpenAPI (stack 4); decorator-based generation (stack 2) versus schema-first (stacks 1, 3, 5).
