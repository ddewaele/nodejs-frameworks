import { type ChildProcess, spawn } from 'node:child_process';
import type { INestApplication } from '@nestjs/common';

export const MOCK_OIDC_PORT = 4410;
const MOCK_DIR = new URL(
  '../../../../../shared-fixtures/mocks/oidc/',
  import.meta.url,
);

/** Runs the real OIDC mock from shared-fixtures on its own port, so tests never depend on a shared one. */
export async function startOidcMock(): Promise<{
  url: string;
  stop: () => void;
  config: (c: object) => Promise<void>;
}> {
  const child: ChildProcess = spawn(
    'node',
    [
      'src/main.ts',
      '--port',
      String(MOCK_OIDC_PORT),
      '--base-url',
      `http://localhost:${MOCK_OIDC_PORT}`,
    ],
    {
      cwd: MOCK_DIR.pathname,
      stdio: 'ignore',
    },
  );
  const url = `http://localhost:${MOCK_OIDC_PORT}`;
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${url}/__health`)).ok) break;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (i === 99) throw new Error('OIDC mock did not start');
  }
  return {
    url,
    stop: () => child.kill(),
    config: async (c) => {
      await fetch(`${url}/__inspect/config`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(c),
      });
    },
  };
}

/** Minimal cookie jar + manual-redirect fetch: the BFF flow is driven exactly as a browser would. */
export class Browser {
  private readonly jar = new Map<string, string>();
  constructor(private readonly api: string) {}

  private absorb(res: Response): void {
    for (const line of res.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const i = pair?.indexOf('=') ?? -1;
      if (!pair || i < 1) continue;
      const value = pair.slice(i + 1);
      if (value === '' || /max-age=0|expires=thu, 01 jan 1970/i.test(line))
        this.jar.delete(pair.slice(0, i));
      else this.jar.set(pair.slice(0, i), value);
    }
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const target = url.startsWith('http') ? url : `${this.api}${url}`;
    const cookie = [...this.jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const res = await fetch(target, {
      ...init,
      redirect: 'manual',
      headers: {
        ...(init.headers as Record<string, string>),
        ...(cookie && new URL(target).origin === this.api ? { cookie } : {}),
      },
    });
    if (new URL(target).origin === this.api) this.absorb(res);
    return res;
  }

  /** Full sign-in through the mock IdP. Returns the final redirect location on the app. */
  async signIn(
    idp: string,
    userKey: string,
    decision: 'approve' | 'deny' = 'approve',
  ): Promise<string> {
    const login = await this.request('/api/auth/google/login');
    const authorize = new URL(login.headers.get('location') ?? '');
    // The IdP renders a form; submit it the way the browser would.
    const form = new URLSearchParams(authorize.searchParams);
    form.set('user', userKey);
    form.set('decision', decision);
    const posted = await fetch(`${idp}/google/authorize`, {
      method: 'POST',
      redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    const back = new URL(posted.headers.get('location') ?? '');
    const callback = await this.request(
      `${this.api}${back.pathname}${back.search}`,
    );
    return callback.headers.get('location') ?? '';
  }
}

export async function bootApp(
  oidcIssuer: string,
): Promise<{ app: INestApplication; url: string }> {
  process.env.OIDC_ISSUER = oidcIssuer;
  // Imported after the environment is set, because config is read at module load.
  const { Test } = await import('@nestjs/testing');
  const { AppModule } = await import('../app/app.module');
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api', { exclude: ['healthz', 'readyz'] });
  await app.listen(0);
  const url = await app.getUrl();
  return { app, url: url.replace('[::1]', 'localhost') };
}
