/**
 * Server tab drawing — see health.ts for the data.
 *
 *   head:  core status · mode · alerts        [↻ Restart] [Install supervisor]
 *   ─────────────────────────────────────────────────────────────────
 *   PROCESSES (table)            │ SUPERVISOR (what keeps it alive)
 *                                │ SYSTEM
 *   CORE · last 5 min (graphs)   │ HTTPS (certificates)
 *   CORE (heap, loop lag, http)  │
 *   BACKUPS                      │
 *   ─────────────────────────────────────────────────────────────────
 *   Logs · core   info                   [⤓ Follow] [⤢ Expand] [scope]
 *   the server's logs (full width, fills the rest)
 *
 * Like pm2 monit: the numbers on top, the logs below. `z` lets the pane
 * fill the tab. One column of numbers on narrow terminals.
 */
import { A, displayWidth, stripAnsi } from "./term.ts";
import { state, NO_SUPERVISOR } from "./state.ts";
import { serverState, bootSummary, HISTORY } from "./health.ts";
import { pill, headRows, infoRows, padCells, hr, barRows, paintLog, buttonRows, logPaneLines, U, UO } from "./render.ts";
import { CORE_PROCESS_NAME, BUILD_PROCESS_NAME } from "loopar/bin/process-manager";
import { corePort, coreEnv } from "loopar/core/config/core-config";

// ─── formatting ──────────────────────────────────────────────────────────────

export function fmtBytes(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 1024 ** 4) return `${(n / 1024 ** 4).toFixed(1)} TB`;
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${Math.round(n / 1024 ** 2)} MB`;
  return `${Math.max(0, Math.round(n / 1024))} KB`;
}

export function fmtDur(secs: number | null | undefined) {
  if (secs == null || !Number.isFinite(secs)) return "—";
  const s = Math.max(0, Math.floor(secs));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${String(s % 60).padStart(2, "0")}s`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

export const fmtCpu = (v: number | null | undefined) => (v == null ? "…" : `${v >= 100 ? Math.round(v) : v.toFixed(1)}%`);
export const clock = (ms: number) => new Date(ms).toTimeString().slice(0, 5);
export const since = (ms: number | null | undefined) => (ms ? (Date.now() - ms) / 1000 : null);

/** green under 70%, yellow under 90%, red above. */
const levelColor = (pct: number) => (pct >= 90 ? A.red : pct >= 70 ? A.yellow : A.green);

function bar(pct: number, w: number, color: string | null = null) {
  const p = Math.max(0, Math.min(100, pct || 0));
  const full = Math.round((p / 100) * w);
  return `${color ?? levelColor(p)}${"█".repeat(full)}${A.gray}${"░".repeat(Math.max(0, w - full))}${A.reset}`;
}

const SPARK = "▁▂▃▄▅▆▇█";
/**
 * The last `w` values as a sparkline, scaled 0..max (max at least `floor`).
 * `relative`: scaled min..max instead (memory: its changes, not its size);
 * a flat series sits in the middle.
 */
function spark(values: number[], w: number, floor = 1, color = A.cyan, relative = false) {
  // A fixed time axis: the w cells always cover the whole window (HISTORY
  // samples, 5 minutes), newest at the right; each cell is the peak of its
  // slice (the average for memory), so a short spike is never averaged away.
  // Cells with no sample yet are dots.
  const per = HISTORY / w;
  const offset = HISTORY - values.length; // the series is right-aligned in the window
  const cells: (number | null)[] = [];
  for (let i = 0; i < w; i++) {
    const from = Math.max(0, Math.floor(i * per) - offset);
    const to = Math.min(values.length, Math.floor((i + 1) * per) - offset);
    if (to <= 0 || to <= from) { cells.push(Math.floor((i + 1) * per) - offset > 0 && values.length ? values[Math.max(0, Math.min(values.length - 1, from))] : null); continue; }
    const slice = values.slice(from, to);
    cells.push(relative ? slice.reduce((a, b) => a + b, 0) / slice.length : Math.max(...slice));
  }
  const known = cells.filter((v): v is number => v !== null);
  if (!known.length) return `${A.gray}${"·".repeat(w)}${A.reset}`;
  const max = Math.max(floor, ...known);
  const lo = relative ? Math.min(...known) : 0;
  const flat = relative && max - lo < max * 0.01;
  const level = (v: number) => (flat ? 3 : Math.min(SPARK.length - 1, Math.round(((v - lo) / (max - lo || 1)) * (SPARK.length - 1))));
  return cells.map((v) => (v === null ? `${A.gray}·${A.reset}` : `${color}${SPARK[level(v)]}${A.reset}`)).join("");
}

