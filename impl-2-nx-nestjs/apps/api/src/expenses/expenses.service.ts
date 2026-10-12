import { subject } from '@casl/ability';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  checkReceiptUpload,
  parseAmountMinor,
  receiptKey,
  SNIFF_BYTES,
  sniffMime,
} from '@teamspend/domain-expenses';
import type {
  CategoryRow,
  CreateExpenseInput,
  ExpenseDetails,
  ExpenseListItem,
  ReceiptUploadInput,
  ReceiptUploadTicket,
} from '@teamspend/shared-contracts';
import { STORAGE } from '../storage/storage.module';
import type { Storage } from '@teamspend/infra-storage';
import { AuditService } from '../audit/audit.service';
import type { RequestMeta } from '../common/request-meta';
import type { TenantContext } from '../tenancy/tenancy';
import {
  type ExpenseRecord,
  type PersonLookup,
  toDetails,
  toListItem,
} from './expense.mapper';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Users are global, so names are looked up through *this org's memberships*: the tenant scope applies. */
export async function peopleOf(
  t: TenantContext,
  ids: Iterable<string | null>,
): Promise<PersonLookup> {
  const wanted = [...new Set([...ids].filter((x): x is string => !!x))];
  if (wanted.length === 0) return new Map();
  const rows = await t.db.membership.findMany({
    where: { userId: { in: wanted } },
    include: { user: true },
  });
  return new Map(
    rows.map((m) => [
      m.userId,
      { email: m.user.email, displayName: m.user.displayName },
    ]),
  );
}

@Injectable()
export class ExpensesService {
  constructor(
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(STORAGE) private readonly storage: Storage,
  ) {}

