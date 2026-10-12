# Friction log (stack 2)

One entry per time a doc, tool or error cost real effort. Feeds `BENCHMARK.md`.

| # | What | Cost | Resolution |
|---|---|---|---|
| 1 | `create-nx-workspace` v23 `--preset=apps` produces a package-based "TypeScript solution" workspace (project references, `packages/*`), not the integrated `apps/` + `libs/` repo the stack doc assumes. It also writes `CLAUDE.md`, `AGENTS.md`, `opencode.json` that point at skills and an MCP server we do not use | ~10 min | Kept the new layout (it is the Nx default now), switched workspaces to `apps/* libs/** tools/*`, deleted the AI files |
| 2 | `@nx/nest:app` defaults to webpack and Jest. Libs use Vitest as the stack requires; the API has `--unitTestRunner=none` for now | small | API test runner decided with the integration-test slice |
| 3 | **Prisma 7 client inside the Nest webpack build.** Three separate failures in a row: (a) `Cannot get final name for export '$Enums'` from `export * as` in the generated client; (b) `PrismaClient is not a constructor` at runtime; (c) `webpack-node-externals` only externalises packages found in the *root* `node_modules`, so with pnpm `@prisma/client` and `pg` were bundled and broke | ~1 h | Root dependencies for `@prisma/client`, `@prisma/adapter-pg`, `pg`; `module: esnext` + `moduleResolution: bundler` in `apps/api/tsconfig.app.json` (with `nodenext` the lib files were emitted as CJS while the generated client uses `import.meta`); generator `importFileExtension = "ts"` so the seed also runs natively on Node 24 |
| 4 | Prisma 7 no longer reads `.env` and needs `prisma.config.ts` with the datasource URL | 10 min | `process.loadEnvFile` in the config (Node 24) |
| 5 | Port clashes with other local containers: Postgres 5432, Mailpit 1025/8025 already taken on this machine. Clearing "the" Mailpit in e2e setup would have deleted another project's mail | 10 min | Compose uses 5442, 1125/8125, 6389; `MAILPIT_URL` is configurable |
| 6 | Nx 23 ships TypeScript 6.0 while the shared workspaces use 5.9 | none yet | Watch for it when sharing types |
| 7 | Supabase Storage (stack doc) has no light local emulator: the Supabase CLI starts about ten containers | open | Decide in the upload slice: S3-compatible (MinIO) behind a storage port, record Supabase as a deployment-only difference |
| 8 | Prisma 7 `migrate dev` no longer runs `generate`. The new `Session` model compiled to "property does not exist" until `pnpm db:generate` | 5 min | Documented; `db:migrate` should chain it |
| 9 | The default shell Node here is 22.12; `engines` said `>=24` but nothing enforced it, so the mock (native TS) died with `ERR_UNKNOWN_FILE_EXTENSION` inside a spawned child | 15 min | `.npmrc` `engine-strict=true` in all three workspaces; tests run under Node 24 |
| 10 | Vitest sets `process.env.BASE_URL='/'`, which the OIDC mock read as its public URL, so discovery returned relative endpoints | 20 min | Mock now reads `MOCK_BASE_URL`; the harness also passes `--base-url` |
| 11 | Nest DI under Vitest needs `emitDecoratorMetadata`, which esbuild does not do; SWC parse errors on decorators until `legacyDecorator` + `decoratorMetadata` are set explicitly | 15 min | `unplugin-swc` with explicit jsc options in `apps/api/vitest.config.mts` |
| 12 | Nx wants `nx sync` (project references) after every new cross-project import; adds noise to every slice | small | Run `nx sync`; consider `sync.applyChanges` |
| 13 | Milestone doc said "no account linking", but the shared specs sign in as dataset personas (`erin` has no identity row, `bob` only GitHub). The contract and the dataset disagreed | 20 min | Silent link on verified email for M1, documented in `docs/04-milestone-1.md`; confirmation step deferred |
| 14 | Prisma `$transaction` on an extended client: the tenant scope has to survive inside it. Worked first time, covered by the invitation-accept test | none | Noted for the benchmark: this is where a hand-rolled guard would typically leak |
| 15 | pnpm resolved newer majors than I had guessed (`@casl/ability` 7, `nodemailer` 10, `zod` 4); per-project `package.json` ranges had to be corrected by hand | 10 min | Always add dependencies with `pnpm add`, never by editing JSON |
| 16 | Two `@playwright/test` copies (benchmark workspace and this one) trip Playwright's duplicate-package guard: `test.describe.configure() ... called here` | 30 min | One Playwright only: this repo has none; `pnpm e2e` runs the benchmark's binary with this repo's config; the adapter takes `Page` from `e2e-shared` |
| 17 | TypeScript 6 (Nx) types `Response.json()` as `unknown`; shared code written on 5.9 stopped compiling here | 5 min | Explicit casts in `e2e-shared/src/mail.ts` |
| 18 | Nx `sync` check fails any non-interactive task (Playwright `webServer`, CI) when a project reference is stale | 10 min | `--skip-sync` on the e2e server commands; `nx sync` after adding imports |
| 19 | shadcn/ui: the CLI assumes a single-app layout (`components.json`, `@/` aliases). In an Nx monorepo I copied the primitives by hand (Button, Input, Select, Card, Alert) onto Tailwind tokens | 15 min | Revisit when the shared `ui` lib is extracted |
| 20 | `process.env.BASE_URL` collision, see 10; Vite proxy fixes the cookie / redirect_uri problem for free: the browser only sees `localhost:4200` | none | n/a |
| 21 | AWS SDK v3 adds CRC32 checksum headers to every upload by default; a browser PUT to a presigned URL cannot compute them and S3-compatible stores reject them | 10 min | `requestChecksumCalculation: 'WHEN_REQUIRED'` on the S3 client |
| 22 | Prisma client extensions cannot make `orgId` optional in create types, so tenant-stamped creates need `as never` (3 places) | small | Commented at each site; revisit with a typed helper |
| 23 | Users are global, so names cannot be read through the tenant client | 15 min | Look them up through this org's memberships, which are scoped |
| 24 | The seeded "now" (2026-10-20) is later than the machine clock; a time-sorted approvals queue buries rows created during tests | 20 min | Queue supports a `?expense=<id>` deep link (a legitimate notification link); the adapter uses it |


## Timings so far

| Step | Time |
|---|---|
| `create-nx-workspace` | 12 s |
| `nx add @nx/nest` + app generator | 20 s |
| `nx add @nx/react` + app generator | 15 s |
| Seed 15 000 expenses + 40 980 audit events + the rest | 7.6 s |
| `nx run-many -t typecheck lint test build` (10 projects, cold cache) | 6.5 s |
