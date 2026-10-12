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
  Redirect,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  type CategoryRow,
  type CreateExpenseInput,
  createExpenseInput,
  type ExpenseDetails,
  type ExpenseListItem,
  type ReceiptUploadInput,
  type ReceiptUploadTicket,
  receiptUploadInput,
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
import { ExpensesService } from './expenses.service';

@Controller('orgs/:slug')
@UseGuards(TenantGuard, AbilityGuard)
export class ExpensesController {
  constructor(
    @Inject(ExpensesService) private readonly expenses: ExpensesService,
  ) {}

  @Get('categories')
  @Authorize('read', 'Category')
  categories(@Tenant() t: TenantContext): Promise<CategoryRow[]> {
    return this.expenses.categories(t);
  }

  @Post('expenses')
  @Authorize('create', 'Expense')
  create(
    @Tenant() t: TenantContext,
    @Body(new ZodBody(createExpenseInput)) input: CreateExpenseInput,
    @Req() req: Request,
  ): Promise<ExpenseDetails> {
    return this.expenses.create(t, input, requestMeta(req));
  }

  @Get('expenses')
  @Authorize('read', 'Expense')
  list(
    @Tenant() t: TenantContext,
    @Query('scope') scope?: string,
    @Query('limit', new ParseIntPipe({ optional: true })) limit?: number,
  ): Promise<ExpenseListItem[]> {
    return this.expenses.list(
      t,
      scope === 'all' ? 'all' : 'mine',
      Math.min(Math.max(limit ?? 50, 1), 100),
    );
  }

  @Get('expenses/:id')
  @Authorize('read', 'Expense')
  get(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
  ): Promise<ExpenseDetails> {
    return this.expenses.get(t, id);
  }

  @Post('expenses/:id/submit')
  @HttpCode(200)
  @Authorize('submit', 'Expense')
  submit(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<ExpenseDetails> {
    return this.expenses.submit(t, id, requestMeta(req));
  }

  @Post('expenses/:id/receipt-upload')
  @Authorize('update', 'Expense')
  requestUpload(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
    @Body(new ZodBody(receiptUploadInput)) input: ReceiptUploadInput,
  ): Promise<ReceiptUploadTicket> {
    return this.expenses.requestReceiptUpload(t, id, input);
  }

  @Post('expenses/:id/receipt-upload/complete')
  @HttpCode(200)
  @Authorize('update', 'Expense')
  completeUpload(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
    @Req() req: Request,
  ): Promise<ExpenseDetails> {
    return this.expenses.completeReceipt(t, id, requestMeta(req));
  }

  /** The browser follows this redirect to a 60-second signed URL; the bytes never pass through the API. */
  @Get('expenses/:id/receipt')
  @Authorize('read', 'Expense')
  @Redirect()
  async receipt(
    @Tenant() t: TenantContext,
    @Param('id') id: string,
  ): Promise<{ url: string; statusCode: 302 }> {
    return {
      url: await this.expenses.receiptDownloadUrl(t, id),
      statusCode: 302,
    };
  }
}