  async categories(t: TenantContext): Promise<CategoryRow[]> {
    const rows = await t.db.category.findMany({
      where: { isArchived: false },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
    return rows.map((c) => ({ id: c.id, name: c.name, colour: c.colour }));
  }

  /** FR-EXP-01, base currency only in milestone 1. */
  async create(
    t: TenantContext,
    input: CreateExpenseInput,
    meta: RequestMeta,
  ): Promise<ExpenseDetails> {
    if (input.currency !== t.baseCurrency) {
      throw new UnprocessableEntityException({
        code: 'currency_not_supported',
        message: `Only ${t.baseCurrency}, the organisation's currency, is supported for now`,
      });
    }
    const category = await t.db.category.findFirst({
      where: { id: input.categoryId, isArchived: false },
    });
    if (!category)
      throw new BadRequestException({
        code: 'invalid_category',
        message: "Choose one of the organisation's categories",
      });

    const now = new Date();
    const amountMinor = parseAmountMinor(input.amount);
    const created = await t.db.$transaction(async (db) => {
      const expense = await db.expense.create({
        data: {
          id: crypto.randomUUID(),
          ownerUserId: t.user.id,
          categoryId: category.id,
          amountMinor,
          currency: input.currency,
          amountBaseMinor: amountMinor,
          fxRate: 1,
          merchant: input.merchant,
          description: input.description ?? null,
          reference: input.reference ?? null,
          expenseDate: new Date(`${input.date}T00:00:00Z`),
          status: 'draft',
          source: 'manual',
          createdAt: now,
          updatedAt: now,
        } as never, // `orgId` is stamped by the tenant scope
        include: { category: true, receipt: true },
      });
      await this.audit.record(
        db,
        {
          orgId: t.orgId,
          actorUserId: t.user.id,
          action: 'expense.created',
          entityType: 'expense',
          entityId: expense.id,
          after: {
            status: 'draft',
            amountMinor,
            currency: input.currency,
            merchant: input.merchant,
            categoryId: category.id,
            source: 'manual',
          },
        },
        meta,
      );
      return expense;
    });
    return toDetails(
      created as ExpenseRecord,
      await peopleOf(t, [created.ownerUserId]),
    );
  }

  /** "Not found = no access": an expense the caller may not read is reported exactly like a missing one. */
  private async load(t: TenantContext, id: string) {
    if (!UUID.test(id)) throw new NotFoundException();
    const expense = await t.db.expense.findUnique({
      where: { id },
      include: { category: true, receipt: true },
    });
    if (!expense || expense.deletedAt) throw new NotFoundException();
    const readable = t.ability.can(
      'read',
      subject('Expense', {
        ownerUserId: expense.ownerUserId,
        status: expense.status,
      }),
    );
    if (!readable) throw new NotFoundException();
    return expense;
  }

  async get(t: TenantContext, id: string): Promise<ExpenseDetails> {
    const e = await this.load(t, id);
    return toDetails(
      e as ExpenseRecord,
      await peopleOf(t, [e.ownerUserId, e.decidedByUserId]),
    );
  }

  /** Newest first. Members see their own; approvers and above can ask for everyone's. */
  async list(
    t: TenantContext,
    scope: 'mine' | 'all',
    limit: number,
  ): Promise<ExpenseListItem[]> {
    const everyone = scope === 'all' && t.ability.can('approve', 'Expense');
    const rows = await t.db.expense.findMany({
      where: {
        deletedAt: null,
        ...(everyone
          ? {
              OR: [
                { ownerUserId: t.user.id },
                { status: { not: 'draft' as const } },
              ],
            }
          : { ownerUserId: t.user.id }),
      },
      include: { category: true },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    const people = await peopleOf(
      t,
      rows.map((r) => r.ownerUserId),
    );
    return rows.map((r) => toListItem(r as never, people));
  }

  /** FR-APR-01 without notifications. Atomic: two clicks cannot submit twice. */
  async submit(
    t: TenantContext,
    id: string,
    meta: RequestMeta,
  ): Promise<ExpenseDetails> {
    const e = await this.load(t, id);
    if (
      !t.ability.can(
        'submit',
        subject('Expense', { ownerUserId: e.ownerUserId, status: 'draft' }),
      )
    ) {
      throw new ForbiddenException({
        code: 'forbidden',
        message: 'Only the owner can submit an expense',
      });
    }
    const now = new Date();
    await t.db.$transaction(async (db) => {
      const moved = await db.expense.updateMany({
        where: { id, status: 'draft', ownerUserId: t.user.id },
        data: { status: 'submitted', submittedAt: now, updatedAt: now },
      });
      if (moved.count !== 1)
        throw new ConflictException({
          code: 'invalid_state',
          message: 'Only a draft can be submitted',
        });
      await this.audit.record(
        db,
        {
          orgId: t.orgId,
          actorUserId: t.user.id,
          action: 'expense.submitted',
          entityType: 'expense',
          entityId: id,
          before: { status: 'draft' },
          after: { status: 'submitted', submittedAt: now.toISOString() },
        },
        meta,
      );
    });
    return this.get(t, id);
  }

  // ------------------------------------------------------------------ receipts (FR-EXP-04)

  private async ownDraft(t: TenantContext, id: string) {
    const e = await this.load(t, id);
    const mayEdit = t.ability.can(
      'update',
      subject('Expense', { ownerUserId: e.ownerUserId, status: e.status }),
    );
    if (!mayEdit)
      throw new ConflictException({
        code: 'invalid_state',
        message: 'Receipts can only be changed on your own drafts',
      });
    return e;
  }

  /** Step 1: reserve the receipt and hand the browser a short-lived URL to upload to directly. */
  async requestReceiptUpload(
    t: TenantContext,
    id: string,
    input: ReceiptUploadInput,
  ): Promise<ReceiptUploadTicket> {
    const e = await this.ownDraft(t, id);
    const problem = checkReceiptUpload(input);
    if (problem)
      throw new UnprocessableEntityException({
        code: problem,
        message: RECEIPT_PROBLEMS[problem],
      });

    if (e.receipt) await this.storage.remove(e.receipt.storageKey); // replacing: drop the old file
    const receiptId = crypto.randomUUID();
    const storageKey = receiptKey(t.orgId, id, receiptId, input.fileName);
    const fields = {
      id: receiptId,
      storageKey,
      fileName: input.fileName,
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      uploadedAt: new Date(),
      processingStatus: 'pending' as const,
    };
    await t.db.expense.update({
      where: { id },
      data: {
        receipt: e.receipt
          ? { delete: true, create: fields }
          : { create: fields },
      } as never,
    });
    const upload = await this.storage.presignUpload(storageKey, {
      contentType: input.mimeType,
      sizeBytes: input.sizeBytes,
    });
    return { receiptId, url: upload.url, headers: upload.headers };
  }

  /** Step 2: the browser says it finished. We check the stored object, never the browser's word. */
  async completeReceipt(
    t: TenantContext,
    id: string,
    meta: RequestMeta,
  ): Promise<ExpenseDetails> {
    const e = await this.ownDraft(t, id);
    const receipt = e.receipt;
    if (!receipt || receipt.processingStatus !== 'pending') {
      throw new ConflictException({
        code: 'no_pending_upload',
        message: 'There is no upload to complete',
      });
    }
    const reject = async (code: string, message: string): Promise<never> => {
      await this.storage.remove(receipt.storageKey);
      await t.db.expense.update({
        where: { id },
        data: { receipt: { delete: true } },
      });
      throw new UnprocessableEntityException({ code, message });
    };

    const stored = await this.storage.head(receipt.storageKey);
    if (!stored)
      throw new ConflictException({
        code: 'upload_missing',
        message: 'The file has not arrived yet',
      });
    if (stored.sizeBytes !== receipt.sizeBytes)
      return reject(
        'receipt_rejected',
        'The uploaded file is not the size announced',
      );
    const actual = sniffMime(
      await this.storage.readHead(receipt.storageKey, SNIFF_BYTES),
    );
    if (actual !== receipt.mimeType)
      return reject(
        'receipt_rejected',
        'The file is not a real JPEG, PNG, HEIC or PDF',
      );

    await t.db.$transaction(async (db) => {
      await db.expense.update({
        where: { id },
        data: { receipt: { update: { processingStatus: 'done' } } },
      });
      await this.audit.record(
        db,
        {
          orgId: t.orgId,
          actorUserId: t.user.id,
          action: 'expense.receipt_attached',
          entityType: 'expense',
          entityId: id,
          after: {
            fileName: receipt.fileName,
            mimeType: receipt.mimeType,
            sizeBytes: receipt.sizeBytes,
          },
        },
        meta,
      );
    });
    return this.get(t, id);
  }

  /** A short-lived signed GET URL. Access was already decided by `load`. */
  async receiptDownloadUrl(t: TenantContext, id: string): Promise<string> {
    const e = await this.load(t, id);
    if (!e.receipt || e.receipt.processingStatus !== 'done')
      throw new NotFoundException();
    return this.storage.presignDownload(e.receipt.storageKey, {
      fileName: e.receipt.fileName,
    });
  }
}

const RECEIPT_PROBLEMS = {
  unsupported_type: 'Receipts must be JPEG, PNG, HEIC or PDF',
  too_large: 'Receipts can be at most 10 MB',
  empty: 'The file is empty',
} as const;
