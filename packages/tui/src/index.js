#!/usr/bin/env bun

/**
 * Loopar TUI — interactive tenant manager for the terminal.
 *
 * Same data source as the Tenant Manager UI and the CLI: tenants are read
 * PHYSICALLY from sites/<name>/config.json via tenant-builder.ts, and the tenant
 * lifecycle comes from tenant-ops.ts — the SAME shared ops the TenantManager
 * entity (Desk UI / control plane) uses. No tenant process, no Entity, no
 * database is needed to run this ("bare mode").
 *
 * Modules:
 *   term.ts    ANSI, screen lifecycle, quit
 *   state.ts   shared mutable state
 *   ui.ts      buttons, text and modals
 *   screen.ts  "draw again", for whoever changes what is shown
 *   wizard.ts  questions in a modal
 *   render.ts  frame drawing + clickable regions (tabs, sidebar + panel, modals)
 *   actions.ts tenant actions, dispatcher, wizard/confirm flows
 *   logs.ts    log-tail tab (the supervisor's log files + its live stream)
 *   tests.ts   tests tab (node:test in a child process, live results)
 *   health.ts  server tab data: process CPU/memory, core health, machine, alerts
 *   code.ts    code section: build, rollback, install, check, a CLI console
 *   render-code.ts  code section drawing
 *   render-server.ts  server tab drawing
 *   backups.ts the selected tenant's backups (tenants panel: tree, back up, restore, delete)
 *   backup-tree.ts lineage tree (same model as the desk's Backups page)
 *   core-ipc.ts asks the running core to restore (supervisor messages)
 *   keys.ts    raw bytes → key, mouse and paste events
 *   input.ts   what each key and click does
 *   help.ts    the keys of each section (the ? window)
 *
 * Usage:
 *   loopar-tui          interactive TUI (or: bun start)
 *   loopar-tui --list   print tenants as JSON and exit (no TTY)
 *
 * Env:
 *   LOOPAR_TUI_NO_SUPERVISOR=1   never touch the supervisor (statuses show as "n/a")
 */

// This entry stays .js on purpose (like bin/core.js): it must load on any
// runtime to tell an outdated install to upgrade, before a .ts module is touched.
import "../../loopar/bin/check-runtime.js";

const IS_LIST = process.argv.includes("--list");
let bootTimer = null;

if (!IS_LIST && process.stdout.isTTY) {
  const frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  let i = 0;
  const draw = () =>
    process.stdout.write(`\r \x1b[36m${frames[i = (i + 1) % frames.length]}\x1b[0m \x1b[36m◆ LOOPAR\x1b[0m starting tenant manager… `);
  draw();
  bootTimer = setInterval(draw, 80);
}

const { A, enterScreen, exitScreen, quit, silenced } = await import("./term.ts");
const { state, NO_SUPERVISOR } = await import("./state.ts");
const { render } = await import("./render.ts");
const { setRender } = await import("./screen.ts");
setRender(render);
const { loadRows, actions } = await import("./actions.ts");
const { onData } = await import("./input.ts");
const { notice, errText } = await import("./notice.ts");
const { startCoreProcess, coreProcessStatus } = await import("loopar/bin/process-manager");
const { initHealth, openServer } = await import("./health.ts");
const { preload } = await import("./lazy.ts");

if (bootTimer) {
  clearInterval(bootTimer);
  process.stdout.write("\r\x1b[2K"); // clear the spinner line
}

async function main() {
  // Non-interactive mode for scripts / testing: --list prints JSON and exits.
  if (IS_LIST) {
    await loadRows();
    console.log(JSON.stringify(state.rows, null, 2));
    process.exit(0);
  }

  if (!process.stdout.isTTY || !process.stdin.isTTY) {
    console.error("loopar-tui needs an interactive terminal (or use --list).");
    process.exit(1);
  }

  enterScreen();
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdin.on("data", onData);
  process.stdout.on("resize", render);
  process.on("SIGINT", () => quit());
  process.on("SIGTERM", () => quit());

  // However the process ends, the terminal comes back usable: mouse tracking
  // left on prints every scroll in the shell as escape codes ("65;11;12M…").
  const restoreTerminal = () => {
    try { exitScreen(); process.stdin.setRawMode?.(false); } catch (_) { /* stdout gone */ }
  };
  process.on("exit", restoreTerminal);
  const crash = (err) => {
    restoreTerminal();
    console.error("\nloopar-tui stopped on an unexpected error (the core keeps running):\n", err?.stack || err);
    process.exit(1);
  };
  process.on("uncaughtException", crash);
  process.on("unhandledRejection", crash);

  state.message = "loading tenants...";
  await loadRows(false);
  render();
  // The tenant operations and the backup engine (knex, the database drivers)
  // load now, behind the first frame — not before it (lazy.ts).
  preload();

  // Statuses arrive async so the UI paints instantly even if the supervisor is cold.
  await loadRows();

  // Ensure the core is up. The TUI manages tenants, but a tenant only serves
  // while loopar-core is running — so opening the manager should also bring the
  // server up.
  if (!NO_SUPERVISOR) {
    try {
      const status = await coreProcessStatus();
      if (status !== "online") {
        state.busy = true;
        state.message = "core is down — starting it…";
        render();
        await silenced(() => startCoreProcess());
        state.message = "core started";
        state.messageKind = "ok";
        state.busy = false;
        await loadRows();
      }
    } catch (err) {
      state.busy = false;
      notice(`The server could not start: ${errText(err)}`, "error", "Server");
    }
  }

  // First-boot fast path: exactly one tenant and it's stopped — the state
  // right after a fresh install (ensure-site creates `dev`)
  if (!NO_SUPERVISOR && state.rows.length === 1 && state.rows[0].status === "stopped") {
    const only = state.rows[0];
    state.busy = true;
    state.message = `only tenant is stopped — starting ${only.name}...`;
    render();
    try {
      const msg = await actions.start(only.name);
      if (/fail/i.test(msg)) notice(msg, "error");
      else { state.message = msg; state.messageKind = "ok"; }
    } catch (err) {
      notice(errText(err), "error");
    }
    await loadRows();
    state.busy = false;
  } else {
    state.message = "";
    state.messageKind = "info";
  }
  render();

  // A build started before this TUI opened (from here or elsewhere): follow it.
  await initHealth().catch(() => {});

  // The SERVER tab opens first: the server's health and logs.
  if (state.view === "server") openServer();

  // The mouse, also while nothing is drawn (the tests tab at rest).
  setInterval(() => process.stdout.write(A.mouseKeep), 2000);

  // Keep statuses fresh (the server tab polls its own numbers in health.ts).
  setInterval(async () => {
    if (state.busy || state.mode !== "list" || state.view === "tests") return;
    await loadRows();
    render();
  }, 4000);
}

main().catch((err) => {
  exitScreen();
  console.error(err);
  process.exit(1);
});
