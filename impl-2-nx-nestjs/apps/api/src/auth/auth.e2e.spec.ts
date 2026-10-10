import type { INestApplication } from '@nestjs/common';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  Browser,
  bootApp,
  MOCK_OIDC_PORT,
  startOidcMock,
} from '../testing/harness';

try {
  process.loadEnvFile(new URL('../../../../.env', import.meta.url));
} catch {
  /* DATABASE_URL may come from the environment */
}

// Real Nest app + real Postgres (seeded) + the real OIDC mock from shared-fixtures.
describe.runIf(process.env.DATABASE_URL)('OIDC sign-in (BFF session)', () => {
  let mock: Awaited<ReturnType<typeof startOidcMock>>;
  let app: INestApplication;
  let api: string;

  beforeAll(async () => {
    mock = await startOidcMock();
    ({ app, url: api } = await bootApp(`${mock.url}/google`));
    // The redirect_uri the app builds uses APP_BASE_URL; point it at this ephemeral server.
  });
  afterAll(async () => {
    await app?.close();
    mock?.stop();
  });
  beforeEach(() => mock.config({ denyNext: false, emailVerified: true }));

  const browser = () => new Browser(api);

  it('rejects anonymous calls to protected routes, but not to health', async () => {
    const b = browser();
    expect((await b.request('/api/me')).status).toBe(401);
    expect((await b.request('/healthz')).status).toBe(200);
  });

  it('first sign-in creates the user and a session; logout ends it', async () => {
    const b = browser();
    const email = `newcomer-${MOCK_OIDC_PORT}@example.test`;
    expect(email).toBeTruthy();
    await b.signIn(mock.url, 'user:newcomer');
    const me = await b.request('/api/me');
    expect(me.status).toBe(200);
    const body = (await me.json()) as { email: string; orgs: unknown[] };
    expect(body.email).toContain('newcomer');
    expect(body.orgs).toEqual([]);

    expect(
      (await b.request('/api/auth/logout', { method: 'POST' })).status,
    ).toBe(204);
    expect((await b.request('/api/me')).status).toBe(401);
  });

  it('signs a seeded user in to their existing account and org memberships', async () => {
    const b = browser();
    await b.signIn(mock.url, 'user:alice');
    const body = (await (await b.request('/api/me')).json()) as {
      email: string;
      orgs: { slug: string; role: string }[];
    };
    expect(body.email).toBe('alice@example.test');
    expect(body.orgs.map((o) => o.slug)).toContain('acme');
  });

  it('is idempotent: signing in twice does not create a second user', async () => {
    const first = browser();
    const second = browser();
    await first.signIn(mock.url, 'user:newcomer');
    await second.signIn(mock.url, 'user:newcomer');
    const a = (await (await first.request('/api/me')).json()) as { id: string };
    const c = (await (await second.request('/api/me')).json()) as {
      id: string;
    };
    expect(a.id).toBe(c.id);
  });

  it('reports a denied consent without creating a session', async () => {
    const b = browser();
    const where = await b.signIn(mock.url, 'user:alice', 'deny');
    expect(where).toContain('error=denied');
    expect((await b.request('/api/me')).status).toBe(401);
  });

  it('refuses an unverified email', async () => {
    await mock.config({ emailVerified: false });
    const b = browser();
    const where = await b.signIn(mock.url, 'user:alice');
    expect(where).toContain('error=email_unverified');
    expect((await b.request('/api/me')).status).toBe(401);
  });

  it('rejects a callback whose state does not match the flow cookie', async () => {
    const b = browser();
    await b.request('/api/auth/google/login');
    const res = await b.request(
      '/api/auth/google/callback?code=x&state=forged',
    );
    expect(res.headers.get('location')).toContain('error=failed');
  });
});
