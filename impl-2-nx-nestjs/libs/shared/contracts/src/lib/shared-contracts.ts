import { z } from 'zod';

/** Roles in an organisation (spec 01 §3). Exactly one owner per org. */
export const ROLES = ['owner', 'admin', 'approver', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Roles an invitation can grant. Ownership is only ever transferred, never invited. */
export const INVITABLE_ROLES = ['admin', 'approver', 'member'] as const;

export const CURRENCIES = ['EUR', 'USD', 'GBP'] as const;

export const createOrgInput = z.object({
  name: z.string().trim().min(2).max(60),
  baseCurrency: z.enum(CURRENCIES),
});
export type CreateOrgInput = z.infer<typeof createOrgInput>;

export const inviteInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(INVITABLE_ROLES),
});
export type InviteInput = z.infer<typeof inviteInput>;

export interface OrgSummary {
  id: string;
  slug: string;
  name: string;
  baseCurrency: string;
  role: Role;
}

export interface MemberRow {
  userId: string;
  email: string;
  displayName: string;
  role: Role;
}

export interface InvitationPreview {
  orgName: string;
  email: string;
  role: Role;
}
