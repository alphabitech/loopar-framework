/**
 * Tenant actions + the wizard/confirm flows. Orchestration comes from
 * tenant-ops.ts — the SAME shared lifecycle the TenantManager entity (Desk UI /
 * control plane) uses — so every surface manages tenants identically.
 */
import { spawn } from "child_process";
import { tenantList, isLocalDomain } from "loopar/bin/tenant/tenant-builder";
import { tenantOps } from "./lazy.ts";
import { coreEnv, setCoreMode, corePort, edgeEnabled, edgeConfig } from "loopar/core/config/core-config";
import { distIsReady } from "loopar/core/server/runtime-mode";
import { restartCoreProcess, startCoreProcess, coreProcessStatus, killDaemon } from "loopar/bin/process-manager";
import { silenced, quit } from "./term.ts";
import { state, NO_SUPERVISOR } from "./state.ts";
import { render } from "./render.ts";
import { resetLogBus } from "./logs.ts";
import { showServerLogs, afterSupervisorRestart, refreshServer, serverState } from "./health.ts";
import { serviceStatus } from "loopar/bin/supervisor/service";
import { buildRunning } from "./code.ts";
import { listReleases, activateRelease } from "loopar/bin/releases";
import { forgetBackups, reloadBackups } from "./backups.ts";
import { clearInCore } from "./core-ipc.ts";
import { working, allowedWhileWorking } from "./working.ts";
import { notice, errText } from "./notice.ts";

/** The core's edge (core/edge) answering on its http port: { port } or null. */
let edgeState = null;

async function probeEdge() {
  if (!edgeEnabled()) return (edgeState = null);
  const { httpPort } = edgeConfig();
  try {
    const res = await fetch(`http://127.0.0.1:${httpPort}/.well-known/loopar-edge`, { signal: AbortSignal.timeout(400) });
    edgeState = res.ok && (await res.text()) === "loopar" ? { port: httpPort } : null;
  } catch (_) { edgeState = null; }
  return edgeState;
}

export async function loadRows(withStatus = true) {
  const edge = withStatus ? await probeEdge() : edgeState;

  if (withStatus && !NO_SUPERVISOR) {
    try { state.coreStatus = await coreProcessStatus(); }
    catch { /* keep last known */ }
  }

  const all = tenantList()
    .map((t) => {
      // The edge serves every tenant domain on its http port (and redirects
      // to https where there is a certificate). Without it, a local domain is
      // answered by the core on its own port: <name>.localhost:<port>.
      const url = edge
        ? (edge.port !== 80 ? `http://${t.domain}:${edge.port}/desk` : `http://${t.domain}/desk`)
        : (isLocalDomain(t.domain) ? `http://${t.domain}:${corePort()}/desk` : `http://${t.domain}/desk`);
      return {
        name: t.name,
        domain: t.domain,
        url,
        status: t.online ? "online" : "stopped",
        controlPlane: t.controlPlane,
      };
    })
    .sort((a, b) => Number(b.name === "dev") - Number(a.name === "dev") || a.name.localeCompare(b.name));

  state.rows = all;
  if (state.selected >= all.length) state.selected = Math.max(0, all.length - 1);
}

// ─── Open in browser ────────────────────────────────────────────────────────

/**
 * Can a browser opened here be seen by whoever uses this terminal? Not over
 * SSH (it would open on the server's screen, if it has one), nor on a Linux
 * without a graphical session.
 */
function hasBrowser() {
  const display = !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);
  if (display) return true;
  if (process.env.SSH_CONNECTION || process.env.SSH_TTY) return false;
  return process.platform === "darwin" || process.platform === "win32" || !!process.env.WSL_DISTRO_NAME;
}

