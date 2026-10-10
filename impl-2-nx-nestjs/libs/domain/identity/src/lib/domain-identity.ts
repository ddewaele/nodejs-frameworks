import { createHash, randomBytes } from 'node:crypto';

/** Opaque random token for cookies and links. 256 bits, URL-safe. */
export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only the hash of a session or invitation token is ever stored. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** PKCE (RFC 7636, S256). */
export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString('base64url');
  return {
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
  };
}

export interface OidcClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  locale?: string;
}

export interface Profile {
  provider: 'google';
  providerAccountId: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  locale: string;
}

export type ProfileRejection = 'email_missing' | 'email_unverified';

/**
 * Turns verified id_token claims into the profile we create a user from.
 * An unverified email is rejected: we match and invite by email, so it must be proven.
 */
export function profileFromClaims(
  claims: OidcClaims,
): Profile | { rejected: ProfileRejection } {
  if (!claims.email) return { rejected: 'email_missing' };
  if (claims.email_verified !== true) return { rejected: 'email_unverified' };
  const email = claims.email.trim().toLowerCase();
  return {
    provider: 'google',
    providerAccountId: claims.sub,
    email,
    displayName: claims.name?.trim() || email.split('@')[0] || email,
    avatarUrl: claims.picture ?? null,
    locale: claims.locale?.slice(0, 2) || 'en',
  };
}

export const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = 'ts_session';