export const cut = (t: string, n: number) => (n <= 0 ? "" : t.length > n ? t.slice(0, Math.max(0, n - 1)) + "…" : t);
export const title = (t: string, extra = "") => `${A.bold}${A.gray}${t}${A.reset}${extra ? ` ${A.dim}${extra}${A.reset}` : ""}`;
export const key = (k: string) => `${A.dim}${k.padEnd(9)}${A.reset}`;
const rcol = (t: string, w: number) => " ".repeat(Math.max(0, w - displayWidth(stripAnsi(t)))) + t;

// ─── sections ────────────────────────────────────────────────────────────────

function statusCell(p) {
  if (p.status === "online") return `${A.green}▶ online${A.reset}`;
  if (p.status === "launching") return `${A.yellow}◐ starting${A.reset}`;
  if (p.status === "stopping") return `${A.yellow}◐ stopping${A.reset}`;
  const oneShot = p.config?.autorestart === false;
  if (oneShot && p.exitCode === 0) return `${A.green}✓ done${A.reset}`;
  if (oneShot && p.exitSignal) return `${A.gray}■ stopped${A.reset}`;
  if (p.status === "errored" || (oneShot && p.exitCode)) return `${A.red}✖ ${oneShot ? "failed" : "errored"}${A.reset}`;
  return `${A.red}■ stopped${A.reset}`;
}

function processLines(w: number) {
  const s = serverState();
  const out = [title("PROCESSES")];
  if (NO_SUPERVISOR) { out.push(`${A.dim}the supervisor is off for this TUI${A.reset}`); return out; }
  if (!s?.stats) {
    out.push(s?.statsNote ? `${A.yellow}${s.statsNote}${A.reset}`
      : `${A.dim}${s?.supervisor === false ? "the supervisor is not running — the server is down (press c)" : "reading…"}${A.reset}`);
    return out;
  }
  const longest = Math.max(10, ...s.stats.processes.map((p) => p.name.length));
  const nameW = Math.max(8, Math.min(longest, 22, w - 52));
  const head = `${"NAME".padEnd(nameW)} ${"STATUS".padEnd(10)} ${rcol("PID", 7)} ${rcol("UPTIME", 10)} ${rcol("↺", 3)} ${rcol("CPU", 7)} ${rcol("MEMORY", 8)}`;
  out.push(`${A.bold}${A.gray}${head}${A.reset}`);
  const order = (n: string) => (n === CORE_PROCESS_NAME ? 0 : n === BUILD_PROCESS_NAME ? 2 : 1);
  const procs = [...s.stats.processes].sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name));
  for (const p of procs) {
    const on = p.status === "online" || p.status === "launching";
    const up = on ? fmtDur(since(p.startedAt)) : p.exitedAt ? `${fmtDur(since(p.exitedAt))} ago` : "—";
    const row = [
      `${A.bold}${cut(p.name, nameW).padEnd(nameW)}${A.reset}`,
      padCells(statusCell(p), 10),
      rcol(p.pid ? String(p.pid) : "—", 7),
      rcol(on ? up : `${A.dim}${up}${A.reset}`, 10),
      rcol(p.restarts ? `${A.yellow}${p.restarts}${A.reset}` : `${A.dim}0${A.reset}`, 3),
      rcol(on ? fmtCpu(p.cpu) : "—", 7),
      rcol(on ? fmtBytes(p.rss) : "—", 8),
    ];
    out.push(row.join(" "));
    // What runs below it: sibling cores, esbuild, a build's vite…
    const kids = (p.tree || []).filter((n) => n.depth > 0);
    for (const n of kids.slice(0, 6)) {
      const label = `${"  ".repeat(Math.min(3, n.depth - 1))}└ ${n.label}`;
      out.push(`${A.dim}${cut(label, nameW).padEnd(nameW)} ${"".padEnd(10)} ${rcol(String(n.pid), 7)} ${"".padEnd(10)} ${"".padEnd(3)} ${rcol(fmtCpu(n.cpu), 7)} ${rcol(fmtBytes(n.rss), 8)}${A.reset}`);
    }
    if (kids.length > 6) out.push(`${A.dim}  … ${kids.length - 6} more${A.reset}`);
  }
  const d = s.stats.daemon;
  out.push(`${A.dim}${"supervisor".padEnd(nameW)} ${"▶ daemon".padEnd(10)} ${rcol(String(d.pid), 7)} ${rcol(fmtDur(since(d.startedAt)), 10)} ${"".padEnd(3)} ${rcol(fmtCpu(d.cpu), 7)} ${rcol(fmtBytes(d.rss), 8)}${A.reset}`);
  return out;
}

