import type {
  ExpenseDetails,
  ReceiptUploadTicket,
} from '@teamspend/shared-contracts';
import { api } from './api';

/** Browsers often report HEIC files with an empty type; fall back to the extension. */
export function mimeOf(file: File): string {
  if (file.type) return file.type;
  return /\.heic$/i.test(file.name) ? 'image/heic' : '';
}

/**
 * Three steps, and the file never passes through our API:
 * 1. ask for a short-lived upload URL, 2. PUT the file straight to object storage,
 * 3. tell the API it is done so it can check what actually arrived.
 */
export async function uploadReceipt(
  slug: string,
  expenseId: string,
  file: File,
): Promise<ExpenseDetails> {
  const base = `/orgs/${encodeURIComponent(slug)}/expenses/${encodeURIComponent(expenseId)}/receipt-upload`;
  const ticket = await api<ReceiptUploadTicket>(base, {
    method: 'POST',
    body: { fileName: file.name, mimeType: mimeOf(file), sizeBytes: file.size },
  });
  const put = await fetch(ticket.url, {
    method: 'PUT',
    headers: ticket.headers,
    body: file,
  });
  if (!put.ok)
    throw new Error('The upload to storage failed. Please try again.');
  return api<ExpenseDetails>(`${base}/complete`, { method: 'POST' });
}