/** Open `url` in the browser; false when there is none (the caller shows the URL). */
export function openUrl(url): Promise<boolean> {
  if (!hasBrowser()) return Promise.resolve(false);
  const [cmd, args] =
    process.platform === "darwin" ? ["open", [url]] :
    process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] :
    ["xdg-open", [url]];
  // A missing command is reported by the "error" event, not thrown; without
  // a listener it would end the TUI.
  return new Promise((resolve) => {
    try {
      const child = spawn(cmd, args, { stdio: "ignore", detached: true });
      child.once("error", () => resolve(false));
      child.once("spawn", () => { child.unref(); resolve(true); });
    } catch (_) {
      resolve(false);
    }
  });
}

/** Open a tenant's URL, or show it when no browser can be opened from here. */
async function openTenant(sel) {
  if (await openUrl(sel.url)) {
    state.message = `opening ${sel.url}`; state.messageKind = "ok";
    return;
  }
  const local = isLocalDomain(sel.domain);
  const port = new URL(sel.url).port || "80";
  notice(`No browser can be opened from this terminal. The address is:\n\n${sel.url}${local
    ? `\n\nIt only answers on this machine. From your computer, reach it through SSH: ssh -L ${port}:127.0.0.1:${port} user@server`
    : ""}`, "warn", `Open · ${sel.name}`);
}

export const actions = {
  start: (name) => silenced(async () => {
    const suffix = await (await tenantOps()).activate(name);
    return `${name} turned on${suffix}`;
  }),

  stop: (name) => silenced(async () => {
    await (await tenantOps()).suspend(name);
    return `${name} suspended`;
  }),

  restart: (name) => silenced(async () => {
    await (await tenantOps()).reload(name);
    return `${name} reloaded (applies on next request)`;
  }),

  // Suspend alias kept for the old "unregister" keybinding.
  unregister: (name) => silenced(async () => {
    await (await tenantOps()).suspend(name);
    return `${name} suspended`;
  }),

  async destroy(name) {
    await silenced(async () => (await tenantOps()).destroyTenant(name, { removePath: true }));
    return `${name} destroyed (database dropped, sites/${name} removed)`;
  },

  async controlPlane(name, on) {
    await (await tenantOps()).setControlPlane(name, on);
    return on
      ? `${name} is now a control plane (applies on its next request)`
      : `${name} is no longer a control plane`;
  },

  async reset(name) {
    const dialect = await silenced(async () => (await tenantOps()).resetTenant(name));
    return `${name} reset (${dialect} database dropped) — opens the setup wizard on next request`;
  },
};

async function execute(action, name, ...args) {
  state.busy = true; render();
  try {
    const msg = await actions[action](name, ...args);
    // Quick actions report success in the status line; failures in a notice.
    if (/fail|not found/i.test(msg)) notice(msg, "error");
    else { state.message = msg; state.messageKind = "ok"; }
  } catch (err) {
    notice(errText(err), "error");
  }
  await loadRows();
  state.busy = false;
  render();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CORE_READY_MS = 45_000;

/**
 * After a restart the core may report "online" before its port answers: wait until
 * its port answers anything (any HTTP status counts), or give up.
 */
async function waitForCore() {
  const url = `http://127.0.0.1:${corePort()}/`;
  const until = Date.now() + CORE_READY_MS;
  while (Date.now() < until) {
    try {
      await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(1500) });
      return;
    } catch { await sleep(500); }
  }
  throw new Error(`the server restarted but :${corePort()} does not answer yet — see Logs`);
}

/** Restart the core process and wait until it serves. */
async function restartCore(step) {
  step("Restarting the core process");
  const ok = await silenced(() => restartCoreProcess());
  if (!ok) throw new Error("the server did not restart with the new code — see its logs in the SERVER tab");
  step(`Waiting for :${corePort()} to answer`);
  await waitForCore();
}

async function restartServer(title = "Restarting the server") {
  try {
    await working(title, restartCore);
    notice(`The server is up and answers on :${corePort()}.`, "ok", "Server");
  } catch (err) {
    notice(errText(err), "error", "Server");
  }
  await loadRows();
  return render();
}

