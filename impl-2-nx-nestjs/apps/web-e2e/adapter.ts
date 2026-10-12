import { execFileSync } from 'node:child_process';
import type {
  Adapter,
  ApprovalQueue,
  ExpenseDetails,
  ExpensePage,
  ExpenseRef,
  MemberRow,
  NewExpense,
  NewOrganisation,
  OrgScope,
  Page,
  Role,
  TeamSpendApp,
  UserKey,
} from '@teamspend/e2e-shared';

/**
 * Stack 2 (React + Vite SPA on NestJS): maps the shared page-object contract onto this app's
 * selectors and URLs. Specs never see anything in this file.
 */
const BASE_URL = 'http://localhost:4200';
const IMPL_ROOT = new URL('../../', import.meta.url).pathname;

const byId = (scope: Pick<Page, 'getByTestId'>, id: string) =>
  scope.getByTestId(id);

/** Resolves with which of the given test ids shows up first. */
async function firstVisible<T extends string>(
  page: Page,
  ids: readonly T[],
  timeout = 15_000,
): Promise<T> {
  const selector = ids.map((id) => `[data-testid="${id}"]`).join(', ');
  const el = page.locator(selector).first();
  await el.waitFor({ state: 'visible', timeout });
  const found = await el.getAttribute('data-testid');
  return found as T;
}

class Org implements OrgScope {
  constructor(
    private readonly page: Page,
    readonly slug: string,
  ) {}

  private url(path = ''): string {
    return `/o/${this.slug}${path}`;
  }

  async isAccessible(): Promise<boolean> {
    await this.page.goto(this.url());
    return (
      (await firstVisible(this.page, ['org-home', 'not-found', 'sign-in'])) ===
      'org-home'
    );
  }

  async members(): Promise<MemberRow[]> {
    await this.page.goto(this.url('/settings/members'));
    await byId(this.page, 'members-page').waitFor();
    const rows = await byId(this.page, 'member-row').all();
    return Promise.all(
      rows.map(async (row) => ({
        email: (await row.getAttribute('data-email')) ?? '',
        role: (await byId(row, 'member-role').innerText())
          .trim()
          .toLowerCase() as Role,
      })),
    );
  }

  async inviteMember(input: { email: string; role: Role }): Promise<void> {
    await this.page.goto(this.url('/settings/members'));
    const form = byId(this.page, 'invite-form');
    await form.getByLabel('Email').fill(input.email);
    await form.getByLabel('Role').selectOption(input.role);
    await byId(this.page, 'send-invite').click();
    const outcome = await firstVisible(this.page, [
      'invite-sent',
      'invite-error',
    ]);
    if (outcome === 'invite-error')
      throw new Error(
        `Invite failed: ${await byId(this.page, 'invite-error').innerText()}`,
      );
  }

  async createExpense(input: NewExpense): Promise<ExpenseRef> {
    await this.page.goto(this.url('/expenses/new'));
    const form = byId(this.page, 'expense-form');
    await form.getByLabel('Amount').fill(input.amount);
    const shownCurrency = await form.getByLabel('Currency').inputValue();
    if (shownCurrency !== input.currency) {
      throw new Error(
        `The form is fixed to ${shownCurrency}, the test asked for ${input.currency}`,
      );
    }
    await form.getByLabel('Date').fill(input.date);
    await form.getByLabel('Category').selectOption({ label: input.category });
    await form.getByLabel('Merchant').fill(input.merchant);
    if (input.description)
      await form.getByLabel('Description').fill(input.description);
    if (input.receiptPath)
      await form.getByLabel('Receipt').setInputFiles(input.receiptPath);
    await byId(this.page, 'create-expense').click();

    const created = this.page
      .waitForURL(EXPENSE_URL)
      .then(() => 'created' as const);
    const failed = byId(this.page, 'expense-error')
      .waitFor()
      .then(() => 'failed' as const);
    if ((await Promise.race([created, failed])) === 'failed') {
      throw new Error(
        `Creating the expense failed: ${await byId(this.page, 'expense-error').innerText()}`,
      );
    }
    return { id: expenseIdFromUrl(this.page.url()) };
  }

