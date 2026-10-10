import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createPkce,
  hashToken,
  profileFromClaims,
  randomToken,
} from './domain-identity.ts';

describe('tokens', () => {
  it('are unique and hash deterministically', () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(hashToken('a')).toBe(hashToken('a'));
    expect(hashToken('a')).not.toBe(hashToken('b'));
  });

  it('pkce challenge is the S256 of the verifier', () => {
    const { verifier, challenge } = createPkce();
    expect(challenge).toBe(
      createHash('sha256').update(verifier).digest('base64url'),
    );
  });
});

describe('profileFromClaims', () => {
  it('maps a verified google profile and lower-cases the email', () => {
    expect(
      profileFromClaims({
        sub: '1',
        email: 'Ada@Example.com',
        email_verified: true,
        name: 'Ada',
      }),
    ).toMatchObject({
      providerAccountId: '1',
      email: 'ada@example.com',
      displayName: 'Ada',
    });
  });

  it('rejects missing or unverified emails', () => {
    expect(profileFromClaims({ sub: '1' })).toEqual({
      rejected: 'email_missing',
    });
    expect(
      profileFromClaims({ sub: '1', email: 'a@b.c', email_verified: false }),
    ).toEqual({
      rejected: 'email_unverified',
    });
  });
});
