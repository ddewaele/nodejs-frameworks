import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type InvitationPreview,
  type InviteInput,
  inviteInput,
} from '@teamspend/shared-contracts';
import type { Request } from 'express';
import { CurrentUser, Public, type SessionUser } from '../auth/auth.guard';
import { requestMeta } from '../common/request-meta';
import { ZodBody } from '../common/zod.pipe';
import {
  AbilityGuard,
  Authorize,
  Tenant,
  type TenantContext,
  TenantGuard,
} from '../tenancy/tenancy';
import { type InvitationRow, InvitationsService } from './invitations.service';

/** Admin side: lives under the organisation in the URL. */
@Controller('orgs/:slug/invitations')
@UseGuards(TenantGuard, AbilityGuard)
export class OrgInvitationsController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
  ) {}

  @Post()
  @Authorize('manage', 'Invitation')
  invite(
    @Tenant() t: TenantContext,
    @Body(new ZodBody(inviteInput)) input: InviteInput,
    @Req() req: Request,
  ): Promise<InvitationRow> {
    return this.invitations.invite(t, input, requestMeta(req));
  }

  @Get()
  @Authorize('manage', 'Invitation')
  pending(@Tenant() t: TenantContext): Promise<InvitationRow[]> {
    return this.invitations.pending(t);
  }
}

/** Recipient side: addressed by the emailed token, not by organisation. */
@Controller('invitations')
export class InvitationsController {
  constructor(
    @Inject(InvitationsService)
    private readonly invitations: InvitationsService,
  ) {}

  @Public()
  @Get(':token')
  preview(@Param('token') token: string): Promise<InvitationPreview> {
    return this.invitations.preview(token);
  }

  @Post(':token/accept')
  @HttpCode(200)
  accept(
    @Param('token') token: string,
    @CurrentUser() user: SessionUser,
    @Req() req: Request,
  ) {
    return this.invitations.accept(token, user, requestMeta(req));
  }
}