const releaseWhen = (at) => (at ? new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "?");

/**
 * Rollback: make another release the live one (dist → it) and restart the
 * core so it serves it. The previous release by default; back to the newest
 * when a rollback is live. In development the core serves the source, so
 * only the link changes (it applies once in production).
 */
function requestRollback() {
  if (buildRunning()) {
    notice("A build is running: wait for it before switching releases.", "warn", "Rollback");
    return render();
  }
  const root = process.cwd();
  const releases = listReleases(root);
  const liveIdx = releases.findIndex((r) => r.live);
  const live = releases[liveIdx];
  const previous = liveIdx >= 0 ? releases[liveIdx + 1] : releases[0];
  const newest = liveIdx > 0 ? releases[0] : null;
  if (!previous && !newest) {
    notice("There is no other release to switch to. Each build keeps the last 3.", "info", "Rollback");
    return render();
  }
  let prod = false;
  try { prod = coreEnv() === "production"; } catch { /* no core config */ }
  const effect = prod
    ? "The server restarts with it (in production on Linux, without a gap)."
    : "The server runs in development (it serves the source), so this only changes which release production will use.";
  const liveTxt = live ? `Live: the release built ${releaseWhen(live.at)}.` : "No release is live.";
  const target = previous || newest;
  state.mode = "confirm";
  state.confirm = {
    title: "Rollback",
    question: `${liveTxt} Switch to the one built ${releaseWhen(target.at)}${target === newest ? " (the newest)" : ""}? ${effect}`,
    yesLabel: target === newest ? " ⟳ Newest " : " ⟲ Previous ",
    yesColor: "yellow",
    // A rollback is live and there is an older one too: the other button goes back to the newest.
    noLabel: previous && newest ? " ⟳ Newest " : " Cancel ",
    noColor: previous && newest ? "green" : "gray",
    hint: previous && newest ? "Y / Enter previous · N newest · Esc cancel" : "Y / Enter switch · Esc cancel",
    onYes: () => switchRelease(target, prod),
    onNo: previous && newest ? () => switchRelease(newest, prod) : undefined,
  };
  return render();
}

async function switchRelease(release, prod) {
  const title = "Rollback";
  try {
    await working(`Switching to the release of ${releaseWhen(release.at)}`, async (step) => {
      step(`dist → build/releases/${release.tag}`);
      activateRelease(process.cwd(), release.tag);
      if (prod && state.coreStatus === "online") await restartCore(step);
    });
    notice(prod
      ? `The release built ${releaseWhen(release.at)} is live and the server answers on :${corePort()}.`
      : `The release built ${releaseWhen(release.at)} is the one production will use. The server keeps serving the source in development.`,
    "ok", title);
  } catch (err) {
    notice(errText(err), "error", title);
  }
  refreshServer();
  await loadRows();
  return render();
}

/** Stop the supervisor (and so every process), start it again with the core. */
async function restartSupervisor() {
  if (buildRunning()) {
    notice("A build is running: restarting the supervisor would stop it. Wait for it to finish.", "warn", "Restart");
    return render();
  }
  try {
    await working("Restarting the supervisor and the server", async (step) => {
      step("Stopping the server and the supervisor");
      await silenced(() => killDaemon({ restart: true }));
      step("Starting the supervisor and the server");
      const ok = await silenced(() => startCoreProcess());
      if (!ok) throw new Error("the server did not start — see its logs in the SERVER tab");
      step(`Waiting for :${corePort()} to answer`);
      await waitForCore();
    });
    notice(`The supervisor and the server were restarted; the server answers on :${corePort()}.`, "ok", "Restart");
  } catch (err) {
    notice(errText(err), "error", "Restart");
  }
  resetLogBus();
  afterSupervisorRestart();
  await loadRows();
  return render();
}

