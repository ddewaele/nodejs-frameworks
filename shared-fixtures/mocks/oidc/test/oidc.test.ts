import { createHash } from "node:crypto";
import { readTable } from "@teamspend/dataset";
import { createLocalJWKSet, jwtVerify } from "jose";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.ts";

const REDIRECT = "http://app.test/callback";
const verifier = "v".repeat(64);
const challenge = createHash("sha256").update(verifier).digest("base64url");

type App = ReturnType<typeof createApp>;
const form = (data: Record<string, string>) => ({
  method: "POST",
  headers: { "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(data),
});

/** Walk the authorize page and submit the form like a browser would. */
async function authorize(
  app: App,
  provider: "google" | "github",
  user: string,
  decision: "approve" | "deny" = "approve",
  extra: Record<string, string> = {},
) {
  const path = provider === "google" ? "/google/authorize" : "/github/login/oauth/authorize";
  const params: Record<string, string> = {
    client_id: "teamspend",
    redirect_uri: REDIRECT,
    state: "st-1",
    response_type: "code",
    scope: provider === "google" ? "openid email profile" : "user:email",
    ...extra,
  };
  const page = await app.request(`${path}?${new URLSearchParams(params)}`);
  if (page.status === 302) return new URL(page.headers.get("location") as string);
  expect(page.status).toBe(200);
  const res = await app.request(path, form({ ...params, user, decision }));
  expect(res.status).toBe(302);
  return new URL(res.headers.get("location") as string);
}

const googleToken = (app: App, code: string, v: string = verifier) =>
  app.request(
    "/google/token",
    form({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id: "teamspend",
      code_verifier: v,
    }),
  );

describe("google-shaped provider", () => {
  it("serves discovery with the configured issuer", async () => {
    const app = createApp({ baseUrl: "http://idp.test" });
    const doc = await (await app.request("/google/.well-known/openid-configuration")).json();
    expect(doc).toMatchObject({
      issuer: "http://idp.test/google",
      jwks_uri: "http://idp.test/google/jwks",
      code_challenge_methods_supported: ["S256"],
    });
  });

  it("lists every dataset user plus users outside the dataset in a form with a deny button", async () => {
    const app = createApp();
    const html = await (
      await app.request(`/google/authorize?client_id=c&redirect_uri=${REDIRECT}&response_type=code`)
    ).text();
    expect(html.match(/<option /g)).toHaveLength(readTable("users").length + 2);
    expect(html).toContain('value="user:newcomer"');
    expect(html).toContain('data-testid="oidc-deny"');
  });

  it("runs the full code + PKCE flow and signs a verifiable id_token", async () => {
    const app = createApp({ baseUrl: "http://idp.test" });
    const back = await authorize(app, "google", "user:carol", "approve", {
      code_challenge: challenge,
      code_challenge_method: "S256",
      nonce: "n-123",
    });
    expect(back.origin + back.pathname).toBe(REDIRECT);
    expect(back.searchParams.get("state")).toBe("st-1");

    const res = await googleToken(app, back.searchParams.get("code") as string);
    expect(res.status).toBe(200);
    const tok = (await res.json()) as {
      access_token: string;
      id_token: string;
      token_type: string;
    };
    expect(tok.token_type).toBe("Bearer");

    const jwks = createLocalJWKSet(
      (await (await app.request("/google/jwks")).json()) as Parameters<typeof createLocalJWKSet>[0],
    );
    const { payload } = await jwtVerify(tok.id_token, jwks, {
      issuer: "http://idp.test/google",
      audience: "teamspend",
    });
    const carol = readTable("users").find((u) => u.key === "user:carol");
    expect(payload).toMatchObject({
      sub: carol?.identities[0]?.providerAccountId,
      email: "carol@example.test",
      email_verified: true,
      name: "Carol Peeters",
      nonce: "n-123",
    });

    const info = await (
      await app.request("/google/userinfo", {
        headers: { authorization: `Bearer ${tok.access_token}` },
      })
    ).json();
    expect(info).toMatchObject({ email: "carol@example.test", email_verified: true });
    expect(
      (await app.request("/google/userinfo", { headers: { authorization: "Bearer nope" } })).status,
    ).toBe(401);
  });

  it("enforces single-use codes, PKCE and redirect_uri", async () => {
    const app = createApp();
    const code = (
      await authorize(app, "google", "user:alice", "approve", {
        code_challenge: challenge,
        code_challenge_method: "S256",
      })
    ).searchParams.get("code") as string;
    expect((await googleToken(app, code, "wrong-verifier")).status).toBe(400);
    expect((await googleToken(app, code)).status).toBe(400); // consumed by the failed attempt

    const code2 = (await authorize(app, "google", "user:alice")).searchParams.get("code") as string;
    const bad = await app.request(
      "/google/token",
      form({
        grant_type: "authorization_code",
        code: code2,
        redirect_uri: "http://evil.test/cb",
        client_id: "teamspend",
      }),
    );
    expect(await bad.json()).toMatchObject({ error: "invalid_grant" });
  });

  it("reports consent denial to the redirect URI, via the button and via denyNext", async () => {
    const app = createApp();
    const denied = await authorize(app, "google", "user:alice", "deny");
    expect(denied.searchParams.get("error")).toBe("access_denied");
    expect(denied.searchParams.get("state")).toBe("st-1");

    await app.request("/__inspect/config", {
      method: "POST",
      body: JSON.stringify({ denyNext: true }),
    });
    expect((await authorize(app, "google", "user:alice")).searchParams.get("error")).toBe(
      "access_denied",
    );
    expect((await authorize(app, "google", "user:alice")).searchParams.get("code")).toBeTruthy(); // one-shot
  });

  it("can report unverified emails and add latency", async () => {
    const app = createApp();
    await app.request("/__inspect/config", {
      method: "POST",
      body: JSON.stringify({ emailVerified: false, latencyMs: 60 }),
    });
    const code = (await authorize(app, "google", "user:bob")).searchParams.get("code") as string;
    const t0 = Date.now();
    const tok = (await (await googleToken(app, code, "")).json()) as { id_token: string };
    expect(Date.now() - t0).toBeGreaterThanOrEqual(55);
    const claims = JSON.parse(
      Buffer.from(tok.id_token.split(".")[1] as string, "base64url").toString(),
    );
    expect(claims.email_verified).toBe(false);
  });

  it("rejects bad config and restores defaults on reset", async () => {
    const app = createApp();
    expect(
      (
        await app.request("/__inspect/config", {
          method: "POST",
          body: JSON.stringify({ nope: 1 }),
        })
      ).status,
    ).toBe(400);
    await app.request("/__inspect/config", {
      method: "POST",
      body: JSON.stringify({ emailVerified: false }),
    });
    await app.request("/__inspect/reset", { method: "DELETE" });
    expect(await (await app.request("/__inspect/config")).json()).toEqual({
      denyNext: false,
      emailVerified: true,
      latencyMs: 0,
    });
  });
});

describe("github-shaped provider", () => {
  async function login(app: App, accept: string) {
    const back = await authorize(app, "github", "user:bob");
    const res = await app.request("/github/login/oauth/access_token", {
      ...form({
        client_id: "teamspend",
        client_secret: "s",
        code: back.searchParams.get("code") as string,
      }),
      headers: { "content-type": "application/x-www-form-urlencoded", accept },
    });
    return res;
  }

  it("answers access_token as JSON or form-encoded depending on Accept", async () => {
    const app = createApp();
    const json = (await (await login(app, "application/json")).json()) as {
      access_token: string;
      token_type: string;
    };
    expect(json.token_type).toBe("bearer");
    const encoded = new URLSearchParams(await (await login(app, "*/*")).text());
    expect(encoded.get("access_token")).toMatch(/^gho_/);
  });

  it("exposes /user with a private email and /user/emails with the real one", async () => {
    const app = createApp();
    const { access_token } = (await (await login(app, "application/json")).json()) as {
      access_token: string;
    };
    const headers = { authorization: `Bearer ${access_token}` };
    const user = (await (await app.request("/github/user", { headers })).json()) as {
      login: string;
      id: number;
      email: string | null;
    };
    expect(user).toMatchObject({ login: "bob", email: null });
    expect(user.id).toBe(
      Number(
        readTable("users").find((u) => u.key === "user:bob")?.identities[0]?.providerAccountId,
      ),
    );
    const emails = (await (await app.request("/github/user/emails", { headers })).json()) as {
      email: string;
      primary: boolean;
      verified: boolean;
    }[];
    expect(emails[0]).toMatchObject({ email: "bob@example.test", primary: true, verified: true });
    expect(
      (await app.request("/github/user", { headers: { authorization: "token bad" } })).status,
    ).toBe(401);
  });

  it("reports a bad code like GitHub does: HTTP 200 with an error body", async () => {
    const app = createApp();
    const res = await app.request("/github/login/oauth/access_token", {
      ...form({ code: "nope" }),
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ error: "bad_verification_code" });
  });

  it("does not accept a Google code at the GitHub endpoint", async () => {
    const app = createApp();
    const code = (await authorize(app, "google", "user:alice")).searchParams.get("code") as string;
    const res = await app.request("/github/login/oauth/access_token", {
      ...form({ code }),
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    });
    expect(await res.json()).toMatchObject({ error: "bad_verification_code" });
  });
});
