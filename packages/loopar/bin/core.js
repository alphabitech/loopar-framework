#!/usr/bin/env bun

/**
 * Core boot — the "generator". Starts only the server (HTTP + Vite + realtime
 * + per-request tenant resolution); no tenant is loaded until one is turned On.
 * Every tenant domain is served by its edge (:80/:443, core/edge).
 */
import "./check-runtime.js";
import "./bun-path.ts";
import { coreEnvVars } from "../core/config/core-config.ts";

// process.env follows config/core.json (each value already falls back to the
// inherited env when the file doesn't set it). Always applied: a restart
// by name keeps the env of the first start, so a mode switched in core.json
// would boot with the old NODE_ENV.
for (const [k, v] of Object.entries(coreEnvVars())) {
  process.env[k] = String(v);
}

// Under the supervisor the IPC channel is our link to it: if the supervisor
// goes away (killed, crashed), drain and exit instead of living on as an
// orphan that keeps the port (core/server/warm-boot.ts handles SIGINT).
if (typeof process.send === "function") {
  process.on("disconnect", () => {
    console.warn("[core] the supervisor is gone — shutting down");
    process.kill(process.pid, "SIGINT");
  });
}

const { startCore } = await import("../index.ts");
await startCore();