/**
 * Hand the supervisor over to systemd / launchd, or take it back
 * (loopar/bin/supervisor/service-setup). Both stop the server for a moment.
 */
async function requestSupervisorService() {
  const service = await serviceStatus();
  const title = "Supervisor";
  if (!service.manager) {
    notice("This machine has no systemd or launchd (a container?): whatever starts it must keep it running.", "info", title);
    return render();
  }
  const outside = service.installed && service.pid !== (serverState()?.stats?.daemon.pid ?? null);
  const install = !service.installed || outside || !service.enabled;
  const where = `${service.manager} (${service.name})`;
  state.mode = "confirm";
  state.confirm = {
    title,
    question: install
      ? `Install the supervisor in ${where}? It then starts with the machine, and starts again if it dies. Once per server. The sites are down for a few seconds.`
      : `Take the supervisor out of ${where}? The server keeps running, but nothing starts it after a reboot or if the supervisor dies. The sites are down for a few seconds.`,
    onYes: () => changeSupervisorService(install, title),
  };
  return render();
}

async function changeSupervisorService(install: boolean, title: string) {
  const { installService, uninstallService, NeedsTerminal } = await import("loopar/bin/supervisor/service-setup");
  try {
    await working(install ? "Installing the supervisor" : "Uninstalling the supervisor", async (step) => {
      await silenced(() => (install ? installService({ log: step }) : uninstallService({ log: step })));
      step(`Waiting for :${corePort()} to answer`);
      await waitForCore();
    });
    notice(install
      ? "Installed: the server starts with the machine, and starts again if it dies."
      : "Uninstalled: the server keeps running, on its own.", "ok", title);
  } catch (err) {
    if (err instanceof NeedsTerminal) notice(`sudo asks for a password on this server, and it can't be typed here. Run this in a terminal:\n\n${err.command}`, "info", title);
    else notice(errText(err), "error", title);
  }
  resetLogBus();
  afterSupervisorRestart();
  await loadRows();
  return render();
}

