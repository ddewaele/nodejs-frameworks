import { createHash, randomBytes } from "node:crypto";
import { createMock, sleep } from "@teamspend/mock-kit";
import type { Context } from "hono";
import { exportJWK, generateKeyPair, type JWK, SignJWT } from "jose";
import { loadUsers, type OidcUser } from "./users.ts";

/**
 * Google- and GitHub-shaped identity providers on one port (spec 03 §3.1).
 *
 *   /google/*   OIDC: discovery, JWKS, authorization code + PKCE, id_token, userinfo
 *   /github/*   OAuth2: authorize, /login/oauth/access_token, /user, /user/emails
 *
 * Config (POST /__inspect/config): { denyNext: true } { emailVerified: false } { latencyMs: 3000 }
 */
export interface OidcConfig {
  denyNext: boolean;
  emailVerified: boolean;
  latencyMs: number;
}

interface PendingCode {
  provider: Provider;
  user: OidcUser;
  clientId: string;
  redirectUri: string;
  scope: string;
  nonce: string | undefined;
  challenge: string | undefined;
  method: string | undefined;
  expiresAt: number;
}

type Provider = "google" | "github";

const AUTH_PATH: Record<Provider, string> = {
  google: "/google/authorize",
  github: "/github/login/oauth/authorize",
};
const PARAMS = [
  "client_id",
  "redirect_uri",
  "response_type",
  "scope",
  "state",
  "nonce",
  "code_challenge",
  "code_challenge_method",
  "login_hint",
] as const;
const KID = "mock-oidc-key-1";

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const b64url = (b: Buffer): string => b.toString("base64url");

