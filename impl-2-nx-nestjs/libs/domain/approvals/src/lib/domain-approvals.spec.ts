import { describe, expect, it } from 'vitest';
import { decide } from './domain-approvals.ts';

const submitted = { status: 'submitted', ownerUserId: 'owner' } as const;

describe('decide', () => {
  it('lets someone else approve or reject a submitted expense', () => {
    expect(decide(submitted, 'approve', { actorUserId: 'boss' })).toEqual({
      ok: true,
      next: 'approved',
    });
    expect(
      decide(submitted, 'reject', { actorUserId: 'boss', note: 'No receipt' }),
    ).toEqual({ ok: true, next: 'rejected' });
  });
  it('never lets the owner decide', () => {
    expect(decide(submitted, 'approve', { actorUserId: 'owner' })).toEqual({
      ok: false,
      reason: 'self_approval',
    });
  });
  it('only decides submitted expenses', () => {
    expect(
      decide({ status: 'draft', ownerUserId: 'o' }, 'approve', {
        actorUserId: 'b',
      }),
    ).toEqual({ ok: false, reason: 'not_submitted' });
    expect(
      decide({ status: 'approved', ownerUserId: 'o' }, 'reject', {
        actorUserId: 'b',
        note: 'x',
      }),
    ).toEqual({ ok: false, reason: 'not_submitted' });
  });
  it('requires a note to reject', () => {
    expect(decide(submitted, 'reject', { actorUserId: 'boss' })).toEqual({
      ok: false,
      reason: 'note_required',
    });
    expect(
      decide(submitted, 'reject', { actorUserId: 'boss', note: '  ' }),
    ).toEqual({ ok: false, reason: 'note_required' });
  });
});
