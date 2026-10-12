# Implementation 2: Nx + NestJS + React

The control group (see [docs/stacks/stack-2-nx-nestjs-react.md](../docs/stacks/stack-2-nx-nestjs-react.md)).
Current target: [milestone 1](../docs/04-milestone-1.md).

```sh
nvm use                 # Node 24
pnpm install
cp .env.example .env
pnpm infra:up           # Postgres (5442) + Mailpit (1125/8125) from shared-fixtures/compose
pnpm db:generate && pnpm db:deploy
pnpm seed               # loads shared-fixtures/dataset, verifies counts against manifest.json
pnpm check              # typecheck, lint, test, build for every project
```

| Path | Tags | Notes |
|---|---|---|
| `apps/api` | `scope:app` | NestJS. `/healthz`, `/readyz` now; everything else under `/api` |
| `apps/web` | `scope:app` | React + Vite, still the generator's placeholder |
| `libs/domain/*` | `scope:domain`, `context:*` | one lib per bounded context, placeholders so far |
| `libs/infra/prisma` | `scope:infra` | Prisma 7 schema (M1 subset), migrations, client factory |
| `libs/shared/contracts` | `scope:shared` | empty |
| `tools/seed` | | dataset loader |

Module boundaries are enforced by `@nx/enforce-module-boundaries` with the dependency direction of spec §4
(`eslint.config.mjs`). Verified by adding a forbidden import: lint fails with the constraint message.

## Milestone 1 progress

- [x] Workspace, Nx project graph, module-boundary rule
- [x] Prisma schema + migration for the M1 tables
- [x] Seed from the committed dataset, verified against `manifest.json` (about 7.6 s)
- [x] `/healthz`, `/readyz` (503 when the database is down, recovers)
- [x] OIDC sign-in through `shared-fixtures/mocks/oidc` (BFF session cookie, PKCE, nonce, JWKS-verified id_token; 7 integration tests)
- [x] Tenant guard, data layer: `forOrg()` Prisma extension in `libs/infra/prisma/src/tenant.ts` (5 integration tests against the real DB)
- [x] Tenant guard, request layer: `TenantGuard` (org from URL, 404 for no access) + CASL `@Authorize()` default-deny, role matrix unit-tested in `domain-organisations`
- [x] Create org (default categories), invite, accept (Mailpit); 12 API integration tests incl. real email
- [x] Receipt upload: presigned PUT straight to S3-compatible storage (S3Proxy locally), magic-byte check, signed download
- [x] Create expense, submit, approve, reject; audit events; approvals queue
- [x] Web UI part 1 (sign-in, orgs, members, invitations) and `apps/web-e2e/adapter.ts`: shared spec 01 passes (2 tests)
- [x] Web UI part 2 (expenses, receipt, approvals): shared specs 02, 03, 04 pass (11 of 11)
- [x] API-layer tenant isolation test (`orgs.e2e.spec.ts`)
- [ ] Testcontainers for integration tests (today they use the compose Postgres)

See [FRICTION.md](FRICTION.md) for what cost time so far.
