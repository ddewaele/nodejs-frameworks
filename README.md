# nodejs-frameworks

TeamSpend: one reference application, implemented five times on different TypeScript stacks, to compare them.

Start with [docs/README.md](docs/README.md).

## Run an implementation

Every implementation answers the same pnpm commands ([docs/02 §1.8](docs/02-evaluation-and-definition-of-done.md#18-command-contract)). From its folder, with Node 24:

```sh
pnpm bootstrap   # once: install, start local services, migrate, seed
pnpm dev         # everything needed to use the app in a browser; Ctrl+C stops it
pnpm verify      # the full gate: check, integration tests, shared e2e specs
```

| Implementation | Status | Folder README |
|---|---|---|
| 2 Nx + NestJS + React | milestone 1 passes | [impl-2-nx-nestjs](impl-2-nx-nestjs/README.md) |
| 1, 3, 4, 5 | not started | |
