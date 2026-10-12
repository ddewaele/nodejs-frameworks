import { z } from 'zod';

/** Roles in an organisation (spec 01 §3). Exactly one owner per org. */
export const ROLES = ['owner', 'admin', 'approver', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Roles an invitation can grant. Ownership is only ever transferred, never invited. */
export const INVITABLE_ROLES = ['admin', 'approver', 'member'] as const;

export const CURRENCIES = ['EUR', 'USD', 'GBP'] as const;

export const createOrgInput = z.object({
  name: z.string().trim().min(2).max(60),
  baseCurrency: z.enum(CURRENCIES),
});
export type CreateOrgInput = z.infer<typeof createOrgInput>;

export const inviteInput = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(INVITABLE_ROLES),
});
export type InviteInput = z.infer<typeof inviteInput>;

export interface OrgSummary {
  id: string;
  slug: string;
  name: string;
  baseCurrency: string;
  role: Role;
}

export interface MemberRow {
  userId: string;
  email: string;
  displayName: string;
  role: Role;
}

export interface InvitationPreview {
  orgName: string;
  email: string;
  role: Role;
}

// ---------------------------------------------------------------- expenses (spec 01 FR-EXP / FR-APR)

export const EXPENSE_STATUSES = [
  'draft',
  'submitted',
  'approved',
  'rejected',
  'reimbursed',
] as const;
export type ExpenseStatus = (typeof EXPENSE_STATUSES)[number];

/** FR-EXP-04: JPEG, PNG, HEIC and PDF up to 10 MB. */
export const RECEIPT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/heic',
  'application/pdf',
] as const;
export type ReceiptMimeType = (typeof RECEIPT_MIME_TYPES)[number];
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024;

const isRealDate = (v: string): boolean =>
  new Date(`${v}T00:00:00Z`).toISOString().startsWith(v);

export const createExpenseInput = z.object({
  /** Decimal as typed by the user, always with `.`: `23.40`. Converted to integer minor units on the server. */
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,9}(\.\d{1,2})?$/, 'Enter an amount like 23.40')
    .refine((v) => Number(v) > 0, 'Amount must be greater than zero'),
  currency: z.enum(CURRENCIES),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Enter a date')
    .refine(isRealDate, 'Enter a real date'),
  categoryId: z.uuid('Choose a category'),
  merchant: z.string().trim().min(1, 'Enter the merchant').max(120),
  reference: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => v || undefined),
  description: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || undefined),
});
export type CreateExpenseInput = z.infer<typeof createExpenseInput>;
/** What the form holds before validation turns it into a `CreateExpenseInput`. */
export type CreateExpenseFormValues = z.input<typeof createExpenseInput>;

export const receiptUploadInput = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.enum(RECEIPT_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_RECEIPT_BYTES),
});
export type ReceiptUploadInput = z.infer<typeof receiptUploadInput>;

export const approveInput = z.object({
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((v) => v || undefined),
});
export type ApproveInput = z.infer<typeof approveInput>;

/** A rejection always says why (FR-APR-03). */
export const rejectInput = z.object({
  note: z.string().trim().min(1, 'A note is required').max(500),
});
export type RejectInput = z.infer<typeof rejectInput>;

export interface CategoryRow {
  id: string;
  name: string;
  colour: string;
}

export interface ExpenseDetails {
  id: string;
  status: ExpenseStatus;
  amountMinor: number;
  currency: string;
  /** YYYY-MM-DD */
  date: string;
  category: CategoryRow;
  merchant: string;
  description: string | null;
  reference: string | null;
  owner: { id: string; email: string; displayName: string };
  receipt: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    status: 'pending' | 'done' | 'failed';
  } | null;
  decision: { byEmail: string; note: string | null; at: string } | null;
  createdAt: string;
  submittedAt: string | null;
}

export interface ExpenseListItem {
  id: string;
  status: ExpenseStatus;
  amountMinor: number;
  currency: string;
  date: string;
  merchant: string;
  categoryName: string;
  ownerEmail: string;
  submittedAt: string | null;
}

export interface ReceiptUploadTicket {
  receiptId: string;
  url: string;
  headers: Record<string, string>;
}
