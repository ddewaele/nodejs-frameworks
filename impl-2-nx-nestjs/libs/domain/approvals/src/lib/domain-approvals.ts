import { canTransition } from '@teamspend/domain-expenses';
import type { ExpenseStatus } from '@teamspend/shared-contracts';

export type Decision = 'approve' | 'reject';
export type DecisionRefusal =
  'not_submitted' | 'self_approval' | 'note_required';

/**
 * FR-APR-02/03 and the rule "no self-approval" (spec 01 §5.2). The role check is CASL's job; this is
 * the business rule, kept independent of it so it still holds if a caller forgets the guard.
 */
export function decide(
  expense: { status: ExpenseStatus; ownerUserId: string },
  decision: Decision,
  input: { actorUserId: string; note?: string | undefined },
):
  | { ok: true; next: 'approved' | 'rejected' }
  | { ok: false; reason: DecisionRefusal } {
  const next = decision === 'approve' ? 'approved' : 'rejected';
  if (!canTransition(expense.status, next))
    return { ok: false, reason: 'not_submitted' };
  if (expense.ownerUserId === input.actorUserId)
    return { ok: false, reason: 'self_approval' };
  if (decision === 'reject' && !input.note?.trim())
    return { ok: false, reason: 'note_required' };
  return { ok: true, next };
}