function graphLines(w: number) {
  const s = serverState();
  const h = s?.hist;
  const out = [title("CORE", `last 5 min · newest at the right · ${Math.round((h?.mem.length || 0) * 2 / 60) || "<1"} min collected`)];
  if (!h || !h.mem.length) { out.push(`${A.dim}collecting…${A.reset}`); return out; }
  const sw = Math.max(10, w - 30);
  const cpuNow = h.cpu.at(-1), cpuPeak = h.cpu.length ? Math.max(...h.cpu) : 0;
  const memNow = h.mem.at(-1), memPeak = Math.max(...h.mem);
  out.push(`${key("cpu")}${spark(h.cpu, sw, 100, cpuNow != null && cpuNow >= 80 ? A.yellow : A.cyan)} ${fmtCpu(cpuNow).padStart(6)} ${A.dim}peak ${fmtCpu(cpuPeak)}${A.reset}`);
  out.push(`${key("memory")}${spark(h.mem, sw, 1, A.magenta, true)} ${fmtBytes(memNow).padStart(6)} ${A.dim}peak ${fmtBytes(memPeak)}${A.reset}`);
  if (h.lag.length) {
    const lagNow = h.lag.at(-1)!;
    out.push(`${key("loop lag")}${spark(h.lag, sw, 50, lagNow >= 100 ? A.red : lagNow >= 30 ? A.yellow : A.green)} ${`${lagNow} ms`.padStart(6)} ${A.dim}peak ${Math.max(...h.lag)} ms${A.reset}`);
  }
  return out;
}

function coreLines(w: number) {
  const s = serverState();
  const x = s?.health;
  const out = [];
  if (!x) { out.push(`${A.dim}${s?.healthNote || "reading…"}${A.reset}`); return out; }
  // Cores: how many processes serve the port (config/core.json `instances`), of the machine's CPUs.
  const cpus = s?.system?.cpus;
  out.push(`${key("process")}pid ${x.pid} · Bun ${x.bun} · ${x.env} · ${x.cores} core${x.cores > 1 ? "s" : ""}${cpus ? ` ${A.dim}of ${cpus} CPU${cpus > 1 ? "s" : ""}${A.reset}` : ""} · up ${fmtDur(x.uptime)}`);
  // No bar: the heap grows on demand and Bun's heapTotal is not a ceiling
  // (used can pass it). The trend of the core's memory above is what tells a leak.
  out.push(`${key("memory")}${fmtBytes(x.memory.rss)} rss ${A.dim}·${A.reset} ${fmtBytes(x.memory.heapUsed)} ${A.dim}heap ·${A.reset} ${fmtBytes(x.memory.external)} ${A.dim}external${A.reset}`);
  const lagC = x.lag.max >= 100 ? A.red : x.lag.max >= 30 ? A.yellow : A.green;
  out.push(`${key("loop lag")}${lagC}${x.lag.now} ms${A.reset} now · ${x.lag.avg} ms avg · ${lagC}${x.lag.max} ms${A.reset} max ${A.dim}(1 min)${A.reset}`);
  if (x.http) out.push(`${key("http")}${x.http.requests} request${x.http.requests === 1 ? "" : "s"} in flight · ${x.http.websockets} websocket${x.http.websockets === 1 ? "" : "s"}`);
  out.push(`${key("tenants")}${x.tenants.loaded} loaded ${A.dim}of ${x.tenants.registered} registered${A.reset}`);
  return out;
}

/** What keeps everything alive: the supervisor, and who starts it again. */
function supervisorLines(w: number) {
  if (NO_SUPERVISOR) return [];
  const s = serverState();
  const d = s?.stats?.daemon;
  const boot = bootSummary(s);
  const out = [title("SUPERVISOR")];
  out.push(`${key("state")}${d ? `${A.green}● running${A.reset} ${A.dim}· pid ${d.pid} · up ${fmtDur(since(d.startedAt))}${A.reset}`
    : s?.supervisor === false ? `${A.red}✖ not running${A.reset}` : `${A.dim}reading…${A.reset}`}`);
  const [icon, color] = boot?.level === "ok" ? ["●", A.green] : boot?.level === "warn" ? ["⚠", A.yellow] : ["○", A.dim];
  out.push(`${key("boot")}${boot ? `${color}${cut(`${icon} ${boot.text}`, w - 9)}${A.reset}` : `${A.dim}reading…${A.reset}`}`);
  return out;
}

