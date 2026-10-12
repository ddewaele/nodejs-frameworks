import { config } from '@teamspend/e2e-shared/playwright.base';

const root = new URL('../../', import.meta.url).pathname;
const mocks = new URL('../../../shared-fixtures/mocks/', import.meta.url)
  .pathname;
const BASE_URL = 'http://localhost:4200';

const base = config({
  adapter: new URL('./adapter.ts', import.meta.url).pathname,
  baseURL: BASE_URL,
});

// Everything the specs need besides Postgres and Mailpit (`pnpm infra:up`): both mocks, the API, the web app.
// Locally an already-running server is reused; in CI everything is started fresh.
const reuseExistingServer = !process.env.CI;

export default {
  ...base,
  webServer: [
    {
      command: 'node src/main.ts',
      cwd: `${mocks}oidc`,
      url: 'http://localhost:4400/__health',
      reuseExistingServer,
    },
    {
      command: 'node src/main.ts',
      cwd: `${mocks}webhook-target`,
      url: 'http://localhost:4401/__health',
      reuseExistingServer,
    },
    {
      command:
        'npx nx build api --skip-sync && node --env-file=.env apps/api/dist/main.js',
      cwd: root,
      url: 'http://localhost:3000/readyz',
      reuseExistingServer,
      timeout: 120_000,
    },
    {
      command: 'npx nx dev web --skip-sync',
      cwd: root,
      url: BASE_URL,
      reuseExistingServer,
      timeout: 60_000,
    },
  ],
};
