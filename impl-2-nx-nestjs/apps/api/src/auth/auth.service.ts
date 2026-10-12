import { Inject, Injectable } from '@nestjs/common';
import {
  createPkce,
  hashToken,
  type OidcClaims,
  profileFromClaims,
  randomToken,
  SESSION_TTL_MS,
} from '@teamspend/domain-identity';
import type { PrismaClient } from '@teamspend/infra-prisma';
import { createRemoteJWKSet, jwtVerify, SignJWT } from 'jose';
import { config } from '../config/config';
import { PRISMA } from '../prisma/prisma.module';

interface Discovery {
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  issuer: string;
}

export interface FlowState {
  state: string;
  nonce: string;
  verifier: string;
  /** Where to send the browser after sign-in, e.g. an invitation link. Always a same-site path. */
  returnTo?: string;
}

/** Only same-site absolute paths: `/x` is fine, `//evil.test`, `/\\evil.test` and `https://...` are not. */
export function safeReturnTo(value: unknown): string | undefined {
  return typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(value)
    ? value
    : undefined;
}

export type SignInFailure =
  'denied' | 'email_missing' | 'email_unverified' | 'email_in_use' | 'failed';

export const REDIRECT_PATH = '/api/auth/google/callback';
const FLOW_TTL_S = 600;
const secret = new TextEncoder().encode(config.sessionSecret);

@Injectable()
export class AuthService {
  private discovery?: Promise<Discovery>;
  private jwks?: ReturnType<typeof createRemoteJWKSet>;

  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private async discover(): Promise<Discovery> {
    this.discovery ??= fetch(
      `${config.oidc.issuer}/.well-known/openid-configuration`,
    )
      .then((r) => {
        if (!r.ok) throw new Error(`OIDC discovery failed: ${r.status}`);
        return r.json() as Promise<Discovery>;
      })
      .catch((e) => {
        this.discovery = undefined; // do not cache a failure
        throw e;
      });
    return this.discovery;
  }

  /** Builds the authorize URL and the signed state cookie value for the browser. */
  async begin(returnTo?: string): Promise<{ url: string; flowCookie: string }> {
    const d = await this.discover();
    const { verifier, challenge } = createPkce();
    const flow: FlowState = {
      state: randomToken(),
      nonce: randomToken(),
      verifier,
      returnTo: safeReturnTo(returnTo),
    };
    const url = new URL(d.authorization_endpoint);
    url.search = new URLSearchParams({
      client_id: config.oidc.clientId,
      redirect_uri: `${config.appBaseUrl}${REDIRECT_PATH}`,
      response_type: 'code',
      scope: 'openid email profile',
      state: flow.state,
      nonce: flow.nonce,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    }).toString();
    const flowCookie = await new SignJWT({ ...flow })
      .setProtectedHeader({ alg: 'HS256' })
      .setExpirationTime(`${FLOW_TTL_S}s`)
      .sign(secret);
    return { url: url.toString(), flowCookie };
  }

  async complete(
    query: { code?: string; state?: string; error?: string },
    flowCookie: string | undefined,
  ): Promise<
    { sessionToken: string; returnTo: string } | { failure: SignInFailure }
  > {
    if (query.error)
      return { failure: query.error === 'access_denied' ? 'denied' : 'failed' };
    try {
      if (!flowCookie || !query.code || !query.state)
        return { failure: 'failed' };
      const { payload } = await jwtVerify(flowCookie, secret, {
        algorithms: ['HS256'],
      });
      const flow = payload as unknown as FlowState;
      if (flow.state !== query.state) return { failure: 'failed' };

      const d = await this.discover();
      const body = new URLSearchParams({
        grant_type: 'authorization_code',
        code: query.code,
        redirect_uri: `${config.appBaseUrl}${REDIRECT_PATH}`,
        client_id: config.oidc.clientId,
        code_verifier: flow.verifier,
      });
      if (config.oidc.clientSecret)
        body.set('client_secret', config.oidc.clientSecret);
      const res = await fetch(d.token_endpoint, { method: 'POST', body });
      if (!res.ok) return { failure: 'failed' };
      const { id_token } = (await res.json()) as { id_token: string };

      this.jwks ??= createRemoteJWKSet(new URL(d.jwks_uri));
      const { payload: claims } = await jwtVerify(id_token, this.jwks, {
        issuer: d.issuer,
        audience: config.oidc.clientId,
      });
      if (claims.nonce !== flow.nonce) return { failure: 'failed' };

      const profile = profileFromClaims(claims as unknown as OidcClaims);
      if ('rejected' in profile) return { failure: profile.rejected };
      const userId = await this.findOrCreateUser(profile);
      if (!userId) return { failure: 'email_in_use' };
      return {
        sessionToken: await this.startSession(userId),
        returnTo: safeReturnTo(flow.returnTo) ?? '/',
      };
    } catch {
      return { failure: 'failed' };
    }
  }

  /**
   * First sign-in creates the user. A verified email that already belongs to a user (a dataset
   * persona, or someone who signed in with another provider) links this Google identity to it.
   * M1 links silently; FR-IAM-01's explicit confirmation step arrives with GitHub support.
   * An email whose user already has a *different* Google account is refused.
   */
  private async findOrCreateUser(
    p: ReturnType<typeof profileFromClaims> & { email: string },
  ): Promise<string | null> {
    if ('rejected' in p) return null;
    const known = await this.prisma.identity.findUnique({
      where: {
        provider_providerAccountId: {
          provider: p.provider,
          providerAccountId: p.providerAccountId,
        },
      },
    });
    if (known) return known.userId;
    const sameEmail = await this.prisma.user.findUnique({
      where: { email: p.email },
      include: { identities: { where: { provider: p.provider } } },
    });
    if (sameEmail) {
      if (sameEmail.identities.length > 0) return null;
      await this.prisma.identity.create({
        data: {
          provider: p.provider,
          providerAccountId: p.providerAccountId,
          userId: sameEmail.id,
        },
      });
      return sameEmail.id;
    }
    const user = await this.prisma.user.create({
      data: {
        id: crypto.randomUUID(),
        email: p.email,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        locale: p.locale,
        timezone: 'UTC',
        createdAt: new Date(),
        identities: {
          create: {
            provider: p.provider,
            providerAccountId: p.providerAccountId,
          },
        },
      },
    });
    return user.id;
  }

  async startSession(userId: string): Promise<string> {
    const token = randomToken();
    const now = new Date();
    await this.prisma.session.create({
      data: {
        idHash: hashToken(token),
        userId,
        createdAt: now,
        expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
      },
    });
    return token;
  }

  async userForSession(token: string) {
    const session = await this.prisma.session.findUnique({
      where: { idHash: hashToken(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt < new Date()) return null;
    return session.user;
  }

  async endSession(token: string): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { idHash: hashToken(token) },
    });
  }
}
