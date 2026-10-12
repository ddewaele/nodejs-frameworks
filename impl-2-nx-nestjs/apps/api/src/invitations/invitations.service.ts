import {
  BadGatewayException,
  ConflictException,
  GoneException,
  Inject,
  Injectable,
  NotFoundException,
  ForbiddenException,
} from '@nestjs/common';
import {
  INVITATION_TTL_MS,
  invitationProblem,
} from '@teamspend/domain-organisations';
import { hashToken, randomToken } from '@teamspend/domain-identity';
import { forOrg, type PrismaClient } from '@teamspend/infra-prisma';
import type {
  InvitationPreview,
  InviteInput,
  Role,
} from '@teamspend/shared-contracts';
import type { SessionUser } from '../auth/auth.guard';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import { MailService } from '../mail/mail.service';
import { PRISMA } from '../prisma/prisma.module';
import type { TenantContext } from '../tenancy/tenancy';

export interface InvitationRow {
  id: string;
  email: string;
  role: Role;
  expiresAt: Date;
}

const PROBLEM_MESSAGE = {
  used: 'This invitation has already been used',
  revoked: 'This invitation was withdrawn',
  expired: 'This invitation has expired',
} as const;

@Injectable()
export class InvitationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  /** FR-ORG-02. A new invitation to the same address replaces the pending one. */
  async invite(
    t: TenantContext,
    input: InviteInput,
    meta: RequestMeta,
  ): Promise<InvitationRow> {
    const already = await t.db.membership.findFirst({
      where: { user: { email: input.email } },
    });
    if (already)
      throw new ConflictException({
        code: 'already_member',
        message: 'That person is already a member',
      });

    const token = randomToken();
    const now = new Date();
    const invitation = await t.db.$transaction(async (db) => {
      const stale = await db.invitation.findMany({
        where: { email: input.email, status: 'pending' },
      });
      for (const old of stale) {
        await db.invitation.update({
          where: { id: old.id },
          data: { status: 'revoked' },
        });
        await this.audit.record(
          db,
          {
            orgId: t.orgId,
            actorUserId: t.user.id,
            action: 'invitation.revoked',
            entityType: 'invitation',
            entityId: old.id,
            before: { status: 'pending' },
            after: { status: 'revoked' },
          },
          meta,
        );
      }
      const created = await db.invitation.create({
        data: {
          id: crypto.randomUUID(),
          email: input.email,
          role: input.role,
          tokenHash: hashToken(token),
          invitedByUserId: t.user.id,
          createdAt: now,
          expiresAt: new Date(now.getTime() + INVITATION_TTL_MS),
          status: 'pending',
        } as never, // orgId is stamped by the tenant scope
      });
      await this.audit.record(
        db,
        {
          orgId: t.orgId,
          actorUserId: t.user.id,
          action: 'invitation.created',
          entityType: 'invitation',
          entityId: created.id,
          after: { email: input.email, role: input.role },
        },
        meta,
      );
      return created;
    });

    try {
      await this.mail.sendInvitation({
        to: input.email,
        orgName: t.name,
        inviterName: t.user.displayName,
        role: input.role,
        token,
      });
    } catch {
      // Do not leave a live link nobody received.
      await t.db.invitation.update({
        where: { id: invitation.id },
        data: { status: 'revoked' },
      });
      throw new BadGatewayException({
        code: 'mail_failed',
        message: 'The invitation email could not be sent',
      });
    }
    return {
      id: invitation.id,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    };
  }

  async pending(t: TenantContext): Promise<InvitationRow[]> {
    const rows = await t.db.invitation.findMany({
      where: { status: 'pending', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      email: r.email,
      role: r.role,
      expiresAt: r.expiresAt,
    }));
  }

  /** The token is the capability, so this lookup is by hash and across organisations. */
  private async find(token: string) {
    const invitation = await this.prisma.invitation.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { org: true },
    });
    if (!invitation) throw new NotFoundException();
    return invitation;
  }

  async preview(token: string): Promise<InvitationPreview> {
    const inv = await this.find(token);
    const problem = invitationProblem(inv, new Date());
    if (problem)
      throw new GoneException({
        code: problem,
        message: PROBLEM_MESSAGE[problem],
      });
    return { orgName: inv.org.name, email: inv.email, role: inv.role };
  }

  /** Single use is enforced by one atomic `pending -> accepted` update; a second attempt matches no row. */
  async accept(
    token: string,
    user: SessionUser,
    meta: RequestMeta,
  ): Promise<{ orgSlug: string }> {
    const inv = await this.find(token);
    const problem = invitationProblem(inv, new Date());
    if (problem)
      throw new GoneException({
        code: problem,
        message: PROBLEM_MESSAGE[problem],
      });
    if (inv.email !== user.email.toLowerCase()) {
      throw new ForbiddenException({
        code: 'email_mismatch',
        message: `This invitation was sent to another address than ${user.email}`,
      });
    }

    await forOrg(this.prisma, inv.orgId).$transaction(async (db) => {
      const claimed = await db.invitation.updateMany({
        where: { id: inv.id, status: 'pending' },
        data: { status: 'accepted', acceptedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new GoneException({
          code: 'used',
          message: PROBLEM_MESSAGE.used,
        });
      }
      const existing = await db.membership.findFirst({
        where: { userId: user.id },
      });
      if (!existing) {
        await db.membership.create({
          data: {
            userId: user.id,
            role: inv.role,
            joinedAt: new Date(),
          } as never,
        });
        await this.audit.record(
          db,
          {
            orgId: inv.orgId,
            actorUserId: user.id,
            action: 'membership.added',
            entityType: 'membership',
            entityId: `${inv.orgId}:${user.id}`,
            after: { userId: user.id, role: inv.role },
          },
          meta,
        );
      }
      await this.audit.record(
        db,
        {
          orgId: inv.orgId,
          actorUserId: user.id,
          action: 'invitation.accepted',
          entityType: 'invitation',
          entityId: inv.id,
          before: { status: 'pending' },
          after: { status: 'accepted' },
        },
        meta,
      );
    });
    return { orgSlug: inv.org.slug };
  }
}
