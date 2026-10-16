# TeamSpend benchmark: working notes for Claude

## What this repository is

One reference application, **TeamSpend** (multi-tenant expense management: orgs, receipts, approvals, CSV imports, budgets, integrations, public API), implemented **five times on different TypeScript stacks** to compare them fairly on auth, tenancy, persistence, async work, testing, deployment and developer experience. The goal is a comparison, not a product. Keep every stack honest: same spec, same dataset, same mocks, same shared Playwright specs, same commands.

Start reading at `docs/README.md`. The order that makes sense for a cold start:

1. `docs/01-functional-spec.md` what to build (requirement ids `FR-*`, entities, screens, non-functional targets)
2. `docs/04-milestones.md` the plan (M0 to M13, gates, where each requirement lands), then `docs/milestones/mNN-*.md` for the milestone at hand
3. `docs/02-evaluation-and-definition-of-done.md` the Definition of Done, the scoring matrix, and **§1.8 the command contract**
4. `docs/stacks/README.md` and `docs/stacks/stack-N-*.md` what each stack is a hypothesis about
5. `docs/03-shared-fixtures-and-benchmark.md` dataset, mocks, shared e2e, load harness

## Layout

| Path | What |
|---|---|
| `docs/` | The specification and plan. Source of truth; update it when a decision changes |
| `shared-fixtures/` | Own pnpm workspace: deterministic dataset (`dataset/`, committed JSON with a manifest), mock servers (`mocks/oidc`, `mocks/webhook-target`, `mocks/_kit`), `compose/` for local services |
| `benchmark/` | Own pnpm workspace: `e2e-shared` holds the page-object **contract** (`src/contract.ts`) and the shared Playwright specs every stack must pass |
| `impl-2-nx-nestjs/` | Stack 2, the control group (Nx, NestJS, React/Vite, Prisma, Postgres). **Milestone 1 passes.** Has its own `README.md`, `BENCHMARK.md`, `FRICTION.md` |
| `impl-1`, `impl-3`, `impl-4`, `impl-5` | Not started. Created when their milestone work starts |

Each implementation and each shared folder is its **own pnpm workspace**. There is no root `package.json`.

## Status

- Done: spec, evaluation criteria, shared fixtures, mock IdP and webhook target, page-object contract with 11 shared tests, milestone plan (M0 to M13).
- Stack 2: milestone 1 passes (`pnpm verify` green, 11 of 11 shared e2e tests).
- Next: gate G1 needs stacks 1, 3, 4, 5 to reach M1; or continue stack 2 with M2 (`docs/milestones/m02-expense-lifecycle.md`).

Check `git log` and the implementation README's progress list before trusting this section.

## Commands

Every implementation answers the same contract (`docs/02-... §1.8`), from its own root, Node 24:

```sh
pnpm bootstrap   # once: install, services, migrate, seed (not `setup`: that is a pnpm built-in)
pnpm dev         # everything for daily use in one terminal; prints URLs and personas
pnpm check       # format:check, typecheck, lint, test, build. No services needed
pnpm test        # unit and component tests only, no services
pnpm test:integration   # real database, storage, mocks (needs infra:up)
pnpm e2e         # shared Playwright specs; one-shot, starts and stops its own servers
pnpm verify      # everything from a clean state; the definition of "milestone passes"
```

Dataset work happens in `shared-fixtures`: `pnpm dataset:generate`, `pnpm dataset:verify`, `pnpm test`.

## Working agreements

**Commits**
- Commit after each coherent, verified change. Do not leave finished work uncommitted.
- Subject line: imperative, specific, under about 72 characters, with a scope prefix: `Stack 2:`, `Docs:`, `Shared fixtures:`, `Benchmark:`, `Repo:`. Say what changed and why it matters, not "update files".
- Add a short body when the reason is not obvious from the diff (a decision, a trade-off, a bug that was found).
- One concern per commit. Do not mix docs restructuring with feature code.
- Commit locally. **Do not push** unless asked.
- Run the relevant checks first (`pnpm check`, and `pnpm verify` when behaviour changed). Never commit a red state without saying so in the message.

