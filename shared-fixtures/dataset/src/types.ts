import type { Currency } from "./fx.ts";

export type Role = "owner" | "admin" | "approver" | "member";
export type ExpenseStatus = "draft" | "submitted" | "approved" | "rejected" | "reimbursed";
export type ExpenseSource = "manual" | "import" | "api";

export interface Identity {
  provider: "google" | "github";
  providerAccountId: string;
}

export interface User {
  id: string;
  key: string;
  email: string;
  displayName: string;
  avatarUrl: string;
  locale: "en" | "nl";
  timezone: string;
  identities: Identity[];
  createdAt: string;
}

export interface Organisation {
  id: string;
  key: string;
  name: string;
  slug: string;
  baseCurrency: Currency;
  createdAt: string;
  deletedAt: string | null;
}

export interface Membership {
  userId: string;
  orgId: string;
  role: Role;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  key: string;
  orgId: string;
  email: string;
  role: Role;
  tokenHash: string;
  invitedByUserId: string;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  status: "pending" | "accepted" | "revoked" | "expired";
}

export interface Category {
  id: string;
  key: string;
  orgId: string;
  name: string;
  colour: string;
  isArchived: boolean;
  isDefault: boolean;
}

export interface Budget {
  id: string;
  orgId: string;
  categoryId: string;
  month: string;
  amountMinor: number;
}

export interface Expense {
  id: string;
  key: string;
  orgId: string;
  ownerUserId: string;
  categoryId: string;
  reportId: string | null;
  amountMinor: number;
  currency: Currency;
  amountBaseMinor: number;
  /** Decimal string with 6 fractional digits, units of base currency per 1 unit of `currency`. */
  fxRate: string;
  merchant: string;
  description: string | null;
  expenseDate: string;
  status: ExpenseStatus;
  submittedAt: string | null;
  decidedAt: string | null;
  decidedByUserId: string | null;
  decisionNote: string | null;
  reimbursedAt: string | null;
  source: ExpenseSource;
  importJobId: string | null;
  externalRef: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Receipt {
  id: string;
  expenseId: string;
  /** Object-storage key the implementation should store the file under. */
  storageKey: string;
  /** Sample file in `dataset/data/receipts/` this receipt is backed by. */
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  thumbnailKey: string | null;
  uploadedAt: string;
  processingStatus: "done" | "pending" | "failed";
}

export interface Report {
  id: string;
  key: string;
  orgId: string;
  ownerUserId: string;
  title: string;
  createdAt: string;
}

export interface ImportRowError {
  rowNumber: number;
  field: string;
  message: string;
}

export interface ImportJob {
  id: string;
  key: string;
  orgId: string;
  requestedByUserId: string;
  fileName: string;
  storageKey: string;
  status: "completed" | "failed" | "cancelled";
  totalRows: number;
  processedRows: number;
  createdRows: number;
  skippedRows: number;
  errorRows: number;
  createdAt: string;
  startedAt: string;
  finishedAt: string;
  failureReason: string | null;
  rowErrors: ImportRowError[];
}

export interface Integration {
  id: string;
  key: string;
  orgId: string;
  type: "google_sheets" | "slack" | "webhook";
  name: string;
  /** Secrets are in plaintext here; implementations encrypt them when seeding. */
  config: Record<string, unknown>;
  status: "active" | "error";
  lastSyncAt: string | null;
  lastError: string | null;
  createdByUserId: string;
  createdAt: string;
}

export interface ApiKey {
  id: string;
  key: string;
  orgId: string;
  name: string;
  keyHash: string;
  prefix: string;
  scopes: string[];
  createdByUserId: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
}

export interface ApiKeySecret {
  id: string;
  key: string;
  orgKey: string;
  plaintext: string;
}

export interface InvitationSecret {
  id: string;
  key: string;
  token: string;
}

export interface Notification {
  id: string;
  userId: string;
  orgId: string;
  type: string;
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

export interface AuditEvent {
  id: string;
  orgId: string;
  actorType: "user" | "apikey" | "system";
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface Dataset {
  users: User[];
  organisations: Organisation[];
  memberships: Membership[];
  invitations: Invitation[];
  "invitations.secrets": InvitationSecret[];
  categories: Category[];
  budgets: Budget[];
  expenses: Expense[];
  receipts: Receipt[];
  reports: Report[];
  "import-jobs": ImportJob[];
  integrations: Integration[];
  "api-keys": ApiKey[];
  "api-keys.secrets": ApiKeySecret[];
  notifications: Notification[];
  "audit-events": AuditEvent[];
}

export type DatasetFile = keyof Dataset;
export const DATASET_FILES: readonly DatasetFile[] = [
  "users",
  "organisations",
  "memberships",
  "invitations",
  "invitations.secrets",
  "categories",
  "budgets",
  "expenses",
  "receipts",
  "reports",
  "import-jobs",
  "integrations",
  "api-keys",
  "api-keys.secrets",
  "notifications",
  "audit-events",
];
