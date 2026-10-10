import { expect, test } from "../src/playwright.ts";

test.describe.configure({ mode: "serial" }); // the second test reuses the org the first one creates

// Golden path 1 (evaluation §3.5): sign in with Google (mocked IdP), create org, invite, accept.
test("new user signs in, creates an org, invites a member who accepts", async ({
  session,
  mail,
}) => {
  // user:newcomer is known to the mock IdP but not to the dataset: first sign-in creates the account.
  const nia = await session.signedInAs("user:newcomer");
  expect(await nia.visibleOrgs()).toEqual([]);

  const hooli = await nia.createOrganisation({ name: "Hooli", baseCurrency: "EUR" });
  expect(hooli.slug).toBe("hooli");
  expect(await nia.visibleOrgs()).toEqual(["hooli"]);
  expect(await hooli.members()).toEqual([{ email: "newcomer@example.test", role: "owner" }]);

  await hooli.inviteMember({ email: "erin@example.test", role: "member" });
  const link = await mail.waitForInvitationLink("erin@example.test");

  // user:erin exists in the dataset without memberships.
  const erin = await session.signedInAs("user:erin");
  expect(await erin.visibleOrgs()).toEqual([]);
  expect(await erin.acceptInvitation(link)).toEqual({ orgSlug: "hooli" });
  expect(await erin.visibleOrgs()).toEqual(["hooli"]);

  expect(await hooli.members()).toEqual(
    expect.arrayContaining([
      { email: "newcomer@example.test", role: "owner" },
      { email: "erin@example.test", role: "member" },
    ]),
  );
});

test("an invitation link works once", async ({ session, mail }) => {
  const nia = await session.signedInAs("user:newcomer");
  const org = nia.org("hooli"); // created by the previous test in this run
  await org.inviteMember({ email: "yara@example.test", role: "member" });
  const link = await mail.waitForInvitationLink("yara@example.test");

  const yara = await session.signedInAs("user:yara");
  await yara.acceptInvitation(link);
  const second = await session.signedInAs("user:yara");
  await expect(second.acceptInvitation(link)).rejects.toThrow();
});
