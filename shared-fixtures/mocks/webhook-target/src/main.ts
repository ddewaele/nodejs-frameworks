import { listen, parsePort } from "@teamspend/mock-kit";
import { createApp } from "./app.ts";

listen(createApp(), parsePort(process.argv, 4401), "webhook-target");
