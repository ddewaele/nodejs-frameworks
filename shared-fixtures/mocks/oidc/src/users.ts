import { accountIdFor, readTable, type User } from "@teamspend/dataset";

export interface OidcUser {
  key: string;
  email: string;
  name: string;
  picture: string;
  locale: string;
  googleSub: string;
  githubId: number;
  githubLogin: string;
}

function fromDataset(u: User): OidcUser {
  const handle = u.key.slice("user:".length);
  return {
    key: u.key,
    email: u.email,
    name: u.displayName,
    picture: u.avatarUrl,
    locale: u.locale,
    googleSub:
      u.identities.find((i) => i.provider === "google")?.providerAccountId ??
      accountIdFor(handle, "google"),
    githubId: Number(
      u.identities.find((i) => i.provider === "github")?.providerAccountId ??
        accountIdFor(handle, "github"),
    ),
    githubLogin: handle,
  };
}

/**
 * Everyone in the dataset can sign in with either provider, plus users who are NOT in the
 * dataset so first-sign-in (user creation) can be tested.
 */
export function loadUsers(): OidcUser[] {
  const seeded = readTable("users").map(fromDataset);
  const extras: [string, string][] = [
    ["newcomer", "Nia Newcomer"],
    ["unverified", "Una Unverified"],
  ];
  return [
    ...seeded,
    ...extras.map(([handle, name]) => ({
      key: `user:${handle}`,
      email: `${handle}@example.test`,
      name,
      picture: `https://avatars.example.test/u/${handle}.png`,
      locale: "en",
      googleSub: accountIdFor(handle, "google"),
      githubId: Number(accountIdFor(handle, "github")),
      githubLogin: handle,
    })),
  ];
}
