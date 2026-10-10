import { describe, expect, it } from "vitest";
import { createApp, sign } from "../src/app.ts";

const post = (
  app: ReturnType<typeof createApp>,
  name: string,
  body: string,
  headers: Record<string, string> = {},
) => app.request(`/hook/${name}`, { method: "POST", body, headers });
const config = (app: ReturnType<typeof createApp>, body: unknown) =>
  app.request("/__inspect/config", { method: "POST", body: JSON.stringify(body) });
const log = async (app: ReturnType<typeof createApp>) =>
  (await (await app.request("/__inspect/requests")).json()) as {
    path: string;
    body: string;
    meta?: Record<string, unknown>;
  }[];

describe("webhook target", () => {
  it("accepts any hook name and records the delivery", async () => {
    const app = createApp();
    const res = await post(app, "anything", '{"a":1}');
    expect(res.status).toBe(200);
    const [entry] = await log(app);
    expect(entry).toMatchObject({
      path: "/hook/anything",
      body: '{"a":1}',
      meta: { signature: "unchecked", attempt: 1 },
    });
  });

  it("verifies HMAC signatures", async () => {
    const app = createApp();
    await config(app, { secret: "s3cret" });
    const ts = String(Math.floor(Date.now() / 1000));
    const body = '{"event":"expense.approved"}';
    await post(app, "h", body, {
      "x-teamspend-timestamp": ts,
      "x-teamspend-signature": sign("s3cret", ts, body),
    });
    await post(app, "h", body, {
      "x-teamspend-timestamp": ts,
      "x-teamspend-signature": sign("wrong", ts, body),
    });
    await post(app, "h", body);
    await post(app, "h", `${body} `, {
      "x-teamspend-timestamp": ts,
      "x-teamspend-signature": sign("s3cret", ts, body),
    });
    expect((await log(app)).map((r) => r.meta?.signature)).toEqual([
      "valid",
      "invalid",
      "missing",
      "invalid",
    ]);
  });

  it("fails the first N deliveries to one hook only, then recovers", async () => {
    const app = createApp();
    await config(app, { hook: "flaky", failTimes: 2, status: 502 });
    expect((await post(app, "flaky", "{}")).status).toBe(502);
    expect((await post(app, "other", "{}")).status).toBe(200);
    expect((await post(app, "flaky", "{}")).status).toBe(502);
    expect((await post(app, "flaky", "{}")).status).toBe(200);
  });

  it("defaults failures to 503, redirects, and holds responses", async () => {
    const app = createApp();
    await config(app, { hook: "a", failTimes: 1 });
    expect((await post(app, "a", "{}")).status).toBe(503);
    await config(app, { hook: "r", redirectTo: "http://elsewhere.test/x" });
    const redirected = await post(app, "r", "{}");
    expect(redirected.status).toBe(302);
    expect(redirected.headers.get("location")).toBe("http://elsewhere.test/x");
    await config(app, { hook: "slow", timeoutMs: 80 });
    const t0 = Date.now();
    await post(app, "slow", "{}");
    expect(Date.now() - t0).toBeGreaterThanOrEqual(75);
  });

  it("rejects bad config and clears everything on reset", async () => {
    const app = createApp();
    expect((await config(app, { hook: "x", nonsense: 1 })).status).toBe(400);
    expect((await config(app, { foo: "bar" })).status).toBe(400);
    await config(app, { secret: "s", hook: "x", failTimes: 5 });
    await app.request("/__inspect/reset", { method: "DELETE" });
    expect((await post(app, "x", "{}")).status).toBe(200);
    expect(await log(app)).toHaveLength(1);
  });
});
