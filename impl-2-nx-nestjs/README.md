# Implementation 2: Nx + NestJS + React

The control group (see [docs/stacks/stack-2-nx-nestjs-react.md](../docs/stacks/stack-2-nx-nestjs-react.md)).
Current target: [milestone 1](../docs/milestones/m01-vertical-slice.md).

## Quick start

```sh
nvm use          # Node 24 (the repo refuses older versions)
pnpm bootstrap   # once: install, start Docker services, migrate, seed (about 30 s)
pnpm dev         # app on http://localhost:4200, Ctrl+C stops it
```

Open <http://localhost:4200>, choose "Continue with Google" and sign in as `user:alice` (owner of Acme), `user:bob` (approver), `user:carol` (member), `user:dave` (member of all three orgs) or `user:newcomer` (not in the dataset: first sign-in creates the account). Invitation emails land in Mailpit at <http://localhost:8125>.

## Commands

The command contract of [docs/02 §1.8](../docs/02-evaluation-and-definition-of-done.md#18-command-contract). Run everything from this folder.

| Command                        | What it does here                                                                                                                           |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm bootstrap`               | `pnpm install`, `infra:up`, `db:deploy`, `db:generate`, `seed`. Safe to repeat                                                              |
| `pnpm dev`                     | Prints the URLs, then runs the mock IdP, the NestJS API (built, then `node`) and the Vite dev server together via `concurrently`            |
| `pnpm infra:up` / `infra:down` | Docker Compose profile `stack2`: Postgres, Mailpit, S3Proxy (Redis joins with the worker milestone)                                         |
| `pnpm seed`                    | Truncate and reload the dataset, upload the 4 500 receipt files, verify counts and per-org totals (about 12 s)                              |
| `pnpm db:migrate`              | `prisma migrate dev`: create and apply a migration. Run `pnpm db:generate` after it (Prisma 7 does not)                                     |
| `pnpm db:deploy`               | `prisma migrate deploy`: apply committed migrations                                                                                         |
| `pnpm typecheck` · `lint`      | Nx `run-many` over all 12 projects; `lint` includes the module-boundary rule                                                                |
| `pnpm format` · `format:check` | Prettier (Nx default; Biome is the benchmark constant, see FRICTION)                                                                        |
| `pnpm test`                    | Unit and component tests: 6 libs and the web app, about 3 s, no Docker                                                                      |
| `pnpm test:integration`        | API, Prisma tenant scope and storage against real Postgres, S3Proxy and the OIDC mock (needs `infra:up`)                                    |
| `pnpm build`                   | Nx build of the API (webpack) and the web app (Vite)                                                                                        |
| `pnpm check`                   | `format:check`, `typecheck`, `lint`, `test`, `build`. No services needed                                                                    |
| `pnpm e2e`                     | The shared Playwright specs. **One-shot:** starts the mocks, API and web app (or reuses running ones), runs 11 tests, stops what it started |
| `pnpm verify`                  | `infra:up`, migrate, seed, `check`, `test:integration`, `e2e`. The M1 "done" command                                                        |

Do not run `pnpm e2e` while `pnpm dev` is running: the e2e reset re-seeds the database under your session.

## Services and ports

| URL / port                                 | What                                                                   | Started by      |
| ------------------------------------------ | ---------------------------------------------------------------------- | --------------- |
| <http://localhost:4200>                    | Web app (Vite). Proxies `/api` to the API, so cookies stay same-origin | `pnpm dev`      |
| <http://localhost:3000>                    | NestJS API: `/healthz`, `/readyz`, `/api/...`                          | `pnpm dev`      |
| <http://localhost:4400>                    | Mock identity provider (shared, from `shared-fixtures/mocks/oidc`)     | `pnpm dev`      |
| <http://localhost:4401>                    | Mock webhook target (shared). Only `pnpm e2e` starts it today          | `pnpm e2e`      |
| `localhost:5442`                           | Postgres 17 (5442 so it does not clash with a local 5432)              | `pnpm infra:up` |
| `localhost:1125` / <http://localhost:8125> | Mailpit SMTP / web UI and API (shared)                                 | `pnpm infra:up` |
| <http://localhost:9125>                    | S3Proxy, an S3-compatible API backed by a Docker volume                | `pnpm infra:up` |

## Troubleshooting

- **`pnpm` complains about the Node version:** `nvm use` (the repo sets `engine-strict`).
- **A port is already taken:** another project or a leftover `pnpm dev`. `lsof -nP -iTCP:4200,3000,4400 -sTCP:LISTEN` shows who.
- **Sessions or data look wrong after tests:** `pnpm seed` resets users, sessions and data.
- **A Prisma type is missing after a migration:** `pnpm db:generate`.
- **Everything is broken:** `pnpm infra:down`, `docker volume rm teamspend-fixtures_s3data`, then `pnpm bootstrap`.

## Layout

| Path                    | Tags                        | Notes                                                       |
| ----------------------- | --------------------------- | ----------------------------------------------------------- |
| `apps/api`              | `scope:app`                 | NestJS. `/healthz`, `/readyz`; everything else under `/api` |
| `apps/web`              | `scope:app`                 | React + Vite SPA, TanStack Router and Query                 |
| `apps/web-e2e`          | `scope:app`                 | Playwright adapter for the shared specs                     |
| `libs/domain/*`         | `scope:domain`, `context:*` | one lib per bounded context: pure rules, no I/O             |
| `libs/infra/prisma`     | `scope:infra`               | Prisma 7 schema, migrations, client factory, tenant scope   |
| `libs/infra/storage`    | `scope:infra`               | S3-compatible storage: presigned PUT/GET, head, ranged read |
| `libs/shared/contracts` | `scope:shared`              | Zod schemas and response types shared by API and web        |
| `tools/seed`            |                             | dataset loader                                              |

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
