# Benchmark: stack 2 (Nx + NestJS + React/Vite), milestone 1

Measured on an Apple-silicon Mac, Node 24.21, pnpm, Docker Desktop. Package cache warm unless noted.
Milestone 1 definition: [`docs/milestones/m01-vertical-slice.md`](../docs/milestones/m01-vertical-slice.md).

**Status: M1 passes.** `pnpm m1` = infra up, migrate, seed, `pnpm check` (typecheck, lint, test, build for 12 projects), then the four shared Playwright specs (11 tests).

## Effort

| Part                   | What was built                                                            | Notes                                                                   |
| ---------------------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Setup                  | Nx workspace, module-boundary lint, Prisma schema, dataset seed, health   | Prisma 7 inside the Nest webpack build cost about an hour (friction #3) |
| Auth                   | OIDC code + PKCE, BFF session, default-deny guard                         |                                                                         |
| Tenancy and orgs       | `forOrg()` scope, CASL abilities, create org, invitations, Mailpit        |                                                                         |
| Upload                 | S3-compatible storage, presigned PUT, magic-byte check, download redirect | S3Proxy chosen after MinIO was archived                                 |
| Expenses and approvals | Create, submit, approve, reject, queue, audit                             |                                                                         |
| UI                     | Sign-in, orgs, members, invitations, expenses, approvals, adapter         |                                                                         |

Wall-clock hours are **not recorded**: the work was done with an AI assistant in long sessions and the commits are batched, so git timestamps say nothing about effort. Record hours properly for the human-driven stacks, and treat this row as "n/a, not comparable".

## Measurements

| Metric                                                                                       | Result                                                                                                                                                            |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cold install                                                                                 | not measured this round (needs a wiped store and `node_modules`); warm `pnpm install` after a dependency change: 2 to 10 s                                        |
| Build, all 12 projects, Nx cache skipped                                                     | 3.0 s (incremental `tsc` state present, so a true cold build is slower)                                                                                           |
| Typecheck + lint, all projects                                                               | 7.3 s                                                                                                                                                             |
| Dev server start                                                                             | web (Vite): 0.8 s to first response; API (built bundle, `node dist/main.js`): 0.5 s to `/readyz`                                                                  |
| Unit + component tests (6 libs, web)                                                         | 2.8 s                                                                                                                                                             |
| Integration tests (API, Prisma tenant scope, storage), real Postgres, S3 emulator, OIDC mock | 5.3 s: 39 API, 7 Prisma, 5 storage tests                                                                                                                          |
| End-to-end (shared specs, 11 tests, one worker)                                              | 36 s, plus about 12 s global setup (re-seed)                                                                                                                      |
| Seed: 15 000 expenses, 40 980 audit events, 4 500 receipt rows and files                     | 11.9 s                                                                                                                                                            |
| Production bundle, expense-create route, gzipped JS                                          | about 159 kB (entry 74, router 24, React runtime chunk 23, session/query 21, zod 12, route 2); budget is 250 kB                                                   |
| Add one field (`reference`, nullable text) end to end                                        | **8 files, 24 lines**: Prisma schema, migration (generated), shared Zod schema and response type, API mapper, API service, form, details page, one test assertion |

### Where the field change goes

1. `schema.prisma` (+1) and `migration.sql` (generated, 2 lines)
2. `shared-contracts.ts` (+9): the Zod input and the response type
3. `expense.mapper.ts` (+2) and `expenses.service.ts` (+1)
4. `expenses.new.tsx` (+4) and `expenses.$id.tsx` (+3)
5. `expenses.e2e.spec.ts` (+2)

No controller, no DTO class, no OpenAPI file and no generated client changed, because the Zod schema is the single source and the API client is hand-written for now. When `nestjs-zod` and `openapi-typescript` arrive the count will rise by about two files; re-measure then.

## Friction

See [FRICTION.md](FRICTION.md): 24 entries. One cost about an hour (Prisma 7 in the Nest webpack build, #3); one about 30 minutes (two Playwright copies, #16); the rest were 5 to 20 minutes.

## Findings so far

- **Tenant isolation in one place works.** `forOrg()` rewrites every query on tenant tables and fails closed on anything it does not know. It held inside interactive transactions. Both the unscoped exceptions (create organisation, look up an invitation by token) are explicit and commented.
- **"Not found = no access" needs a rule, not a habit.** One real leak was found by a test: approving someone else's draft answered 409 (exists, wrong state) instead of 404. Authorization by role (CASL) and visibility (instance read check) are separate steps and both must run before any state check.
- **The shared contract caught three spec mistakes** (a persona reused across specs, a read before open, a persona without a Google identity). All were fixed in the shared specs, not worked around in the adapter.
- **Ceremony is real but modest at this size.** Four libs per bounded context plus app wiring is more files than a single Hono app would need; the module boundaries lint rule is the part that pays for itself.
