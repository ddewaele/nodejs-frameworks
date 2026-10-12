import {
  AbilityBuilder,
  createMongoAbility,
  type ForcedSubject,
  type MongoAbility,
} from '@casl/ability';
import type { Role } from '@teamspend/shared-contracts';

/** FR-ORG-01: seeded into every new organisation. */
export const DEFAULT_CATEGORIES = [
  { name: 'Travel', colour: '#2563eb' },
  { name: 'Meals', colour: '#f97316' },
  { name: 'Accommodation', colour: '#8b5cf6' },
  { name: 'Software', colour: '#0ea5e9' },
  { name: 'Office', colour: '#64748b' },
  { name: 'Other', colour: '#94a3b8' },
] as const;

/** `Hooli` becomes `hooli`; `Acme & Sons, Ltd.` becomes `acme-sons-ltd`. Empty results fall back to `org`. */
export function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || 'org';
}

/** First free slug: `hooli`, `hooli-2`, `hooli-3`, ... */
export function nextFreeSlug(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

/** FR-ORG-02: single-use link valid for 7 days. */
export const INVITATION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired';
export type InvitationProblem = 'used' | 'revoked' | 'expired';

/** Why an invitation cannot be accepted right now, or null when it can. */
export function invitationProblem(
  inv: { status: InvitationStatus; expiresAt: Date },
  now: Date,
): InvitationProblem | null {
  if (inv.status === 'accepted') return 'used';
  if (inv.status === 'revoked') return 'revoked';
  if (inv.status === 'expired' || inv.expiresAt.getTime() <= now.getTime())
    return 'expired';
  return null;
}

export type Action =
  'create' | 'read' | 'update' | 'delete' | 'submit' | 'approve' | 'manage';
export type Subject =
  'Expense' | 'Member' | 'Invitation' | 'Category' | 'Organisation';
export interface ExpenseFacts {
  ownerUserId: string;
  status: string;
}
/** Check an instance with `subject('Expense', facts)`; check a whole class with the plain subject name. */
export type Ability = MongoAbility<
  [Action, Subject | (ExpenseFacts & ForcedSubject<'Expense'>)]
>;

/**
 * What a user may do inside one organisation (spec 01 §3). Built per request from the membership.
 * Pure: no framework and no I/O, so the whole role matrix is unit-testable.
 */
export function abilityFor(role: Role, userId: string): Ability {
  const { can, cannot, build } = new AbilityBuilder<Ability>(
    createMongoAbility,
  );

  // Member: own expenses only.
  can('read', 'Member');
  can('read', 'Category');
  can('create', 'Expense');
  can('read', 'Expense', { ownerUserId: userId });
  can('update', 'Expense', { ownerUserId: userId, status: 'draft' });
  can('submit', 'Expense', { ownerUserId: userId, status: 'draft' });

  if (role === 'approver' || role === 'admin' || role === 'owner') {
    // Others' drafts are private to their owner until submitted.
    can('read', 'Expense', { status: { $ne: 'draft' } });
    can('approve', 'Expense', { status: 'submitted' });
    cannot('approve', 'Expense', { ownerUserId: userId }).because(
      'No self-approval',
    );
  }
  if (role === 'admin' || role === 'owner') {
    can('manage', 'Member');
    can('manage', 'Invitation');
    can('manage', 'Category');
  }
  if (role === 'owner') {
    can('delete', 'Organisation');
  }
  return build();
}