export function createApp(options: { baseUrl?: string } = {}) {
  const baseUrl = (options.baseUrl ?? "http://localhost:4400").replace(/\/$/, "");
  const users = loadUsers();
  const defaults: OidcConfig = { denyNext: false, emailVerified: true, latencyMs: 0 };
  let config: OidcConfig = { ...defaults };
  const codes = new Map<string, PendingCode>();
  const tokens = new Map<string, { user: OidcUser; scope: string }>();
  const keys = generateKeyPair("RS256").then(async ({ privateKey, publicKey }) => ({
    privateKey,
    jwk: { ...(await exportJWK(publicKey)), kid: KID, alg: "RS256", use: "sig" } as JWK,
  }));

  const mock = createMock({
    name: "oidc",
    getConfig: () => config,
    onReset: () => {
      config = { ...defaults };
      codes.clear();
      tokens.clear();
    },
    onConfig: (body) => {
      const next = { ...config };
      for (const [k, v] of Object.entries(body)) {
        if (k === "denyNext" && typeof v === "boolean") next.denyNext = v;
        else if (k === "emailVerified" && typeof v === "boolean") next.emailVerified = v;
        else if (k === "latencyMs" && typeof v === "number" && v >= 0) next.latencyMs = v;
        else throw new Error(`unsupported config: ${k}`);
      }
      config = next;
    },
  });
  const app = mock.app;

  app.use("*", async (c, next) => {
    if (config.latencyMs > 0 && !new URL(c.req.url).pathname.startsWith("/__"))
      await sleep(config.latencyMs);
    return next();
  });

  // ---------------------------------------------------------------- shared authorize flow
  const redirectBack = (redirectUri: string, params: Record<string, string | undefined>) => {
    const url = new URL(redirectUri);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
    return url.toString();
  };

  function validate(
    provider: Provider,
    q: Record<string, string | undefined>,
  ): { error: string } | { ok: true } {
    if (!q.client_id) return { error: "client_id is required" };
    if (!q.redirect_uri) return { error: "redirect_uri is required" };
    try {
      new URL(q.redirect_uri);
    } catch {
      return { error: "redirect_uri is not a valid URL" };
    }
    if (provider === "google" && q.response_type !== "code")
      return { error: "only response_type=code is supported" };
    if (q.code_challenge && q.code_challenge_method !== "S256")
      return { error: "only code_challenge_method=S256 is supported" };
    return { ok: true };
  }

  const loginPage = (provider: Provider, q: Record<string, string | undefined>) => {
    const hint = q.login_hint?.toLowerCase();
    const options = users
      .map(
        (u) =>
          `<option value="${esc(u.key)}"${u.email === hint ? " selected" : ""}>${esc(u.name)} (${esc(u.email)})</option>`,
      )
      .join("");
    const hidden = PARAMS.filter((p) => q[p] !== undefined)
      .map((p) => `<input type="hidden" name="${p}" value="${esc(q[p] as string)}">`)
      .join("");
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Mock ${provider} sign-in</title></head>
<body style="font-family:system-ui;max-width:28rem;margin:4rem auto;padding:0 1rem">
<h1>Mock ${provider === "google" ? "Google" : "GitHub"} sign-in</h1>
<p>Test identity provider. <strong>${esc(q.client_id ?? "")}</strong> wants to sign you in.</p>
<form method="post" action="${AUTH_PATH[provider]}" data-testid="oidc-form">${hidden}
<label for="user">Sign in as</label><br>
<select id="user" name="user" data-testid="oidc-user">${options}</select>
<p><button type="submit" name="decision" value="approve" data-testid="oidc-approve">Sign in</button>
<button type="submit" name="decision" value="deny" data-testid="oidc-deny">Deny</button></p>
</form></body></html>`;
  };

  const showLogin = (provider: Provider) => (c: Context) => {
    const q = c.req.query();
    const v = validate(provider, q);
    if ("error" in v) return c.json({ error: "invalid_request", error_description: v.error }, 400);
    if (config.denyNext) {
      config.denyNext = false;
      return c.redirect(
        redirectBack(q.redirect_uri as string, {
          error: "access_denied",
          error_description: "The user denied access",
          state: q.state,
        }),
        302,
      );
    }
    return c.html(loginPage(provider, q));
  };

  const decide = (provider: Provider) => async (c: Context) => {
    const form = Object.fromEntries(
      Object.entries(await c.req.parseBody()).map(([k, v]) => [k, String(v)]),
    );
    const v = validate(provider, form);
    if ("error" in v) return c.json({ error: "invalid_request", error_description: v.error }, 400);
    const redirectUri = form.redirect_uri as string;
    const user = users.find((u) => u.key === form.user);
    if (form.decision !== "approve" || !user) {
      return c.redirect(
        redirectBack(redirectUri, {
          error: "access_denied",
          error_description: "The user denied access",
          state: form.state,
        }),
        302,
      );
    }
    const code = randomBytes(16).toString("hex");
    codes.set(code, {
      provider,
      user,
      clientId: form.client_id as string,
      redirectUri,
      scope: form.scope ?? (provider === "google" ? "openid email profile" : ""),
      nonce: form.nonce,
      challenge: form.code_challenge,
      method: form.code_challenge_method,
      expiresAt: Date.now() + 60_000,
    });
    return c.redirect(redirectBack(redirectUri, { code, state: form.state }), 302);
  };

  /** Exchange a code, enforcing single use, expiry, redirect_uri match and PKCE. */
  function redeem(
    provider: Provider,
    p: Record<string, string>,
  ): { pending: PendingCode } | { error: string; description: string } {
    const pending = codes.get(p.code ?? "");
    codes.delete(p.code ?? "");
    if (!pending || pending.provider !== provider || pending.expiresAt < Date.now())
      return { error: "invalid_grant", description: "Bad or expired authorization code" };
    if (p.redirect_uri && p.redirect_uri !== pending.redirectUri)
      return { error: "invalid_grant", description: "redirect_uri mismatch" };
    if (pending.challenge) {
      const verifier = p.code_verifier ?? "";
      if (!verifier || b64url(createHash("sha256").update(verifier).digest()) !== pending.challenge)
        return { error: "invalid_grant", description: "PKCE verification failed" };
    }
    return { pending };
  }

  const bodyParams = async (c: Context): Promise<Record<string, string>> => {
    const type = c.req.header("content-type") ?? "";
    const raw = type.includes("application/json")
      ? await c.req.json().catch(() => ({}))
      : await c.req.parseBody();
    const out = Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).map(([k, v]) => [k, String(v)]),
    );
    const basic = c.req.header("authorization")?.match(/^Basic (.+)$/i)?.[1];
    if (basic && !out.client_id)
      out.client_id = Buffer.from(basic, "base64").toString().split(":")[0] ?? "";
    return out;
  };

  const bearer = (c: Context): string | undefined =>
    c.req.header("authorization")?.match(/^(?:Bearer|token) (.+)$/i)?.[1];

  // ---------------------------------------------------------------- Google-shaped
  const issuer = `${baseUrl}/google`;
  app.get("/google/.well-known/openid-configuration", (c) =>
    c.json({
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      scopes_supported: ["openid", "email", "profile"],
      token_endpoint_auth_methods_supported: ["client_secret_post", "client_secret_basic", "none"],
      code_challenge_methods_supported: ["S256"],
      claims_supported: [
        "sub",
        "email",
        "email_verified",
        "name",
        "picture",
        "given_name",
        "family_name",
        "locale",
      ],
    }),
  );
  app.get("/google/jwks", async (c) => c.json({ keys: [(await keys).jwk] }));
  app.get("/google/authorize", showLogin("google"));
  app.post("/google/authorize", decide("google"));

  app.post("/google/token", async (c) => {
    const p = await bodyParams(c);
    if (p.grant_type !== "authorization_code")
      return c.json({ error: "unsupported_grant_type" }, 400);
    const r = redeem("google", p);
    if ("error" in r) return c.json({ error: r.error, error_description: r.description }, 400);
    const { pending } = r;
    const u = pending.user;
    const [given, ...family] = u.name.split(" ");
    const now = Math.floor(Date.now() / 1000);
    const idToken = await new SignJWT({
      azp: pending.clientId,
      email: u.email,
      email_verified: config.emailVerified,
      name: u.name,
      given_name: given,
      family_name: family.join(" "),
      picture: u.picture,
      locale: u.locale,
      ...(pending.nonce ? { nonce: pending.nonce } : {}),
    })
      .setProtectedHeader({ alg: "RS256", kid: KID, typ: "JWT" })
      .setIssuer(issuer)
      .setAudience(pending.clientId)
      .setSubject(u.googleSub)
      .setIssuedAt(now)
      .setExpirationTime(now + 3600)
      .sign((await keys).privateKey);
    const accessToken = `ya29.mock-${randomBytes(24).toString("hex")}`;
    tokens.set(accessToken, { user: u, scope: pending.scope });
    return c.json({
      access_token: accessToken,
      expires_in: 3599,
      scope: pending.scope,
      token_type: "Bearer",
      id_token: idToken,
    });
  });

  app.get("/google/userinfo", (c) => {
    const t = tokens.get(bearer(c) ?? "");
    if (!t)
      return c.json(
        { error: { code: 401, message: "Invalid Credentials", status: "UNAUTHENTICATED" } },
        401,
      );
    const u = t.user;
    return c.json({
      sub: u.googleSub,
      email: u.email,
      email_verified: config.emailVerified,
      name: u.name,
      picture: u.picture,
      locale: u.locale,
    });
  });

  // ---------------------------------------------------------------- GitHub-shaped
  app.get(AUTH_PATH.github, showLogin("github"));
  app.post(AUTH_PATH.github, decide("github"));

  app.post("/github/login/oauth/access_token", async (c) => {
    const p = await bodyParams(c);
    const wantsJson = (c.req.header("accept") ?? "").includes("application/json");
    const reply = (body: Record<string, string>) =>
      wantsJson
        ? c.json(body)
        : c.text(new URLSearchParams(body).toString(), 200, {
            "content-type": "application/x-www-form-urlencoded",
          });
    const r = redeem("github", p);
    // GitHub reports OAuth errors with HTTP 200.
    if ("error" in r)
      return reply({ error: "bad_verification_code", error_description: r.description });
    const accessToken = `gho_mock${randomBytes(18).toString("hex")}`;
    tokens.set(accessToken, { user: r.pending.user, scope: r.pending.scope });
    return reply({ access_token: accessToken, scope: r.pending.scope, token_type: "bearer" });
  });

  const githubUser = (c: Context) => tokens.get(bearer(c) ?? "");
  const unauthorized = (c: Context) =>
    c.json({ message: "Bad credentials", documentation_url: "https://docs.github.com/rest" }, 401);

  app.get("/github/user", (c) => {
    const t = githubUser(c);
    if (!t) return unauthorized(c);
    const u = t.user;
    // Like a real account with a private email: `email` is null, so clients must call /user/emails.
    return c.json({
      login: u.githubLogin,
      id: u.githubId,
      avatar_url: u.picture,
      name: u.name,
      email: null,
      type: "User",
    });
  });

  app.get("/github/user/emails", (c) => {
    const t = githubUser(c);
    if (!t) return unauthorized(c);
    const u = t.user;
    return c.json([
      { email: u.email, primary: true, verified: config.emailVerified, visibility: "private" },
      {
        email: `${u.githubId}+${u.githubLogin}@users.noreply.github.com`,
        primary: false,
        verified: true,
        visibility: null,
      },
    ]);
  });

  return app;
}
