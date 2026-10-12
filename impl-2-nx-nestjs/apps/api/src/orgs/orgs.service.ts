import { Inject, Injectable } from '@nestjs/common';
import {
  DEFAULT_CATEGORIES,
  nextFreeSlug,
  slugify,
} from '@teamspend/domain-organisations';
import { Prisma, type PrismaClient } from '@teamspend/infra-prisma';
import type {
  CreateOrgInput,
  MemberRow,
  OrgSummary,
} from '@teamspend/shared-contracts';
import type { SessionUser } from '../auth/auth.guard';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import { PRISMA } from '../prisma/prisma.module';
import type { TenantContext } from '../tenancy/tenancy';

@Injectable()
export class OrgsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  /**
   * One of the two writes that runs on the unscoped client, because the organisation does not
   * exist yet (the other is accepting an invitation). Everything it writes carries the new orgId.
   */
  async create(
    user: SessionUser,
    input: CreateOrgInput,
    meta: RequestMeta,
  ): Promise<OrgSummary> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.createOnce(user, input, meta);
      } catch (e) {
        const slugRace =
          e instanceof Prisma.PrismaClientKnownRequestError &&
          e.code === 'P2002';
        if (!slugRace || attempt >= 2) throw e;
      }
    }
  }

  private createOnce(
    user: SessionUser,
    input: CreateOrgInput,
    meta: RequestMeta,
  ): Promise<OrgSummary> {
    return this.prisma.$transaction(async (tx) => {
      const base = slugify(input.name);
      const taken = await tx.organisation.findMany({
        where: { slug: { startsWith: base } },
        select: { slug: true },
      });
      const slug = nextFreeSlug(base, new Set(taken.map((o) => o.slug)));
      const orgId = crypto.randomUUID();
      const now = new Date();

      await tx.organisation.create({
        data: {
          id: orgId,
          name: input.name,
          slug,
          baseCurrency: input.baseCurrency,
          createdAt: now,
        },
      });
      await tx.membership.create({
        data: { userId: user.id, orgId, role: 'owner', joinedAt: now },
      });
      const categories = DEFAULT_CATEGORIES.map((c) => ({
        id: crypto.randomUUID(),
        orgId,
        name: c.name,
        colour: c.colour,
        isDefault: true,
      }));
      await tx.category.createMany({ data: categories });

      const emit = (
        action: string,
        entityType: string,
        entityId: string,
        after: object,
      ) =>
        this.audit.record(
          tx,
          { orgId, actorUserId: user.id, action, entityType, entityId, after },
          meta,
        );
      await emit('org.created', 'organisation', orgId, {
        name: input.name,
        baseCurrency: input.baseCurrency,
      });
      await emit('membership.added', 'membership', `${orgId}:${user.id}`, {
        userId: user.id,
        role: 'owner',
      });
      for (const c of categories)
        await emit('category.created', 'category', c.id, {
          name: c.name,
          colour: c.colour,
        });

      return {
        id: orgId,
        slug,
        name: input.name,
        baseCurrency: input.baseCurrency,
        role: 'owner' as const,
      };
    });
  }

  async members(t: TenantContext): Promise<MemberRow[]> {
    const rows = await t.db.membership.findMany({
      include: { user: true },
      orderBy: [{ joinedAt: 'asc' }],
    });
    return rows
      .map((m) => ({
        userId: m.userId,
        email: m.user.email,
        displayName: m.user.displayName,
        role: m.role,
      }))
      .sort((a, b) => a.email.localeCompare(b.email));
  }
}
