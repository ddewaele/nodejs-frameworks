import { expect, test } from "../src/playwright.ts";

// Evaluation §3.5 path 4, reduced to what milestone 1 covers: submit and approve.
// (Reject-with-note, edit and resubmit come in milestone 2.)
test("member submits, approver approves, member sees the decision", async ({ session }) => {
  const carol = await session.signedInAs("user:carol");
  const bob = await session.signedInAs("user:bob"); // approver in acme

  const ref = await carol.org("acme").createExpense({
    amount: "120.00",
    currency: "EUR",
    date: "2026-10-12",
    category: "Travel",
    merchant: `E2E Rail ${Date.now()}`,
  });
  const mine = carol.org("acme").expense(ref);
  await mine.open();
  await mine.submit();
  expect((await mine.read())?.status).toBe("submitted");

  const queue = bob.org("acme").approvalQueue();
  expect(await queue.isAvailable()).toBe(true);
  expect(await queue.contains(ref)).toBe(true);
  expect(await queue.canDecide(ref)).toBe(true);
  await queue.approve(ref);
  expect(await queue.contains(ref)).toBe(false);

  await mine.open();
  const after = await mine.read();
  expect(after?.status).toBe("approved");
  expect(after?.decision?.byEmail).toBe("bob@example.test");
});

test("members get no approval queue", async ({ session }) => {
  const carol = await session.signedInAs("user:carol");
  expect(await carol.org("acme").approvalQueue().isAvailable()).toBe(false);
});

test("an approver cannot approve their own expense", async ({ session }) => {
  const bob = await session.signedInAs("user:bob");
  const acme = bob.org("acme");
  const ref = await acme.createExpense({
    amount: "15.00",
    currency: "EUR",
    date: "2026-10-13",
    category: "Office",
    merchant: `E2E Stationery ${Date.now()}`,
  });
  await acme.expense(ref).submit();

  const queue = acme.approvalQueue();
  expect(await queue.contains(ref)).toBe(true); // visible to approvers ...
  expect(await queue.canDecide(ref)).toBe(false); // ... but not decidable by the owner
});
