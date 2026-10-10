import { resetEverything } from "./src/playwright.ts";

export default async function globalSetup(): Promise<void> {
  await resetEverything();
}
