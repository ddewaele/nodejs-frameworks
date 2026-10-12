import type {
  ExpenseDetails,
  ExpenseListItem,
  ExpenseStatus,
} from '@teamspend/shared-contracts';

export interface ExpenseRecord {
  id: string;
  ownerUserId: string;
  amountMinor: number;
  currency: string;
  expenseDate: Date;
  merchant: string;
  description: string | null;
  reference: string | null;
  status: ExpenseStatus;
  submittedAt: Date | null;
  decidedAt: Date | null;
  decidedByUserId: string | null;
  decisionNote: string | null;
  createdAt: Date;
  category: { id: string; name: string; colour: string };
  receipt: {
    id: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    processingStatus: 'pending' | 'done' | 'failed';
  } | null;
}

export type PersonLookup = ReadonlyMap<
  string,
  { email: string; displayName: string }
>;

const FORMER = {
  email: 'former-member@unknown.invalid',
  displayName: 'Former member',
};
const day = (d: Date): string => d.toISOString().slice(0, 10);

export function toDetails(
  e: ExpenseRecord,
  people: PersonLookup,
): ExpenseDetails {
  const owner = people.get(e.ownerUserId) ?? FORMER;
  const decider = e.decidedByUserId
    ? (people.get(e.decidedByUserId) ?? FORMER)
    : null;
  return {
    id: e.id,
    status: e.status,
    amountMinor: e.amountMinor,
    currency: e.currency,
    date: day(e.expenseDate),
    category: {
      id: e.category.id,
      name: e.category.name,
      colour: e.category.colour,
    },
    merchant: e.merchant,
    description: e.description,
    reference: e.reference,
    owner: {
      id: e.ownerUserId,
      email: owner.email,
      displayName: owner.displayName,
    },
    receipt: e.receipt
      ? {
          id: e.receipt.id,
          fileName: e.receipt.fileName,
          mimeType: e.receipt.mimeType,
          sizeBytes: e.receipt.sizeBytes,
          status: e.receipt.processingStatus,
        }
      : null,
    decision:
      decider && e.decidedAt
        ? {
            byEmail: decider.email,
            note: e.decisionNote,
            at: e.decidedAt.toISOString(),
          }
        : null,
    createdAt: e.createdAt.toISOString(),
    submittedAt: e.submittedAt?.toISOString() ?? null,
  };
}

export function toListItem(
  e: Omit<
    ExpenseRecord,
    'receipt' | 'decidedAt' | 'decidedByUserId' | 'decisionNote' | 'description'
  >,
  people: PersonLookup,
): ExpenseListItem {
  return {
    id: e.id,
    status: e.status,
    amountMinor: e.amountMinor,
    currency: e.currency,
    date: day(e.expenseDate),
    merchant: e.merchant,
    categoryName: e.category.name,
    ownerEmail: (people.get(e.ownerUserId) ?? FORMER).email,
    submittedAt: e.submittedAt?.toISOString() ?? null,
  };
}