function systemLines(w: number) {
  const s = serverState();
  const y = s?.system;
  const out = [title("SYSTEM")];
  if (!y) { out.push(`${A.dim}reading…${A.reset}`); return out; }
  const bw = Math.max(6, Math.min(20, w - 40));
  out.push(`${key("host")}${cut(`${y.host} · ${y.os} · ${y.arch} · up ${fmtDur(y.uptime)}`, w - 9)}`);
  const load = y.load.some((v) => v > 0) ? ` ${A.dim}load${A.reset} ${y.load.map((v) => v.toFixed(2)).join(" ")}` : "";
  out.push(`${key("cpu")}${y.cpu == null ? `${A.dim}${"·".repeat(bw)}${A.reset}` : bar(y.cpu, bw)} ${y.cpu == null ? "…" : `${Math.round(y.cpu)}%`} ${A.dim}${y.cpus}×${A.reset}${load}`);
  if (y.model && y.model !== "unknown" && w > 50) out.push(`${key("")}${A.dim}${cut(y.model, w - 9)}${A.reset}`);
  const memPct = y.mem.total ? (y.mem.used / y.mem.total) * 100 : 0;
  out.push(`${key("memory")}${bar(memPct, bw)} ${fmtBytes(y.mem.used)} / ${fmtBytes(y.mem.total)} ${levelColor(memPct)}${Math.round(memPct)}%${A.reset}`);
  if (y.swap) {
    const swPct = y.swap.total ? (y.swap.used / y.swap.total) * 100 : 0;
    out.push(`${key("swap")}${bar(swPct, bw)} ${fmtBytes(y.swap.used)} / ${fmtBytes(y.swap.total)} ${levelColor(swPct)}${Math.round(swPct)}%${A.reset}`);
  }
  if (y.disk) {
    const used = y.disk.total - y.disk.free;
    const dPct = y.disk.total ? (used / y.disk.total) * 100 : 0;
    out.push(`${key("disk")}${bar(dPct, bw)} ${fmtBytes(used)} / ${fmtBytes(y.disk.total)} ${levelColor(dPct)}${Math.round(dPct)}%${A.reset} ${A.dim}· ${fmtBytes(y.disk.free)} free${A.reset}`);
  }
  return out;
}

function httpsLines(w: number) {
  const s = serverState();
  const c = s?.certs;
  const out = [];
  if (!c) return out;
  if (!c.enabled) return [title("HTTPS"), `${A.dim}edge off — the core answers on its port only${A.reset}`];
  if (!c.https) return [title("HTTPS"), `${A.dim}edge on, HTTPS off (config/core.json edge.https)${A.reset}`];
  out.push(title("HTTPS", `${c.list.length} domain${c.list.length === 1 ? "" : "s"} · ${c.ca}`));
  if (!c.list.length) { out.push(`${A.dim}no public domains in the tenant catalog${A.reset}`); return out; }
  // Problems first, then the soonest to expire; at most 4 rows.
  const rank = (d) => (d.daysLeft === null ? -1 : d.lastError ? 0 : d.daysLeft);
  const sorted = [...c.list].sort((a, b) => rank(a) - rank(b));
  const dw = Math.min(28, Math.max(...sorted.map((d) => d.domain.length)));
  for (const d of sorted.slice(0, 4)) {
    const state = d.daysLeft === null ? `${A.red}✖ no certificate${A.reset}`
      : `${d.daysLeft < 7 ? A.red : d.daysLeft < 14 ? A.yellow : A.green}${d.daysLeft} days${A.reset}`;
    const err = d.lastError ? ` ${A.dim}· ${cut(`last try: ${d.lastError}`, Math.max(10, w - dw - 22))}${A.reset}` : "";
    out.push(`${cut(d.domain, dw).padEnd(dw)}  ${state}${err}`);
  }
  if (sorted.length > 4) out.push(`${A.dim}+${sorted.length - 4} more, all valid${A.reset}`);
  return out;
}

