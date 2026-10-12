import { subject } from '@casl/ability';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { type Decision, decide } from '@teamspend/domain-approvals';
import type {
  ExpenseDetails,
  ExpenseListItem,
} from '@teamspend/shared-contracts';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import { toListItem } from '../expenses/expense.mapper';
import { ExpensesService, peopleOf } from '../expenses/expenses.service';
import type { TenantContext } from '../tenancy/tenancy';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class ApprovalsService {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
  ) {}

  /**
   * Everything waiting for a decision, newest submission first. `only` narrows to one expense
   * (a deep link from a notification, and how the e2e adapter finds its row in a 500-row queue).
   * Your own submissions are listed too; they just cannot be decided by you.
   */
  async queue(
    t: TenantContext,
    only: string | undefined,
    limit: number,
  ): Promise<{ items: ExpenseListItem[]; total: number }> {
    const where = {
      status: 'submitted' as const,
      deletedAt: null,
      ...(only && UUID.test(only) ? { id: only } : {}),
    };
    const [rows, total] = await Promise.all([
      t.db.expense.findMany({
        where,
        include: { category: true },
        orderBy: { submittedAt: 'desc' },
        take: limit,
      }),
      t.db.expense.count({ where }),
    ]);
    const people = await peopleOf(
      t,
      rows.map((r) => r.ownerUserId),
    );
    return { items: rows.map((r) => toListItem(r as never, people)), total };
  }

  async decide(
    t: TenantContext,
    id: string,
    decision: Decision,
    note: string | undefined,
    meta: RequestMeta,
  ): Promise<ExpenseDetails> {
    if (!UUID.test(id)) throw new NotFoundException();
    const expense = await t.db.expense.findUnique({ where: { id } });
    if (!expense || expense.deletedAt) throw new NotFoundException();
    // Same rule as reading: someone else's draft is invisible, so deciding it is "not found", not "wrong state".
    const visible = t.ability.can(
      'read',
      subject('Expense', {
        ownerUserId: expense.ownerUserId,
        status: expense.status,
      }),
    );
    if (!visible) throw new NotFoundException();

    const verdict = decide(
      { status: expense.status, ownerUserId: expense.ownerUserId },
      decision,
      {
        actorUserId: t.user.id,
        note,
      },
    );
    if (!verdict.ok) {
      switch (verdict.reason) {
        case 'self_approval':
          throw new ForbiddenException({
            code: 'self_approval',
            message: 'You cannot decide your own expense',
          });
        case 'note_required':
          throw new BadRequestException({
            code: 'note_required',
            message: 'A note is required to reject an expense',
          });
        default:
          throw new ConflictException({
            code: 'invalid_state',
            message: 'Only a submitted expense can be decided',
          });
      }
    }

    const now = new Date();
    await t.db.$transaction(async (db) => {
      // The status guard makes a second, concurrent decision match no row.
      const moved = await db.expense.updateMany({
        where: { id, status: 'submitted' },
        data: {
          status: verdict.next,
          decidedAt: now,
          decidedByUserId: t.user.id,
          decisionNote: note ?? null,
          updatedAt: now,
        },
      });
      if (moved.count !== 1)
        throw new ConflictException({
          code: 'invalid_state',
          message: 'This expense was already decided',
        });
      await this.audit.record(
        db,
        {
          orgId: t.orgId,
          actorUserId: t.user.id,
          action: `expense.${verdict.next === 'approved' ? 'approved' : 'rejected'}`,
          entityType: 'expense',
          entityId: id,
          before: { status: 'submitted' },
          after: { status: verdict.next, decisionNote: note ?? null },
        },
        meta,
      );
    });
    // Read back through the normal path; the decider is a member, so the lookup resolves their email.
    return this.expenses.get(t, id);
  }
}
