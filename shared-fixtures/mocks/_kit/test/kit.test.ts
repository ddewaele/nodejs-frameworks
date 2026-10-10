import { describe, expect, it } from "vitest";
import { createMock, parsePort } from "../src/index.ts";

describe("mock kit", () => {
  it("records requests, resets, and rejects bad config", async () => {
    let flag = false;
    const mock = createMock({
      name: "t",
      onConfig: (b) => {
        flag = b.flag === true;
      },
      onReset: () => {
        flag = false;
      },
      getConfig: () => ({ flag }),
    });
    mock.app.post("/thing", (c) => c.json({ ok: true }));

    await mock.app.request("/thing?x=1", {
      method: "POST",
      body: "hello",
      headers: { "x-test": "1" },
    });
    const log = (await (await mock.app.request("/__inspect/requests")).json()) as {
      path: string;
      body: string;
      query: { x: string };
      headers: Record<string, string>;
    }[];
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ path: "/thing", body: "hello", query: { x: "1" } });
    expect(log[0]?.headers["x-test"]).toBe("1");

    expect(
      (
        await mock.app.request("/__inspect/config", {
          method: "POST",
          body: JSON.stringify({ flag: true }),
        })
      ).status,
    ).toBe(200);
    expect(flag).toBe(true);
    expect(
      (await mock.app.request("/__inspect/config", { method: "POST", body: "[]" })).status,
    ).toBe(400);

    expect((await mock.app.request("/__inspect/reset", { method: "DELETE" })).status).toBe(204);
    expect(flag).toBe(false);
    expect(await (await mock.app.request("/__inspect/requests")).json()).toEqual([]);
    expect(await (await mock.app.request("/__health")).json()).toEqual({ ok: true, mock: "t" });
  });

  it("parses ports", () => {
    expect(parsePort(["--port", "4500"], 1)).toBe(4500);
    expect(parsePort([], 4401)).toBe(4401);
    expect(() => parsePort(["--port", "x"], 1)).toThrow();
  });
});