export async function run(action) {
  const sel = state.rows[state.selected];

  if (action === "quit") return quit();
  // One blocking operation at a time (its modal may be hidden: see working.js).
  if (state.working && !allowedWhileWorking(action)) {
    notice(`${state.working.title} is still running. Wait for it to finish.`, "info");
    return render();
  }
  if (action === "refresh") {
    state.busy = true; render();
    await loadRows();
    state.busy = false; state.message = "refreshed"; state.messageKind = "info";
    return render();
  }
  if (action === "new") {
    return openWizard("New tenant", [
      { key: "name", label: "name", value: "", validate: (v) => /^[a-z0-9][a-z0-9-]*$/.test(v) || "Invalid name (a-z, 0-9, dashes)" },
      { key: "domain", label: "domain", default: (d) => `${d.name}.localhost`, validate: (v) => v === "" || /^[a-z0-9][a-z0-9.-]*$/.test(v) || "Invalid domain" },
    ], (data) => {
      state.mode = "confirm";
      state.confirm = {
        title: `New tenant · ${data.name}`,
        question: `Create "${data.name}" — turn it on now?`,
        onYes: () => createTenant(data, true),
        onNo: () => createTenant(data, false),
      };
      render();
    });
  }
  if (action === "destroy" || action === "reset") {
    if (!sel) return;
    try {
      (await tenantOps()).assertDisposable(sel.name);
      (await tenantOps()).assertStopped(sel.name, action);
    }
    catch (err) { notice(errText(err), "warn", `${action === "reset" ? "Reset" : "Destroy"} · ${sel.name}`); return render(); }
    state.mode = "destroy"; state.danger = action; state.input = ""; state.message = "";
    return render();
  }

  // Clear data: empties the tenant's transactions (and master data, when
  // asked) in the running core; configuration, users and apps stay. Two
  // questions: what to clear, then the tenant's name.
  if (action === "clear") {
    if (!sel) return;
    try { (await tenantOps()).assertDisposable(sel.name); }
    catch (err) { notice(errText(err).replace("reset or destroyed", "cleared"), "warn", `Clear data · ${sel.name}`); return render(); }
    if (state.coreStatus !== "online") {
      notice("Clear data runs in the server. Start it (c) and try again.", "warn", `Clear data · ${sel.name}`);
      return render();
    }
    const askName = (masters) => {
      state.mode = "destroy"; state.danger = "clear"; state.clearMasters = masters;
      state.input = ""; state.message = "";
      render();
    };
    state.mode = "confirm";
    state.confirm = {
      title: `Clear data · ${sel.name}`,
      question: `Deletes the transactions of "${sel.name}" (quotes, invoices, payments, projects…) and keeps its configuration, users and apps. Delete its master data too (customers, suppliers, items, employees)?`,
      yesLabel: " Transactions only ",
      noLabel: " + Master data ",
      noColor: "yellow",
      hint: "Y / Enter transactions only · N master data too · Esc cancel",
      onYes: () => askName(false),
      onNo: () => askName(true),
    };
    return render();
  }

  if (action === "logs-all") return showServerLogs(true);
  if (action === "rollback") return requestRollback();

  // Grant/revoke the control plane (Tenant Manager access + reset/destroy
  // protection). The server-side shell is the only place that can grant the
  // first one; the Desk can't touch its own flag.
  if (action === "control-plane") {
    if (!sel) return;
    const on = !sel.controlPlane;
    try { (await tenantOps()).assertControlPlaneChange(sel.name, on); }
    catch (err) { notice(errText(err), "warn", `Control plane · ${sel.name}`); return render(); }
    state.mode = "confirm";
    state.confirm = {
      title: `Tenant · ${sel.name}`,
      question: on
        ? `Grant the control plane to "${sel.name}"? It will manage every tenant.`
        : `Revoke the control plane from "${sel.name}"?`,
      onYes: () => execute("controlPlane", sel.name, on),
    };
    return render();
  }

  // GLOBAL: bring the server (core process) up — the header's "press c" when
  // it is down. Not tied to a selected tenant; the core serves them all.
  // Already up, it would be a restart: that one asks first.
  if (action === "core") {
    let status = state.coreStatus;
    try { status = await coreProcessStatus(); } catch { /* keep last known */ }
    if (status === "online" || status === "launching") return run("restart");
    return restartServer("Starting the server");
  }

  // GLOBAL: Restart = restart the server. There is one core process for every
  // tenant, so a per-tenant restart no longer exists (tenant-ops reload only
  // re-asserted `active`).
  // Two depths: the core (the usual one: new code of the apps or the
  // framework, config/core.json), or the supervisor too — only needed when
  // the supervisor's own code changed (packages/loopar/bin/supervisor).
  if (action === "restart") {
    state.mode = "confirm";
    state.confirm = {
      title: "Restart",
      question: "Restart the core? It reloads Loopar and the apps; every tenant disconnects for a moment.\n\nCore + supervisor also restarts the process manager that keeps the core up — only needed after updating the supervisor itself. It stops every process (build-watch too) and the sites are down for a few seconds.",
      yesLabel: " ↻ Core ",
      noLabel: " ⟲ Core + supervisor ",
      noColor: "yellow",
      hint: "Y / Enter core · N core + supervisor · Esc cancel",
      onYes: () => restartServer(),
      onNo: () => restartSupervisor(),
    };
    return render();
  }

  if (action === "supervisor") return requestSupervisorService();

  // GLOBAL: which code the core runs — the live release (production) or the
  // source (development). Writes config/core.json and restarts
  // the core process — every tenant disconnects briefly.
  if (action === "mode") {
    if (buildRunning()) {
      notice("A build is running: wait for it before switching.", "warn", "Development / production");
      return render();
    }
    const cur = coreEnv();
    const next = cur === "production" ? "development" : "production";
    if (next === "production" && !distIsReady()) {
      notice("There is no build yet. Build one (b) before switching to production.", "warn", "Production");
      return render();
    }
    state.mode = "confirm";
    state.confirm = {
      title: "Development / production",
      question: `Switch from ${cur} to ${next}? The server ${next === "production" ? "serves the live release" : "serves the source"}, and restarts to do it: every tenant disconnects for a moment.`,
      onYes: async () => {
        try {
          await working(`Switching the server to ${next}`, async (step) => {
            step(`Writing config/core.json (${next})`);
            setCoreMode(next);
            await restartCore(step);
          });
          notice(`The server runs in ${next} and answers on :${corePort()}.`, "ok", "Server");
        } catch (err) {
          notice(errText(err), "error", "Server");
        }
        await loadRows();
        render();
      },
    };
    return render();
  }

  if (!sel) return;

  if (action === "logs") return showServerLogs(false);

  if (action === "open") {
    if (!sel.url) {
      notice(`${sel.name} has no URL.`, "error");
      return render();
    }
    // Clicking a dead tenant's URL would only show a connection error in the
    // browser — offer to bring it up first, then open. One click + Enter.
    if (sel.status === "stopped" || sel.status === "errored") {
      state.mode = "confirm";
      state.confirm = {
        title: `Tenant · ${sel.name}`,
        question: `"${sel.name}" is off — turn it on and open?`,
        onYes: async () => {
          state.busy = true; render();
          try {
            const msg = await actions.start(sel.name);
            if (/fail/i.test(msg)) notice(msg, "error");
            else { state.message = msg; state.messageKind = "ok"; await openTenant(sel); }
          } catch (err) {
            notice(errText(err), "error");
          }
          await loadRows();
          state.busy = false;
          render();
        },
      };
      return render();
    }
    await openTenant(sel);
    return render();
  }

  // stop/unregister take a serving tenant offline — ask first.
  // start is additive and runs directly.
  if (["stop", "unregister"].includes(action)) {
    state.mode = "confirm";
    state.confirm = {
      title: `Tenant · ${sel.name}`,
      question: `Turn off "${sel.name}"? Its site shows the suspended page until you start it again. Other tenants are not affected.`,
      onYes: () => execute(action, sel.name),
    };
    return render();
  }

  return execute(action, sel.name);
}

