# TeamSpend – Full-Stack TypeScript Benchmark

A reference application implemented five times on different TypeScript stacks, to compare them on the things that matter in real projects: auth, multi-tenancy, persistence, async processing, integrations, testing, observability, deployment, and developer experience.

| Document | Purpose |
|---|---|
| [01-functional-spec.md](01-functional-spec.md) | What every implementation must do. Technology agnostic. |
| [02-evaluation-and-definition-of-done.md](02-evaluation-and-definition-of-done.md) | What "done" means beyond features (tests, docs, CI, ops) and the scoring matrix. |
| [03-shared-fixtures-and-benchmark.md](03-shared-fixtures-and-benchmark.md) | The seed dataset, CSV fixtures, mock servers, shared e2e specs, and load/perf harness that every implementation is measured with. |
| [04-milestones.md](04-milestones.md) | The big picture: all milestones M0 to M13, the order and why, where each requirement lands, the decision gates. |
| [milestones/](milestones/) | One document per milestone: scope, contracts, definition of done, numbers to record. Start with [M1, the vertical slice](milestones/m01-vertical-slice.md). |
| [stacks/README.md](stacks/README.md) | Constants shared by all stacks, the variables each stack changes, and why. |
| [stacks/stack-1-react-router-vercel.md](stacks/stack-1-react-router-vercel.md) | React Router v7 framework mode, Drizzle, Neon, Better Auth, Inngest, Vercel |
| [stacks/stack-2-nx-nestjs-react.md](stacks/stack-2-nx-nestjs-react.md) | Nx, NestJS, React/Vite, Prisma, Supabase Postgres, Auth0, BullMQ, Docker |
| [stacks/stack-3-cloudflare-hono-react.md](stacks/stack-3-cloudflare-hono-react.md) | Hono, React/Vite, Drizzle, D1, Queues, Workflows, R2, Durable Objects |
| [stacks/stack-4-tanstack-start-convex.md](stacks/stack-4-tanstack-start-convex.md) | TanStack Start, Convex, Clerk |
| [stacks/stack-5-aws-sst-hono-react.md](stacks/stack-5-aws-sst-hono-react.md) | Hono on Lambda, React/Vite, Drizzle, Aurora Serverless v2, SQS, Step Functions, Cognito, SST |

## Suggested repository layout for the implementations

```
nodejs-frameworks/
  docs/                   # this folder
  impl-1-react-router/    # each implementation is its own monorepo
  impl-2-nx-nestjs/
  impl-3-cloudflare/
  impl-4-convex/
  impl-5-aws-sst/
  shared-fixtures/        # CSV fixtures, seed dataset definition, mock servers (Google, Slack, OIDC)
  benchmark/              # k6 scripts, Lighthouse CI config, result collection, BENCHMARK.md template
```

Keeping the fixtures and mock servers outside the implementations guarantees all five are measured against the same inputs.

## Order of work

1. Build `shared-fixtures` and `benchmark` first, in the order given in [03-shared-fixtures-and-benchmark.md](03-shared-fixtures-and-benchmark.md).
2. Implement stack 2 (the long-running container) first as the control group, or stack 1 if speed to a first result matters more.
3. Fill in `BENCHMARK.md` per implementation as you go, not at the end.
