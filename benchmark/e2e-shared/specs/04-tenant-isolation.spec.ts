import { seededExpense, unknownExpense } from "../src/data.ts";
import { expect, test } from "../src/playwright.ts";

// Spec §7.1: a test must prove that user A cannot read org B's data by id.
// The browser-level half of the proof; every implementation also needs one at its API layer.
const globexExpense = seededExpense("expense:globex:00042");

test("a member of one org cannot reach another org or its expenses", async ({ session }) => {
  const carol = await session.signedInAs("user:carol"); // member of acme only

  expect(await carol.org("acme").isAccessible()).toBe(true);
  expect(await carol.org("globex").isAccessible()).toBe(false);
  expect(await carol.org("initech").isAccessible()).toBe(false);

  // A real Globex expense looks exactly like one that does not exist.
  const real = carol.org("globex").expense(globexExpense);
  const missing = carol.org("globex").expense(unknownExpense());
  await real.open();
  expect(await real.read()).toBeNull();
  await missing.open();
  expect(await missing.read()).toBeNull();
});

test("an org-scoped url cannot be used to read another org's expense by id", async ({
  session,
}) => {
  const dave = await session.signedInAs("user:dave"); // member of all three orgs
  const rightOrg = dave.org("globex").expense(globexExpense);
  await rightOrg.open();
  expect(await rightOrg.read()).not.toBeNull();

  const wrongOrg = dave.org("acme").expense(globexExpense);
  await wrongOrg.open();
  expect(await wrongOrg.read()).toBeNull();
});

test("a user without memberships sees no organisation", async ({ session }) => {
  // Not erin: spec 01 adds her to an org. user:unverified is known to the IdP only, so it has no
  // memberships whatever ran before.
  const una = await session.signedInAs("user:unverified");
  expect(await una.visibleOrgs()).toEqual([]);
  expect(await una.org("acme").isAccessible()).toBe(false);
});

test("a signed-out visitor cannot reach an organisation", async ({ session }) => {
  const visitor = await session.anonymous();
  expect(await visitor.org("acme").isAccessible()).toBe(false);
});
