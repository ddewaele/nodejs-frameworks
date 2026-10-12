import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  createOrgInput,
  type CreateOrgInput,
  type MemberRow,
  type OrgSummary,
} from '@teamspend/shared-contracts';
import type { Request } from 'express';
import { CurrentUser, type SessionUser } from '../auth/auth.guard';
import { requestMeta } from '../common/request-meta';
import { ZodBody } from '../common/zod.pipe';
import {
  AbilityGuard,
  Authorize,
  Tenant,
  type TenantContext,
  TenantGuard,
} from '../tenancy/tenancy';
import { OrgsService } from './orgs.service';

@Controller('orgs')
export class OrgsController {
  constructor(@Inject(OrgsService) private readonly orgs: OrgsService) {}

  /** FR-ORG-01. No tenant yet: the caller is creating one. */
  @Post()
  create(
    @CurrentUser() user: SessionUser,
    @Body(new ZodBody(createOrgInput)) input: CreateOrgInput,
    @Req() req: Request,
  ): Promise<OrgSummary> {
    return this.orgs.create(user, input, requestMeta(req));
  }

  @Get(':slug')
  @UseGuards(TenantGuard, AbilityGuard)
  @Authorize('read', 'Member')
  get(@Tenant() t: TenantContext): OrgSummary {
    return {
      id: t.orgId,
      slug: t.slug,
      name: t.name,
      baseCurrency: t.baseCurrency,
      role: t.role,
    };
  }

  @Get(':slug/members')
  @UseGuards(TenantGuard, AbilityGuard)
  @Authorize('read', 'Member')
  members(@Tenant() t: TenantContext): Promise<MemberRow[]> {
    return this.orgs.members(t);
  }
}