  expense(ref: ExpenseRef): ExpensePage {
    return new Expense(this.page, this.slug, ref.id);
  }

  approvalQueue(): ApprovalQueue {
    return new Queue(this.page, this.slug);
  }
}

const EXPENSE_URL = /\/o\/[^/]+\/expenses\/[0-9a-f-]{36}\/?$/;
const expenseIdFromUrl = (url: string): string => {
  const id = new URL(url).pathname.match(/\/expenses\/([0-9a-f-]{36})/)?.[1];
  if (!id) throw new Error(`Not an expense url: ${url}`);
  return id;
};

class Expense implements ExpensePage {
  constructor(
    private readonly page: Page,
    private readonly slug: string,
    private readonly id: string,
  ) {}

  async open(): Promise<void> {
    await this.page.goto(`/o/${this.slug}/expenses/${this.id}`);
  }

  async read(): Promise<ExpenseDetails | null> {
    if (
      (await firstVisible(this.page, [
        'expense-details',
        'not-found',
        'sign-in',
      ])) !== 'expense-details'
    )
      return null;
    const root = byId(this.page, 'expense-details');
    const text = async (id: string) =>
      (await byId(root, id).innerText()).trim();
    const amount = byId(root, 'expense-amount');
    const receipt = byId(root, 'expense-receipt');
    const decision = byId(root, 'expense-decision');
    const hasDescription =
      (await byId(root, 'expense-description').getAttribute('data-empty')) ===
      null;
    return {
      status: (await byId(root, 'expense-status').getAttribute(
        'data-status',
      )) as ExpenseDetails['status'],
      amountMinor: Number(await amount.getAttribute('data-amount-minor')),
      currency: (await amount.getAttribute('data-currency')) ?? '',
      date: await text('expense-date'),
      category: await text('expense-category'),
      merchant: await text('expense-merchant'),
      description: hasDescription ? await text('expense-description') : null,
      ownerEmail: await text('expense-owner'),
      receipt:
        (await receipt.count()) === 0
          ? null
          : {
              fileName: (await receipt.getAttribute('data-file-name')) ?? '',
              mimeType: (await receipt.getAttribute('data-mime-type')) ?? '',
            },
      decision:
        (await decision.count()) === 0
          ? null
          : {
              byEmail: (await decision.getAttribute('data-by-email')) ?? '',
              note: await decision.getAttribute('data-note'),
            },
    };
  }

  async submit(): Promise<void> {
    await byId(this.page, 'submit-expense').click();
    await this.page
      .locator('[data-testid="expense-status"][data-status="submitted"]')
      .waitFor();
  }

  async downloadReceipt(): Promise<Buffer> {
    const href = await byId(this.page, 'receipt-download').getAttribute('href');
    if (!href) throw new Error('This expense has no receipt link');
    // The same URL the browser follows: the API answers with a redirect to a short-lived signed URL.
    const res = await this.page
      .context()
      .request.get(new URL(href, this.page.url()).toString());
    if (!res.ok())
      throw new Error(`Receipt download failed with ${res.status()}`);
    return Buffer.from(await res.body());
  }
}

/**
 * The seeded queue holds 500 rows per org, so rows are looked up through the deep link
 * `?expense=<id>` that the page supports for notifications, not by scrolling a list.
 */
class Queue implements ApprovalQueue {
  constructor(
    private readonly page: Page,
    private readonly slug: string,
  ) {}

  private async open(ref?: ExpenseRef): Promise<boolean> {
    await this.page.goto(
      `/o/${this.slug}/approvals${ref ? `?expense=${ref.id}` : ''}`,
    );
    return (
      (await firstVisible(this.page, [
        'approvals-page',
        'approvals-unavailable',
        'not-found',
        'sign-in',
      ])) === 'approvals-page'
    );
  }

  private row(ref: ExpenseRef) {
    return this.page.locator(
      `[data-testid="approval-row"][data-expense-id="${ref.id}"]`,
    );
  }

  isAvailable(): Promise<boolean> {
    return this.open();
  }

