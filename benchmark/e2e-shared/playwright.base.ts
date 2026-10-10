import { defineConfig } from "@playwright/test";

/**
 * Implementations re-export this from their own playwright.config.ts:
 *
 *   import { config } from "@teamspend/e2e-shared/playwright.base";
 *   export default config({ adapter: new URL("./adapter.ts", import.meta.url).pathname });
 */
export function config(options: { adapter: string; baseURL?: string }) {
  process.env.TEAMSPEND_ADAPTER = options.adapter;
  return defineConfig({
    testDir: new URL("./specs", import.meta.url).pathname,
    globalSetup: new URL("./global-setup.ts", import.meta.url).pathname,
    // The specs share one seeded database and are written not to collide, but they run in order.
    fullyParallel: false,
    workers: 1,
    retries: 0,
    reporter: [["list"], ["json", { outputFile: "test-results/results.json" }]],
    use: { baseURL: options.baseURL, trace: "retain-on-failure" },
    projects: [{ name: "desktop", use: { viewport: { width: 1280, height: 800 } } }],
  });
}