function backupLines(w: number) {
  const s = serverState();
  const list = s?.backups;
  const out = [title("BACKUPS")];
  if (!list) { out.push(`${A.dim}reading…${A.reset}`); return out; }
  const scheduled = list.filter((b) => b.scheduled).length;
  const overdue = list.filter((b) => b.overdue);
  const never = list.filter((b) => !b.last);
  const newest = Math.max(0, ...list.map((b) => b.last?.date || 0));
  out.push(`${key("tenants")}${list.length} ${A.dim}· scheduled on ${scheduled}${newest ? ` · newest ${fmtDur(since(newest))} ago` : ""}${A.reset}`);
  if (overdue.length) {
    out.push(`${key("overdue")}${A.red}${cut(overdue.map((b) => `${b.tenant} (last ${b.lastScheduled ? `${fmtDur(since(b.lastScheduled))} ago` : "never"})`).join(" · "), w - 9)}${A.reset}`);
  }
  if (never.length) out.push(`${key("none yet")}${A.yellow}${cut(never.map((b) => b.tenant).join(" · "), w - 9)}${A.reset}`);
  if (!overdue.length && !never.length) out.push(`${key("state")}${A.green}✓ every tenant has a backup${scheduled ? ", schedules on time" : ""}${A.reset}`);
  return out;
}

// ─── the tab ─────────────────────────────────────────────────────────────────

