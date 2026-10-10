# shared-fixtures

Inputs and test doubles that must be identical across all five TeamSpend implementations. See
[docs/03-shared-fixtures-and-benchmark.md](../docs/03-shared-fixtures-and-benchmark.md).

pnpm monorepo, Node 24 (TypeScript runs natively, no build step), Biome, Vitest.

```sh
nvm use            # Node 24
pnpm install
pnpm test          # all packages
pnpm typecheck
pnpm lint          # biome check; `pnpm format` fixes
pnpm dataset:verify
```

| Package | What | Status |
|---|---|---|
| `dataset/` | Seeded generator, verifier and the committed JSON in `dataset/data/` | done |
| `mocks/_kit` | Shared mock conventions (`/__inspect/*`, `/__health`, `--port`) | done |
| `mocks/oidc` | Google- and GitHub-shaped IdP, port 4400 | done |
| `mocks/webhook-target` | HMAC-verifying webhook receiver, port 4401 | done |
| `mocks/google-sheets` `slack` `fx-rates` | ports 4402, 4403, 4404 | when the features are reached |
| `csv/`, `compose/`, `api-consumer-tests/` | | later, in the order of the spec's build order |

## Dataset

`pnpm dataset:generate` is deterministic (seed `20261010`) and only needs re-running when the spec
changes. `pnpm dataset:verify` checks checksums against `manifest.json`, referential integrity,
the spec §5.2 invariants and the §1.4 distribution rules, and it is also a Vitest test, as is a
check that regenerating reproduces the committed files byte for byte.

`dataset/data/receipts/` holds 40 real sample files (JPEG, PNG, HEIC, PDF). They are created once by
`pnpm --filter @teamspend/dataset receipts` (uses macOS `sips` for JPEG/HEIC), committed and
checksummed. Do not re-run it unless you intend to regenerate the dataset too.

Implementations should import `@teamspend/dataset` (or read the JSON directly), never generate data.
Secrets in `*.secrets.json` and in `integrations.json` `config.secrets` are test-only plaintext;
implementations encrypt or hash them when seeding.

Known gaps against the spec text: the dataset has no soft-deleted expenses, and webhook delivery logs
are not seeded.

## Running the mocks

```sh
pnpm --filter @teamspend/mock-oidc start --port 4400 --base-url http://localhost:4400
pnpm --filter @teamspend/mock-webhook-target start --port 4401
```

Every mock exposes `GET /__health`, `GET /__inspect/requests`, `DELETE /__inspect/reset`,
`GET|POST /__inspect/config`.