  async contains(ref: ExpenseRef): Promise<boolean> {
    return (await this.open(ref)) && (await this.row(ref).count()) > 0;
  }

  async canDecide(ref: ExpenseRef): Promise<boolean> {
    if (!(await this.open(ref))) return false;
    const approve = byId(this.row(ref), 'approve-expense');
    return (await approve.count()) > 0 && (await approve.isEnabled());
  }

  async approve(ref: ExpenseRef): Promise<void> {
    await this.open(ref);
    await byId(this.row(ref), 'approve-expense').click();
    await this.row(ref).waitFor({ state: 'detached' });
  }

  async reject(ref: ExpenseRef, note: string): Promise<void> {
    await this.open(ref);
    const row = this.row(ref);
    await byId(row, 'reject-expense').click();
    await byId(row, 'reject-note').fill(note);
    await byId(row, 'confirm-reject').click();
    await row.waitFor({ state: 'detached' });
  }
}

class App implements TeamSpendApp {
  constructor(readonly page: Page) {}

  async signInAs(user: UserKey): Promise<void> {
    await this.page.goto('/');
    await byId(this.page, 'sign-in-google').click();
    // On the mock identity provider.
    await byId(this.page, 'oidc-user').selectOption(user);
    await byId(this.page, 'oidc-approve').click();
    const outcome = await firstVisible(this.page, [
      'user-menu',
      'sign-in-error',
    ]);
    if (outcome === 'sign-in-error') {
      throw new Error(
        `Sign-in as ${user} failed: ${await byId(this.page, 'sign-in-error').innerText()}`,
      );
    }
  }

  async signOut(): Promise<void> {
    await byId(this.page, 'sign-out').click();
    await byId(this.page, 'sign-in').waitFor();
  }

  async visibleOrgs(): Promise<string[]> {
    await this.page.goto('/');
    await byId(this.page, 'home').waitFor();
    return this.page
      .locator('[data-testid="org-link"]')
      .evaluateAll((els) => els.map((e) => e.getAttribute('data-slug') ?? ''));
  }

  async createOrganisation(input: NewOrganisation): Promise<OrgScope> {
    await this.page.goto('/orgs/new');
    const form = byId(this.page, 'new-org-form');
    await form.getByLabel('Name').fill(input.name);
    await form.getByLabel('Base currency').selectOption(input.baseCurrency);
    await byId(this.page, 'create-org').click();
    await this.page.waitForURL(/\/o\/[^/]+\/?$/);
    await byId(this.page, 'org-home').waitFor();
    return this.org(slugFromUrl(this.page.url()));
  }

  org(slug: string): OrgScope {
    return new Org(this.page, slug);
  }

  async acceptInvitation(link: string): Promise<{ orgSlug: string }> {
    await this.page.goto(link);
    if (
      (await firstVisible(this.page, [
        'accept-invitation',
        'invitation-error',
      ])) === 'invitation-error'
    ) {
      throw new Error(
        `Invitation not usable: ${await byId(this.page, 'invitation-error').innerText()}`,
      );
    }
    await byId(this.page, 'accept-invitation').click();
    const outcome = await Promise.race([
      this.page.waitForURL(/\/o\/[^/]+\/?$/).then(() => 'joined' as const),
      byId(this.page, 'invitation-error')
        .waitFor()
        .then(() => 'error' as const),
    ]);
    if (outcome === 'error') {
      throw new Error(
        `Invitation not usable: ${await byId(this.page, 'invitation-error').innerText()}`,
      );
    }
    return { orgSlug: slugFromUrl(this.page.url()) };
  }
}

const slugFromUrl = (url: string): string => {
  const slug = new URL(url).pathname.match(/^\/o\/([^/]+)/)?.[1];
  if (!slug) throw new Error(`Not an organisation url: ${url}`);
  return slug;
};

const adapter: Adapter = {
  baseURL: BASE_URL,
  createApp: (page) => new App(page),
  /** Re-seeds Postgres from the committed dataset (sessions go with the truncate). ~8 s. */
  async resetToSeed() {
    execFileSync('pnpm', ['seed'], { cwd: IMPL_ROOT, stdio: 'inherit' });
  },
};

export default adapter;
