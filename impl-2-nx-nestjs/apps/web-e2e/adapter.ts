import { execFileSync } from 'node:child_process';
import type {
  Adapter,
  ApprovalQueue,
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

  createExpense(_input: NewExpense): Promise<ExpenseRef> {
    throw new Error('createExpense: not implemented yet');
  }

  expense(_ref: ExpenseRef): ExpensePage {
    throw new Error('expense: not implemented yet');
  }

  approvalQueue(): ApprovalQueue {
    throw new Error('approvalQueue: not implemented yet');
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
