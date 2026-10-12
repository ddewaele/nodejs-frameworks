import { subject } from '@casl/ability';
import { describe, expect, it } from 'vitest';
import {
  abilityFor,
  invitationProblem,
  nextFreeSlug,
  slugify,
} from './domain-organisations.ts';

describe('slugs', () => {
  it('lower-cases and hyphenates', () => {
    expect(slugify('Hooli')).toBe('hooli');
    expect(slugify('  Acme & Sons, Ltd. ')).toBe('acme-sons-ltd');
    expect(slugify('Café Zürich')).toBe('cafe-zurich');
    expect(slugify('!!!')).toBe('org');
  });

  it('picks the next free one', () => {
    expect(nextFreeSlug('hooli', new Set())).toBe('hooli');
    expect(nextFreeSlug('hooli', new Set(['hooli', 'hooli-2']))).toBe(
      'hooli-3',
    );
  });
});

describe('invitationProblem', () => {
  const future = new Date('2030-01-01');
  const now = new Date('2026-10-20');
  it('accepts only pending, unexpired invitations', () => {
    expect(
      invitationProblem({ status: 'pending', expiresAt: future }, now),
    ).toBeNull();
    expect(invitationProblem({ status: 'pending', expiresAt: now }, now)).toBe(
      'expired',
    );
    expect(
      invitationProblem({ status: 'accepted', expiresAt: future }, now),
    ).toBe('used');
    expect(
      invitationProblem({ status: 'revoked', expiresAt: future }, now),
    ).toBe('revoked');
  });
});

describe('abilityFor', () => {
  const me = 'u1';
  const mine = subject('Expense', { ownerUserId: me, status: 'submitted' });
  const theirs = subject('Expense', { ownerUserId: 'u2', status: 'submitted' });

  it('members see only their own expenses and cannot approve', () => {
    const a = abilityFor('member', me);
    expect(a.can('read', mine)).toBe(true);
    expect(a.can('read', theirs)).toBe(false);
    expect(a.can('approve', theirs)).toBe(false);
    expect(a.can('manage', 'Invitation')).toBe(false);
  });

  it('approvers see submitted expenses of others, but not their drafts', () => {
    const a = abilityFor('approver', me);
    expect(a.can('read', theirs)).toBe(true);
    expect(
      a.can('read', subject('Expense', { ownerUserId: 'u2', status: 'draft' })),
    ).toBe(false);
    expect(
      a.can('read', subject('Expense', { ownerUserId: me, status: 'draft' })),
    ).toBe(true);
  });

  it('approvers approve others, never themselves', () => {
    const a = abilityFor('approver', me);
    expect(a.can('approve', theirs)).toBe(true);
    expect(a.can('approve', mine)).toBe(false);
    expect(
      a.can(
        'approve',
        subject('Expense', { ownerUserId: 'u2', status: 'draft' }),
      ),
    ).toBe(false);
  });

  it('admins manage members and invitations; only owners delete the org', () => {
    expect(abilityFor('admin', me).can('manage', 'Invitation')).toBe(true);
    expect(abilityFor('admin', me).can('delete', 'Organisation')).toBe(false);
    expect(abilityFor('owner', me).can('delete', 'Organisation')).toBe(true);
  });
});