**Honesty about results**
- Report what was measured, with the command and numbers. Say plainly what was not measured or not verified.
- Never invent measurements. `BENCHMARK.md` rows are filled with real values or marked "not measured".
- Write down friction as it happens in `FRICTION.md` (one line each: what cost time, how long, how it was resolved).

**Scope and decisions**
- The functional spec is the contract. If it is wrong or inconsistent, fix the spec in its own commit and say so, rather than working around it in one stack.
- Shared specs and mocks live outside the implementations. Do not special-case a stack inside them; fix the contract or the adapter.
- Ask before choices that change the comparison (swapping a stack's technology, dropping a requirement). Do not ask about routine decisions with a conventional default.
- Mind the date confusion: the dataset's fixed "now" is **2026-10-20**; the machine clock can be earlier. Never make a test depend on wall-clock ordering against seeded data.

## Rules that must hold in every stack

- **Money is integer minor units**, never floats.
- **Tenant isolation lives in one auditable place** and is proven by a cross-org test by id at the API layer and in the browser.
- **"Not found = no access":** another org's resource, a resource you may not read, and an id that does not exist all return the same 404. Authorization by role and visibility checks run **before** any state check, or state leaks (a real bug was found this way).
- **The server is the only authority.** Client checks are for usability only. No secrets or tokens in the browser; sessions are HttpOnly cookies.
- **Every state change writes an audit event** with before and after.
- Uploads go **browser to object storage** with a short-lived signed URL; the API never proxies the bytes and always checks magic bytes, not the extension.
- Invitation tokens and API keys are stored **hashed**.

## Gotchas learned the hard way

- **Node 24 is enforced** (`engine-strict`). The default shell here may be Node 22; run `nvm use` or put `~/.nvm/versions/node/v24.*/bin` first on `PATH`, or native TypeScript execution fails with `ERR_UNKNOWN_FILE_EXTENSION`.
- **Do not name scripts after pnpm built-ins** (`setup`, `deploy`, `init`): the built-in runs instead.
- **Prisma 7:** `migrate dev` does not run `generate`; run `pnpm db:generate`. The client must be a root dependency for the NestJS webpack build (externals only see hoisted packages).
- **Nx:** after adding a cross-project import run `npx nx sync`; use `--skip-sync` in non-interactive commands. `nx` generates AI-agent config folders (`.cursor`, `.codex`, `.gemini`, `.opencode`, `.agents`, Copilot files, a `.claude` plugin setting): delete them, do not commit them.
- **One Playwright only.** The benchmark workspace owns it; `pnpm e2e` in an implementation runs that binary with the implementation's config. A second copy trips Playwright's duplicate-package guard.
- **Do not run `pnpm e2e` while `pnpm dev` is running:** the e2e reset re-seeds the database under your session.
- **Ports** (shared mocks are fixed): IdP 4400, webhook target 4401, Mailpit SMTP 1125 and UI 8125. Stack 2: app 4200, API 3000, Postgres 5442, S3Proxy 9125. Other projects on this machine hold 5432, 1025, 8025, 4000, 5173; do not point anything at them, and never run e2e against a Mailpit that is not this repo's (the harness clears it).
- **Vitest sets `BASE_URL`**; read shared-mock config from `MOCK_BASE_URL`.
- **TypeScript 6** (Nx) types `Response.json()` as `unknown`; cast explicitly in shared code.
- **Local object storage is S3Proxy**, not MinIO (its repository was archived in April 2026). Supabase Storage has no light local emulator.
- **Formatting:** Prettier (Nx default) in stack 2; the stack constants say Biome. This deviation is logged as friction #26 and needs an ADR or a switch.
- **Do not reformat documentation** with Prettier across `docs/`: tables there are written compact on purpose, and a blanket run produces noise diffs.

## Seeding and test data

- The dataset is deterministic and committed (`shared-fixtures/dataset/data`, checksums in `manifest.json`). Never generate data inside an implementation; load it with `pnpm seed`.
- Personas for manual use and tests: `user:alice` owner of Acme, `user:ken` admin, `user:bob` approver, `user:carol` member, `user:dave` member of all three orgs, `user:erin` no memberships in the dataset, `user:newcomer` and `user:unverified` known only to the mock IdP.
- Tests that create users or orgs leave rows behind; `pnpm seed` resets everything.