/**
 * Open the modal wizard. `opts`: { body, submitLabel, submitColor, border } —
 * explanatory text above the field, the last step's button and the colors
 * (defaults: the New-tenant look).
 */
export function openWizard(title, steps, onDone, opts = {}) {
  state.mode = "create";
  state.message = "";
  state.wizard = { title, steps, idx: 0, onDone, ...opts };
  state.input = steps[0].value || "";
  render();
}

const collectedWizard = (w) =>
  Object.fromEntries(w.steps.map((s) => [s.key, s.value]));

export function advanceWizard() {
  const w = state.wizard;
  if (!w) return;
  const st = w.steps[w.idx];
  const v = state.input.trim();
  const valid = st.validate ? st.validate(v, collectedWizard(w)) : true;
  if (valid !== true) {
    state.message = valid; state.messageKind = "error";
    return render();
  }
  st.value = v;
  state.message = "";
  if (w.idx < w.steps.length - 1) {
    w.idx++;
    const next = w.steps[w.idx];
    if (!next.value && next.default) next.value = next.default(collectedWizard(w));
    state.input = next.value || "";
    return render();
  }
  state.wizard = null;
  state.mode = "list";
  w.onDone(collectedWizard(w));
}

async function createTenant(data, startAfter) {
  try {
    const created = await working(`Creating ${data.name}`, async (step) => {
      step(`Creating sites/${data.name} and its database`);
      const done = await silenced(async () => (await tenantOps()).createTenant(
        { name: data.name, port: data.port, domain: data.domain || undefined },
        { activate: startAfter }
      ));
      if (startAfter) step(`Turning ${data.name} on`);
      return done;
    });
    const base = startAfter
      ? `${data.name} was created and turned on.`
      : `${data.name} was created. It is off: press Start to turn it on.`;
    // Remote tenants: show the tokened install link once (also in config.json).
    notice(created?.installUrl ? `${base} Install it at ${created.installUrl}` : base, "ok", `New tenant · ${data.name}`);
  } catch (err) {
    notice(errText(err), "error", `New tenant · ${data.name}`);
  }
  await loadRows();
  const i = state.rows.findIndex((r) => r.name === data.name);
  if (i >= 0) state.selected = i;
  render();
}

