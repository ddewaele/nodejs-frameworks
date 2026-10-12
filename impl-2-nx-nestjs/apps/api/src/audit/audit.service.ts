import { Injectable } from '@nestjs/common';
import type { RequestMeta } from '../common/request-meta';

export interface AuditEntry {
  orgId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before?: object | null;
  after?: object | null;
}

/** Anything with `auditEvent.create`: the tenant-scoped client, or a transaction client. */
interface AuditWriter {
  auditEvent: {
    create(args: { data: Record<string, unknown> }): Promise<unknown>;
  };
}

/**
 * FR-AUD-01: one append-only row per state change. Callers pass the client they are already
 * using, so the event commits or rolls back together with the change it describes.
 */
@Injectable()
export class AuditService {
  async record(
    db: AuditWriter,
    entry: AuditEntry,
    meta: RequestMeta,
  ): Promise<void> {
    await db.auditEvent.create({
      data: {
        id: crypto.randomUUID(),
        orgId: entry.orgId,
        actorType: entry.actorUserId ? 'user' : 'system',
        actorId: entry.actorUserId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        before: entry.before ?? undefined,
        after: entry.after ?? undefined,
        ip: meta.ip,
        userAgent: meta.userAgent,
        createdAt: new Date(),
      },
    });
  }
}
