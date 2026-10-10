/**
 * The page-object contract every implementation provides (spec 03 §5.3).
 *
 * Specs only ever talk to these interfaces. An implementation supplies an adapter (see
 * `Adapter`) that maps them to its own selectors and URLs. Rules for adapters:
 *  - No assertions about business outcomes inside page objects; they act and report what they see.
 *  - Methods wait for the UI to settle (network idle / success toast / navigation), never sleep.
 *  - `read()`-style methods return what the user sees, parsed into the plain types below.
 *  - "Not found" and "no access" look the same to the user (spec 03 §4: 404, not 403).
 */
import type { Page } from "@playwright/test";

/** Dataset persona or non-dataset OIDC user, e.g. `user:carol`, `user:newcomer`. */
export type UserKey = `user:${string}`;
export type Role = "owner" | "admin" | "approver" | "member";
export type ExpenseStatus = "draft" | "submitted" | "approved" | "rejected" | "reimbursed";

export interface NewOrganisation {
  name: string;
  baseCurrency: "EUR" | "USD" | "GBP";
}

export interface NewExpense {
  /** Decimal as typed by a user in the base-currency field, e.g. "23.40". Always `.` separated. */
  amount: string;
  /** ISO 4217. Milestone 1 only uses the organisation's base currency. */
  currency: string;
  /** YYYY-MM-DD. */
  date: string;
  /** Category name as shown in the picker, e.g. "Meals". */
  category: string;
  merchant: string;
  description?: string;
  /** Absolute path to a file to upload as the receipt. */
  receiptPath?: string;
}

/** Opaque to specs apart from `id`, which is the UUID that appears in the expense URL. */
export interface ExpenseRef {
  id: string;
}

export interface ExpenseDetails {
  status: ExpenseStatus;
  amountMinor: number;
  currency: string;
  /** YYYY-MM-DD */
  date: string;
  category: string;
  merchant: string;
  description: string | null;
  ownerEmail: string;
  receipt: { fileName: string; mimeType: string } | null;
  /** Present once approved or rejected. */
  decision: { byEmail: string; note: string | null } | null;
}

export interface MemberRow {
  email: string;
  role: Role;
}

export interface ExpensePage {
  /** Navigate to the expense. Never throws on a missing or foreign expense. */
  open(): Promise<void>;
  /** What the user sees, or null when the app shows its not-found page. */
  read(): Promise<ExpenseDetails | null>;
  /** Owner action on a draft: press Submit and wait for the status to change. */
  submit(): Promise<void>;
  /** Bytes of the stored receipt, fetched the way the UI's download/preview does. */
  downloadReceipt(): Promise<Buffer>;
}

export interface ApprovalQueue {
  /** False when the queue is not offered to this user at all (plain members). */
  isAvailable(): Promise<boolean>;
  contains(expense: ExpenseRef): Promise<boolean>;
  /** Whether the approve/reject controls are enabled for this row. False for own expenses. */
  canDecide(expense: ExpenseRef): Promise<boolean>;
  approve(expense: ExpenseRef): Promise<void>;
  reject(expense: ExpenseRef, note: string): Promise<void>;
}

/** Everything done inside one organisation. The active org is the URL slug, never hidden state. */
export interface OrgScope {
  readonly slug: string;
  /** False when navigating to `/o/{slug}` ends on not-found / sign-in instead of the org. */
  isAccessible(): Promise<boolean>;
  members(): Promise<MemberRow[]>;
  inviteMember(input: { email: string; role: Role }): Promise<void>;
  createExpense(input: NewExpense): Promise<ExpenseRef>;
  expense(ref: ExpenseRef): ExpensePage;
  approvalQueue(): ApprovalQueue;
}

export interface TeamSpendApp {
  /** Full browser sign-in through the mock identity provider; creates the account on first use. */
  signInAs(user: UserKey): Promise<void>;
  signOut(): Promise<void>;
  /** Slugs in the org switcher for the signed-in user. */
  visibleOrgs(): Promise<string[]>;
  createOrganisation(input: NewOrganisation): Promise<OrgScope>;
  org(slug: string): OrgScope;
  /** Open an invitation link from an email and accept it. */
  acceptInvitation(link: string): Promise<{ orgSlug: string }>;
  readonly page: Page;
}

/** What an implementation exports (default export) from the file `TEAMSPEND_ADAPTER` points at. */
export interface Adapter {
  /** Base URL of the running web app. */
  baseURL: string;
  /** Build the page object for a fresh browser page. */
  createApp(page: Page): TeamSpendApp;
  /**
   * Put the system back into the seeded state: re-seed the database and object storage from
   * `shared-fixtures/dataset`. The shared harness resets mocks and the mail catcher itself.
   */
  resetToSeed(): Promise<void>;
}
