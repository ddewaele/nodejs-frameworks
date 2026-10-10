import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { sampleReceipt } from "../src/data.ts";
import { expect, test } from "../src/playwright.ts";

// Golden path 2 (evaluation §3.5): create an expense with a receipt from the desktop UI.
test("member creates an expense with a receipt", async ({ session }) => {
  const carol = await session.signedInAs("user:carol");
  const acme = carol.org("acme");
  const receiptPath = sampleReceipt("sample-01.jpg");

  const merchant = `E2E Bistro ${Date.now()}`;
  const ref = await acme.createExpense({
    amount: "23.40",
    currency: "EUR", // acme's base currency
    date: "2026-10-15",
    category: "Meals",
    merchant,
    description: "Client lunch",
    receiptPath,
  });

  const page = acme.expense(ref);
  await page.open();
  expect(await page.read()).toEqual({
    status: "draft",
    amountMinor: 2340,
    currency: "EUR",
    date: "2026-10-15",
    category: "Meals",
    merchant,
    description: "Client lunch",
    ownerEmail: "carol@example.test",
    receipt: { fileName: "sample-01.jpg", mimeType: "image/jpeg" },
    decision: null,
  });

  // The bytes survived the direct-to-storage upload.
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  expect(sha(await page.downloadReceipt())).toBe(sha(readFileSync(receiptPath)));
});

test("a PDF receipt is accepted too", async ({ session }) => {
  const carol = await session.signedInAs("user:carol");
  const acme = carol.org("acme");
  const ref = await acme.createExpense({
    amount: "9.99",
    currency: "EUR",
    date: "2026-10-14",
    category: "Software",
    merchant: `E2E SaaS ${Date.now()}`,
    receiptPath: sampleReceipt("sample-31.pdf"),
  });
  const details = await acme.expense(ref).read();
  expect(details?.receipt).toEqual({ fileName: "sample-31.pdf", mimeType: "application/pdf" });
});
