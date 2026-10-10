import { type BrowserContext, test as base, type Page } from "@playwright/test";
import type { Adapter, TeamSpendApp, UserKey } from "./contract.ts";
import { MailCatcher } from "./mail.ts";

const MOCKS = [4400, 4401].map((p) => `http://localhost:${p}`);

/** Loads the implementation's adapter from `TEAMSPEND_ADAPTER` (absolute path to a .ts file). */
export async function loadAdapter(): Promise<Adapter> {
  const path = process.env.TEAMSPEND_ADAPTER;
  if (!path)
    throw new Error(
      "Set TEAMSPEND_ADAPTER to the absolute path of the implementation's adapter module",
    );
  return (await import(path)).default as Adapter;
}

/** Reset the system under test and every shared test double. Run once before the suite. */
export async function resetEverything(): Promise<void> {
  const adapter = await loadAdapter();
  await adapter.resetToSeed();
  await new MailCatcher().clear();
  for (const mock of MOCKS) await fetch(`${mock}/__inspect/reset`, { method: "DELETE" });
}

export interface Session {
  /** A new, isolated browser context, signed in as `user`. Several can be alive at once. */
  signedInAs(user: UserKey): Promise<TeamSpendApp>;
  /** A new, signed-out browser context. */
  anonymous(): Promise<TeamSpendApp>;
}

export const test = base.extend<{ session: Session; mail: MailCatcher }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright requires a destructuring pattern here
  mail: async ({}, use) => use(new MailCatcher()),
  session: async ({ browser }, use) => {
    const adapter = await loadAdapter();
    const contexts: BrowserContext[] = [];
    const open = async (): Promise<{ app: TeamSpendApp; page: Page }> => {
      const context = await browser.newContext({ baseURL: adapter.baseURL });
      contexts.push(context);
      const page = await context.newPage();
      return { app: adapter.createApp(page), page };
    };
    await use({
      async signedInAs(user) {
        const { app } = await open();
        await app.signInAs(user);
        return app;
      },
      async anonymous() {
        return (await open()).app;
      },
    });
    await Promise.all(contexts.map((c) => c.close()));
  },
});

export { expect } from "@playwright/test";