/** Clear data, after its name check: the core does it; a notice sums it up. */
async function clearTenant(target, masters) {
  const title = `Clear data · ${target}`;
  try {
    const r = await working(`Clearing ${target}`, async (step) => {
      step("Asking the server to clear it");
      return await silenced(() => clearInCore({ tenant: target, masters, onStep: step }));
    });
    const sum = (o: Record<string, any>) => Object.values(o || {}).reduce((n: number, v) => n + (Number(v) || 0), 0);
    const removed = Object.entries((r.entities || {}) as Record<string, number>).filter(([, n]) => n > 0)
      .sort((a, b) => b[1] - a[1]).map(([e, n]) => `${e} ${n}`);
    const lines = [
      `${sum(r.entities)} record(s) deleted${removed.length ? `: ${removed.slice(0, 8).join(", ")}${removed.length > 8 ? ", …" : ""}` : ""}.`,
      `${sum(r.children)} child row(s), ${sum(r.attached)} history/comment/request record(s).`,
    ];
    const unlinked = sum(r.unlinked);
    if (unlinked) lines.push(`${unlinked} link(s) of records that stay were emptied (${Object.keys(r.unlinked).join(", ")}).`);
    if (r.series?.length) lines.push(`Numbering restarts for ${r.series.join(", ")}.`);
    if (r.snapshot) lines.push(`The previous state is in Backups: ${r.snapshot}.`);
    for (const w of r.warnings || []) lines.push(`⚠ ${w}`);
    notice(lines.join(" "), r.warnings?.length ? "warn" : "ok", title);
  } catch (err) {
    notice(errText(err), "error", title);
  }
  await loadRows();
  await reloadBackups({ keepMessage: true });
  render();
}

export async function submitModal() {
  const name = state.input.trim();
  const target = state.rows[state.selected]?.name;
  if (state.danger === "clear") {
    const masters = !!state.clearMasters;
    state.mode = "list"; state.danger = null; state.clearMasters = false;
    if (name !== String(target || "").toLowerCase()) {
      notice(`The name did not match "${target}": nothing was cleared.`, "warn", "Clear data cancelled");
      return render();
    }
    return clearTenant(target, masters);
  }
  const action = state.danger === "reset" ? "reset" : "destroy";
  state.mode = "list"; state.danger = null;
  if (name !== String(target || "").toLowerCase()) {
    notice(`The name did not match "${target}": nothing was ${action === "reset" ? "reset" : "destroyed"}.`, "warn", `${action === "reset" ? "Reset" : "Destroy"} cancelled`);
    return render();
  }
  try {
    const done = await working(`${action === "reset" ? "Resetting" : "Destroying"} ${target}`, (step) => {
      step(action === "reset"
        ? `Dropping ${target}'s database`
        : `Dropping ${target}'s database and removing sites/${target}`);
      return actions[action](target);
    });
    notice(done, "ok", `${action === "reset" ? "Reset" : "Destroy"} · ${target}`);
    if (action === "destroy") forgetBackups(target);
  } catch (err) {
    notice(errText(err), "error", `${action === "reset" ? "Reset" : "Destroy"} · ${target}`);
  }
  await loadRows();
  render();
}
