import {
  type ExpenseStatus,
  MAX_RECEIPT_BYTES,
  RECEIPT_MIME_TYPES,
  type ReceiptMimeType,
} from '@teamspend/shared-contracts';

// ---------------------------------------------------------------- money
// Money is always integer minor units; floats never touch an amount (spec 01 §5.2).

/** `"23.40"` -> `2340`. Expects the shape `createExpenseInput` already validated (EUR, USD, GBP: 2 decimals). */
export function parseAmountMinor(amount: string): number {
  const [whole = '0', fraction = ''] = amount.trim().split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function formatMinor(minor: number, currency: string): string {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(
    minor / 100,
  );
}

// ---------------------------------------------------------------- lifecycle (spec 01 §5.2)

const TRANSITIONS: Record<ExpenseStatus, readonly ExpenseStatus[]> = {
  draft: ['submitted'],
  submitted: ['approved', 'rejected'],
  approved: ['reimbursed'],
  rejected: ['draft'], // edit and resubmit (milestone 2)
  reimbursed: [],
};

export const canTransition = (
  from: ExpenseStatus,
  to: ExpenseStatus,
): boolean => TRANSITIONS[from].includes(to);

// ---------------------------------------------------------------- receipts (FR-EXP-04)

export type ReceiptProblem = 'unsupported_type' | 'too_large' | 'empty';

export function checkReceiptUpload(input: {
  mimeType: string;
  sizeBytes: number;
}): ReceiptProblem | null {
  if (!(RECEIPT_MIME_TYPES as readonly string[]).includes(input.mimeType))
    return 'unsupported_type';
  if (input.sizeBytes <= 0) return 'empty';
  if (input.sizeBytes > MAX_RECEIPT_BYTES) return 'too_large';
  return null;
}

/** How many bytes `sniffMime` needs. */
export const SNIFF_BYTES = 16;

const startsWith = (b: Uint8Array, sig: readonly number[], at = 0): boolean =>
  sig.every((v, i) => b[at + i] === v);
const ascii = (b: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...b.slice(from, to));
const HEIC_BRANDS = new Set([
  'heic',
  'heix',
  'heim',
  'heis',
  'hevc',
  'hevx',
  'mif1',
  'msf1',
]);

/** The type the bytes say they are, whatever the client claimed. */
export function sniffMime(bytes: Uint8Array): ReceiptMimeType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return 'image/png';
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46])) return 'application/pdf'; // %PDF
  if (ascii(bytes, 4, 8) === 'ftyp' && HEIC_BRANDS.has(ascii(bytes, 8, 12)))
    return 'image/heic';
  return null;
}

/** Storage key: namespaced by org so a bucket policy or a listing never mixes tenants. */
export function receiptKey(
  orgId: string,
  expenseId: string,
  receiptId: string,
  fileName: string,
): string {
  const safe =
    fileName
      .normalize('NFKD')
      .replace(/[^\w.-]+/g, '_')
      .replace(/\.{2,}/g, '.')
      .replace(/^\.+/, '')
      .slice(-80) || 'receipt';
  return `receipts/${orgId}/${expenseId}/${receiptId}-${safe}`;
}
