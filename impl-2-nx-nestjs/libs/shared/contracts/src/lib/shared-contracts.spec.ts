import { describe, expect, it } from 'vitest';
import { createOrgInput, inviteInput } from './shared-contracts.ts';

describe('contracts', () => {
  it('normalises invitation emails and refuses the owner role', () => {
    expect(
      inviteInput.parse({ email: ' Erin@Example.TEST ', role: 'member' }).email,
    ).toBe('erin@example.test');
    expect(
      inviteInput.safeParse({ email: 'a@b.co', role: 'owner' }).success,
    ).toBe(false);
  });

  it('requires a supported base currency', () => {
    expect(
      createOrgInput.safeParse({ name: 'Hooli', baseCurrency: 'XXX' }).success,
    ).toBe(false);
    expect(
      createOrgInput.parse({ name: ' Hooli ', baseCurrency: 'EUR' }).name,
    ).toBe('Hooli');
  });
});
