#!/usr/bin/env bun

/**
 * Core boot — the "generator". Starts only the server (HTTP + Vite + realtime
 * + per-request tenant resolution); no tenant is loaded until one is turned On.
 * Every tenant domain routes here via Caddy's catch-all.
 *
 * No top-level await in this file: pm2 (on Bun) loads it with require().
 */
import "./check-runtime.js";
import { coreEnvVars } from "../core/config/core-config.ts";

// process.env follows config/core.json (each value already falls back to the
// inherited env when the file doesn't set it). Always applied: a pm2 restart
// by name keeps the env of the first start, so a mode switched in core.json
// would boot with the old NODE_ENV.
for (const [k, v] of Object.entries(coreEnvVars())) {
  process.env[k] = String(v);
}

import("../index.ts")
  .then(({ startCore }) => startCore())
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
