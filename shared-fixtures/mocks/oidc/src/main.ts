import { listen, parseFlag, parsePort } from "@teamspend/mock-kit";
import { createApp } from "./app.ts";

const port = parsePort(process.argv, 4400);
const baseUrl =
  parseFlag(process.argv, "--base-url") ?? process.env.MOCK_BASE_URL ?? `http://localhost:${port}`;
listen(createApp({ baseUrl }), port, "oidc");
