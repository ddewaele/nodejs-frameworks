import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type ApproveInput,
  approveInput,
  type ExpenseDetails,
  type ExpenseListItem,
  type RejectInput,
  rejectInput,
} from '@teamspend/shared-contracts';
import type { Request } from 'express';
import { requestMeta } from '../common/request-meta';
import { ZodBody } from '../common/zod.pipe';
import {
  AbilityGuard,
  Authorize,
  Tenant,
  type TenantContext,
  TenantGuard,
} from '../tenancy/tenancy';
import { ApprovalsService } from './approvals.service';

@Controller('orgs/:slug')
@UseGuards(TenantGuard, AbilityGuard)
export class ApprovalsController {
  constructor(
    @Inject(ApprovalsService) private readonly approvals: ApprovalsService,
  ) {}

  /** Members get 403 here: the queue is not offered to them at all. */
  @Get('approvals')
  @Authorize('approve', 'Expense')
  queue(
    @Tenant() t: TenantContext,
    @Query('expense') expense?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ): Promise<{ items: ExpenseListItem[]; total: number }> {
    return this.approvals.queue(
      t,
      expense,
      Math.min(Math.max(limit ?? 50, 1), 100),
    );
  }

  @Post('expenses/:id/approve')
  @HttpCode(200)
  @Authorize('approve', 'Expense')
  approve(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
    @Body(new ZodBody(approveInput)) input: ApproveInput,
    @Req() req: Request,
  ): Promise<ExpenseDetails> {
    return this.approvals.decide(
      t,
      id,
      'approve',
      input.note,
      requestMeta(req),
    );
  }

  @Post('expenses/:id/reject')
  @HttpCode(200)
  @Authorize('approve', 'Expense')
  reject(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
    @Body(new ZodBody(rejectInput)) input: RejectInput,
    @Req() req: Request,
  ): Promise<ExpenseDetails> {
    return this.approvals.decide(t, id, 'reject', input.note, requestMeta(req));
  }
}