export function renderServer(lines: string[], width: number, height: number) {
  const s = serverState();
  const tall = barRows(height) > 1;

  // Head: who keeps the server up, and the server's actions.
  const core = s?.stats?.processes.find((p) => p.name === CORE_PROCESS_NAME);
  const coreChip = !s?.stats ? (s?.supervisor === false ? pill(" ✖ supervisor down ", "red") : s?.statsNote ? pill(" ⚠ old supervisor · restart it ", "yellow") : `${A.gray}…${A.reset}`)
    : core?.status === "online" ? pill(" ● core online ", "green")
    : core?.status === "launching" ? pill(" ◐ core starting ", "yellow")
    : pill(" ✖ core down · press c ", "red");
  let port = "";
  try { port = `:${corePort()}`; } catch { /* no core config */ }
  const info = ` ${coreChip} ${A.bold}${port}${A.reset}`;
  // The mode, under the core's state (the CODE section switches it).
  let prod = false;
  try { prod = coreEnv() === "production"; } catch { /* no core config */ }
  const modeLine = prod
    ? ` ${A.green}● production${A.reset} ${A.dim}· serving the live release${A.reset}`
    : ` ${A.magenta}● development${A.reset} ${A.dim}· serving the source (Vite)${A.reset}`;
  const boot = bootSummary(s);
  const service = s?.service;
  // What needs attention (health.ts computeAlerts), on the head's third row.
  const alerts = s?.alerts || [];
  const alertLine = alerts.length
    ? ` ${alerts.some((x) => x.level === "error") ? A.red : A.yellow}⚠ ${cut(alerts.map((x) => x.text).join(" · "), Math.max(20, width - 70))}${A.reset}`
    : s?.stats ? ` ${A.dim}✓ no alerts${A.reset}` : "";
  lines.push(...headRows({
    left: tall ? [info, modeLine, alertLine] : [`${info} ${A.dim}·${A.reset}${modeLine}`],
    leftW: Math.max(displayWidth(stripAnsi(info)), displayWidth(stripAnsi(modeLine)), displayWidth(stripAnsi(alertLine))), x0: 1, y0: lines.length + 1, width: width - 1, tall,
    buttons: [
      { label: ` ↻ ${U}R${UO}estart `, color: "primary", action: "restart" },
      // Asks for attention only when production runs without it.
      ...(service?.manager && !service.foreign ? [{
        label: service.installed && boot?.level !== "warn" ? ` Uninstall supervisor ${U}i${UO} ` : ` ${U}I${UO}nstall supervisor `,
        color: boot?.level === "warn" ? "yellow" : "dark",
        action: "supervisor",
      }] : []),
    ],
  }));
  lines.push(hr(width));

  const bodyH = Math.max(6, height - lines.length - 2); // body + hr + status line

  // ── Numbers (hidden while the pane is expanded) ──
  if (!state.serverMax) {
    // Leave the pane at least a third of the body (and 6 rows).
    const room = Math.max(3, bodyH - Math.max(6, Math.floor(bodyH / 3)) - 2);
    const all: string[] = [];
    if (width >= 120) {
      const longest = Math.max(10, ...(s?.stats?.processes || []).map((p) => p.name.length));
      const lw = Math.min(Math.floor(width * 0.55), Math.max(Math.floor((width - 3) / 2) - 1, Math.min(longest, 22) + 53));
      const rw = width - lw - 5;
      const left = [...processLines(lw), "", ...graphLines(lw), ...coreLines(lw)];
      left.push("", ...backupLines(lw));
      const https = httpsLines(rw);
      const right = [...supervisorLines(rw), "", ...systemLines(rw), ...(https.length ? ["", ...https] : [])];
      const n = Math.max(left.length, right.length);
      for (let i = 0; i < n; i++) {
        all.push(` ${padCells(cut2(left[i] || "", lw), lw)} ${A.gray}│${A.reset} ${cut2(right[i] || "", rw)}`);
      }
    } else {
      const w = width - 2;
      const https = httpsLines(w);
      const one = [...processLines(w), "", ...graphLines(w), ...coreLines(w), "", ...supervisorLines(w), "", ...systemLines(w), ...(https.length ? ["", ...https] : []), "", ...backupLines(w)];
      for (const l of one) all.push(` ${cut2(l, w)}`);
    }
    // They don't all fit: they scroll (←, then ↑↓), and the rule below says where they are.
    state.numbersMax = Math.max(0, all.length - room);
    state.numbersScroll = Math.min(state.numbersScroll, state.numbersMax);
    if (!state.numbersMax) state.serverFocus = "logs";
    state.numbersH = Math.min(room, all.length);
    lines.push(...all.slice(state.numbersScroll, state.numbersScroll + room));
    state.numbersEndY = lines.length;
    if (state.numbersMax) {
      const focus = state.serverFocus === "numbers";
      const where = ` ${state.numbersScroll + 1}–${state.numbersScroll + state.numbersH} of ${all.length} · ${focus ? "↑↓ scroll · → logs" : "← then ↑↓ for the rest"} `;
      lines.push(`${focus ? A.primary : A.gray}──${where}${"─".repeat(Math.max(0, width - 2 - displayWidth(where)))}${A.reset}`);
    } else lines.push(hr(width));
  }

  // ── Pane: the server's logs (the CODE section has the tasks' output) ──
  const L = state.logs && !state.logs.embedded ? state.logs : null;
  const y0 = lines.length + 1;
  const tabs = buttonRows([
    { label: ` Logs · ${L?.name ? "core" : "all processes"} `, color: "primary", action: "pane-logs" },
  ], { x0: 2, y0, tall: false, maxW: Math.floor(width / 2) });
  const following = !!L?.follow;
  const where = !L ? `${A.dim}loading…${A.reset}` : following ? `${A.green}● ${L.live ? "live" : "polling"}${A.reset}` : `${A.yellow}❚❚ paused${A.dim} · End follows${A.reset}`;
  const left = `${tabs.rows[0]}  ${where}`;
  const buttons = [
    { label: ` ⤓ ${U}F${UO}ollow `, color: "green", action: "pane-follow", disabled: following },
    { label: state.serverMax ? ` ⤡ Collapse ${U}z${UO} ` : ` ⤢ Expand ${U}z${UO} `, color: "white", action: "pane-max" },
    { label: L?.name ? ` ${U}a${UO}ll processes ` : ` core only ${U}a${UO} `, color: "blue", action: "pane-scope" },
  ];
  lines.push(...headRows({ left: [" " + left], leftW: 1 + displayWidth(stripAnsi(left)), x0: 1, y0, width: width - 1, tall: false, buttons }));

  const viewH = Math.max(1, height - lines.length - 2);
  const body = L ? logPaneLines(L, width - 2, viewH) : [`${A.dim}loading…${A.reset}`];
  for (let i = 0; i < viewH; i++) lines.push(body[i] ? ` ${cut2(body[i], width - 2)}` : "");

  lines.push(hr(width));
  const icon = state.messageKind === "error" ? `${A.red}✗` : state.messageKind === "ok" ? `${A.green}✓` : `${A.gray}·`;
  const msgColor = state.messageKind === "error" ? A.red : state.messageKind === "ok" ? A.green : A.dim;
  lines.push(state.message
    ? ` ${icon} ${msgColor}${state.message}${A.reset}`
    : ` ${A.dim}↑↓ scroll · End follow · z expand · a scope · r restart · i supervisor · Tab sections (build, dev/prod: CODE)${A.reset}`);
}

/** Cut an ANSI line to `w` cells (keeps colors when it fits, drops them when cut). */
export function cut2(line: string, w: number) {
  const plain = stripAnsi(line);
  if (displayWidth(plain) <= w) return line;
  return cut(plain, w);
}
