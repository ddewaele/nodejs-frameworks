// Printed once by `pnpm dev`, so nobody has to remember ports and personas.
console.log(`
TeamSpend, stack 2 (Nx + NestJS + React)

  app   http://localhost:4200    sign in as user:alice (owner), user:bob (approver), user:carol (member)
  api   http://localhost:3000    /healthz  /readyz  /api/...
  idp   http://localhost:4400    mock Google sign-in
  mail  http://localhost:8125    Mailpit (invitation emails)

  Ctrl+C stops everything. Postgres, Mailpit and S3 keep running in Docker (pnpm infra:down stops them).
`);
