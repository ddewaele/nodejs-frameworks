import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  type Ability,
  type Action,
  abilityFor,
  type Subject,
} from '@teamspend/domain-organisations';
import {
  forOrg,
  type PrismaClient,
  type TenantClient,
} from '@teamspend/infra-prisma';
import type { Role } from '@teamspend/shared-contracts';
import type { AuthedRequest, SessionUser } from '../auth/auth.guard';
import { PRISMA } from '../prisma/prisma.module';

/** Everything a handler may know about the organisation in the URL. Built only by `TenantGuard`. */
export interface TenantContext {
  orgId: string;
  slug: string;
  name: string;
  baseCurrency: string;
  role: Role;
  user: SessionUser;
  ability: Ability;
  /** Every query through this client is scoped to `orgId` (see infra-prisma `forOrg`). */
  db: TenantClient;
}
type TenantRequest = AuthedRequest & { tenant?: TenantContext };

/**
 * Resolves `/orgs/:slug` to the caller's membership. Unknown org, deleted org and an org the
 * caller does not belong to are indistinguishable: all are 404 (milestone 1 §3, "not found = no access").
 */
@Injectable()
export class TenantGuard implements CanActivate {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<TenantRequest>();
    const membership = await this.prisma.membership.findFirst({
      where: {
        userId: req.user.id,
        org: { slug: String(req.params.slug), deletedAt: null },
      },
      include: { org: true },
    });
    if (!membership) throw new NotFoundException();
    req.tenant = {
      orgId: membership.orgId,
      slug: membership.org.slug,
      name: membership.org.name,
      baseCurrency: membership.org.baseCurrency,
      role: membership.role,
      user: req.user,
      ability: abilityFor(membership.role, req.user.id),
      db: forOrg(this.prisma, membership.orgId),
    };
    return true;
  }
}

export const Tenant = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): TenantContext => {
    const tenant = ctx.switchToHttp().getRequest<TenantRequest>().tenant;
    if (!tenant)
      throw new Error('@Tenant() used on a route without TenantGuard');
    return tenant;
  },
);

const REQUIRED = 'ability';
/** Declares what a handler needs. A handler behind `AbilityGuard` without it is denied. */
export const Authorize = (action: Action, subject: Subject) =>
  SetMetadata(REQUIRED, { action, subject });

@Injectable()
export class AbilityGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const need = this.reflector.get<
      { action: Action; subject: Subject } | undefined
    >(REQUIRED, ctx.getHandler());
    const tenant = ctx.switchToHttp().getRequest<TenantRequest>().tenant;
    if (need && tenant?.ability.can(need.action, need.subject)) return true;
    throw new ForbiddenException({
      code: 'forbidden',
      message: 'Your role does not allow this',
    });
  }
}
