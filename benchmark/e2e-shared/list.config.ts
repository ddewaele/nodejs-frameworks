import { config } from "./playwright.base.ts";

// Only used to check that the specs load: `pnpm list`.
export default config({ adapter: new URL("./src/contract.ts", import.meta.url).pathname });
