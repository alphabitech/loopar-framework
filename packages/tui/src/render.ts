import { workingSlow, spinFrame, workingSecs, allowedWhileWorking } from "./working.ts";
import { treeRows } from "./tests.ts";
import { A, LOG, pad, link, onlyColors, stripAnsi, displayWidth, clipLine, PRIMARY_BG } from "./term.ts";
import { state, NO_SUPERVISOR } from "./state.ts";
import { graphCells, HERE, ROOT } from "./backup-tree.ts";
import { showBackupsOf } from "./backups.ts";
import { openLogs } from "./logs.ts";
import { renderServer } from "./render-server.ts";
import { renderCode } from "./render-code.ts";
import { serverState, tenantCerts, tenantCertLevel } from "./health.ts";
import { buildRunning, runningTask, taskProc, typeErrors, TASKS } from "./code.ts";
import { helpOf } from "./help.ts";
import { CORE_PROCESS_NAME } from "loopar/bin/process-manager";

const ESC = "\x1b";
const MAGENTA = `${ESC}[35m`;
const BLUE = `${ESC}[34m`;
const WHITE = `${ESC}[37m`;
export const U = `${ESC}[4m`; // underline on (hotkey letter)
export const UO = `${ESC}[24m`; // underline off

// Colored chip with GUARANTEED contrast: background color code + a
// foreground chosen per background (black on light, bright white on dark).
const PILL_BG = {
  green:   { bg: "42",  fg: "30" },
  yellow:  { bg: "43",  fg: "30" },
  cyan:    { bg: "46",  fg: "30" },
  primary: { bg: PRIMARY_BG, fg: "97" }, // Loopar's primary (term.ts)
  white:   { bg: "47",  fg: "30" },
  red:     { bg: "41",  fg: "97" },
  blue:    { bg: "44",  fg: "97" },
  magenta: { bg: "45",  fg: "97" },
  gray:    { bg: "100", fg: "97" },
  dark:    { bg: "48;5;236", fg: "37" }, // inactive tab
};
export const pill = (label, color = "white") => {
  const c = PILL_BG[color] || PILL_BG.white;
  return `${ESC}[${c.bg};${c.fg}m${label}${A.reset}`;
};

// ─── Buttons ─────────────────────────────────────────────────────────────────
// Buttons and tabs are 3 rows tall (1 when the terminal is short) so they are
// easy mouse targets. Widths come from the RENDERED label (never hand-counted),
// the gap between them is split between neighbours (no dead zones, no
// off-by-one into the next action), and the mouse handler fires on RELEASE
// over the same button — a slipped click cancels instead of hitting another.
// Layout rule, at every level: tabs/info on the left, actions on the right.
export const barRows = (height) => (height >= 22 ? 3 : 1);

// Stable per-process color for the all-logs prefix (red is reserved for
// stderr bodies, so it's not in the palette).
const NAME_COLORS = [A.cyan, A.green, A.yellow, MAGENTA, BLUE, WHITE];
function nameColor(n) {
  let h = 0;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  return NAME_COLORS[h % NAME_COLORS.length];
}

// Media-style state glyphs: compact, readable by shape even without color.
const STATUS_META = {
  online:    { dot: "▶", color: A.green },
  stopped:   { dot: "■", color: A.red },
  errored:   { dot: "✖", color: A.red },
  launching: { dot: "◐", color: A.yellow },
  "n/a":     { dot: "◌", color: A.gray },
  "…":       { dot: "◌", color: A.gray },
};
const statusMeta = (s) => STATUS_META[s] || { dot: "◐", color: A.yellow };

export function hr(width) {
  return A.gray + "─".repeat(Math.max(0, width)) + A.reset; // edge to edge
}

// ─── Navigation rail ─────────────────────────────────────────────────────────
//
//   ● SERVER     │ the active section's content: its head (info | actions),
//     TENANTS 13 │ then its body. No title bar and no global button row:
//     TESTS ✓    │ each section carries its own actions (Restart and the
//                │ mode in Server, New in Tenants).
//     Quit       │
//
// The sections are blocks like every other button (3 rows, 1 on short
// terminals); Tab / Shift+Tab move through them.

/** Width of the rail, separator included. */
// Labels on the middle row, badges in the top-right corner: TENANTS is the widest.
export const RAIL_W = 14;

/** "⚠3" in the SERVER item: alerts (red when one is an error). */
/** A rail item's badge: its text and its tone (the badge's color). */
type Badge = { text: string; tone: "ok" | "fail" | "warn" | "info" } | null;

/** Build running and alerts, in one chip (⚒⚠2). */
function serverBadge(): Badge {
  const a = serverState()?.alerts || [];
  const text = a.length ? `⚠${a.length}` : "";
  if (!text) return null;
  const tone = a.some((x) => x.level === "error") ? "fail" : a.length ? "warn" : "info";
  return { text, tone };
}

/** The core's state as a chip: UP, BOOT (launching), DOWN, OFF (no supervisor). */
function coreBadge(): Badge {
  const cs = state.coreStatus;
  if (cs === "online") return { text: "UP", tone: "ok" };
  if (cs === "launching") return { text: "BOOT", tone: "warn" };
  if (cs == null) return { text: "OFF", tone: "info" };
  return { text: "DOWN", tone: "fail" };
}

function testsBadge(): Badge {
  const run = state.tests?.handle?.run;
  if (!run) return null;
  const c = run.counts;
  if (run.status === "running") return { text: `◐ ${c.fail ? `${c.fail}✗` : `${c.pass}✓`}`, tone: c.fail ? "fail" : "warn" };
  return c.fail ? { text: `${c.fail}✗`, tone: "fail" } : { text: `${c.pass}✓`, tone: "ok" };
}

/** TENANTS: how many there are. */
function tenantsBadge(): Badge {
  return state.rows.length ? { text: String(state.rows.length), tone: "info" } : null;
}

/** CODE: the task running (◐ ⚒), else a failed check (N✗ — type errors). */
function codeBadge(): Badge {
  const k = runningTask();
  if (k) return { text: `◐${TASKS[k].glyph}`, tone: "warn" };
  if (buildRunning()) return { text: "◐⚒", tone: "warn" }; // a build started elsewhere
  const check = taskProc("check");
  if (check?.exitedAt && check.exitCode !== 0 && typeErrors()) return { text: `${typeErrors()}✗`, tone: "fail" };
  return null;
}

function railItems() {
  return [
    { label: "SERVER", badges: [serverBadge(), coreBadge()], view: "server", action: "tab-server" },
    { label: "TENANTS", badges: [tenantsBadge()], view: "tenants", action: "tab-tenants" },
    { label: "CODE", badges: [codeBadge()], view: "code", action: "tab-code" },
    { label: "TESTS", badges: [testsBadge()], view: "tests", action: "tab-tests" },
  ];
}

// Badge colors: background;foreground.
const BADGE_TONE = { ok: "42;30", fail: "41;97", warn: "43;30", info: "100;97" };

/** The rail's rows (exactly `height` of them, RAIL_W - 1 cells wide each); registers its clicks. */
function railRows(height) {
  const w = RAIL_W - 3; // block width (1 margin each side + separator)
  const tall = barRows(height) > 1;
  const rows = Array.from({ length: height }, () => "");
  const block = (y, text, { bg, fg, action, badges = [] as Badge[], center = false }) => {
    const n = tall ? 3 : 1;
    // Tall: the badges sit in the top-right corner, like notifications;
    // one row: they follow the label. A corner too wide keeps only the last
    // badge (the most important: the server's state).
    const chip = (b: Badge) => `\x1b[${BADGE_TONE[b.tone]}m ${b.text} \x1b[${bg};${fg}m`;
    const list = badges.filter(Boolean);
    let corner = list.map(chip).join("");
    if (displayWidth(stripAnsi(corner)) > w && list.length > 1) corner = chip(list[list.length - 1]);
    const cornerW = displayWidth(stripAnsi(corner));
    const inline = tall ? ` ${text}` : ` ${text}${list.length ? ` ${list.map(chip).join("")}` : ""}`;
    const textW = displayWidth(stripAnsi(inline));
    const label = center && textW < w ? padCells(" ".repeat(Math.floor((w - textW) / 2)) + inline, w) : padCells(inline, w);
    const blank = " ".repeat(w);
    const top = tall && corner && cornerW <= w ? `${" ".repeat(w - cornerW)}${corner}` : blank;
    for (let i = 0; i < n; i++) {
      if (y + i >= height) break;
      rows[y + i] = ` \x1b[${bg};${fg}m${!tall || i === 1 ? label : i === 0 ? top : blank}${A.reset}`;
    }
    state.buttonRegions.push({ x1: 1, x2: w + 1, y1: y + 1, y2: y + n, y: y + 1, action });
    return n;
  };
  let y = 0;
  for (const it of railItems()) {
    const active = state.view === it.view;
    const pressed = state.pressed === it.action;
    const bg = active ? PRIMARY_BG : "48;5;236";
    const fg = active ? "97" : "37";
    const text = `${active ? A.bold : ""}${it.label}\x1b[22m`;
    y += block(y, text, { bg: pressed ? "7" : bg, fg, action: it.action, badges: it.badges }) + 1;
  }

  // A hidden working modal: the work still runs.
  const wk = state.working;
  if (wk?.hidden && y + 2 < height - 4) {
    rows[y] = ` ${A.yellow}${spinFrame(wk)} ${cut(wk.title, w - 2)}${A.reset}`;
    rows[y + 1] = ` ${A.dim}${workingSecs(wk)}s${A.reset}`;
  }

  // Quit at the bottom.
  const n = tall ? 3 : 1;
  const qy = Math.max(y + 1, height - n - 1);
  if (qy + n <= height) {
    const pressed = state.pressed === "quit";
    block(qy, `${U}Q${UO}uit`, { bg: pressed ? "7" : "100", fg: "97", action: "quit", center: true });
    // Always on screen: the status line's hints give way to messages.
    if (qy - 1 >= y) {
      rows[qy - 1] = ` ${A.bold}?${A.reset}${A.dim} all keys${A.reset}`;
      state.buttonRegions.push({ x1: 1, x2: w + 1, y1: qy, y2: qy, y: qy, action: "help" });
    }
  }
  return rows;
}

// ─── Tenants: sidebar + panel ────────────────────────────────────────────────
//
//   sidebar (tenants)  │ heading: NAME · status · URL            (the tenant)
//                      │ [Start] [Stop] [Open] [Control plane] [Clear data] [Reset] [Destroy]
//                      │ ─────────────────────────────────────────
//                      │ BACKUPS · n · where        [+ Backup] [↺ Restore] [× Delete]
//                      │ tree of backups                          (its children)
//
// Every action sits next to what it acts on: server-wide ones on the tab
// row, the tenant's in the panel heading, the backups' on their section.
// ←/→ moves the focus between the sidebar and the panel (↑↓ follow it).

/**
 * A row of buttons at an absolute position (1-based x0/y0). Returns its text
 * rows (3 when tall, else 1) and registers the click regions — unless `dry`
 * (measure only). Fits `maxW` by dropping side padding, then the gap.
 */
export function buttonRows(buttons, { x0 = 1, y0 = 1, tall, maxW = Infinity, dry = false }) {
  const base = buttons.reduce((n, b) => n + displayWidth(stripAnsi(b.label)), 0);
  const need = (p, g) => base + buttons.length * p * 2 + (buttons.length - 1) * g;
  const [sidePad, gap] = [[1, 2], [0, 2], [0, 1]].find(([p, g]) => need(p, g) <= maxW) || [0, 1];
  const side = " ".repeat(sidePad);
  const y1 = y0, y2 = y0 + (tall ? 2 : 0);
  let x = x0;
  const items = buttons.map((b, i) => {
    const label = `${side}${b.label}${side}`;
    const w = displayWidth(stripAnsi(label));
    // Something is working: server and tenant actions wait for it.
    const off = !!b.disabled || (!!state.working && !allowedWhileWorking(b.action));
    if (!dry) {
      const first = i === 0, last = i === buttons.length - 1;
      state.buttonRegions.push({ x1: first || gap < 2 ? x : x - 1, x2: last ? x + w - 1 : x + w, y1, y2, y: y1, action: b.action, disabled: off });
    }
    x += w + gap;
    const paint = (t) => off ? `${ESC}[48;5;236;90m${t}${A.reset}`
      : state.pressed === b.action ? `${A.inv}${A.bold}${pill(t, b.color)}` : pill(t, b.color);
    return { mid: paint(label), blank: paint(" ".repeat(w)) };
  });
  const sep = " ".repeat(gap);
  const mid = items.map((i) => i.mid).join(sep);
  const blank = items.map((i) => i.blank).join(sep);
  return { rows: tall ? [blank, mid, blank] : [mid], width: x - gap - x0 };
}

/**
 * One "head" of a container, the same shape at every level: tabs or info on
 * the left, the container's actions right-aligned (like the top bar: tabs |
 * server actions). `left` is its rows (3 when tall, else 1) and `leftW` their
 * width. Buttons that don't fit beside it go below, one row tall, in as many
 * rows as they need: a button that is cut off takes its key with it.
 * Returns the composed rows; registers the buttons' click regions.
 */
export function headRows({ left, leftW, buttons, x0, y0, width, tall }) {
  const n = tall ? 3 : 1;
  const room = width - leftW - 2;
  const measured = buttonRows(buttons, { tall, maxW: room, dry: true });
  if (measured.width > room) {
    const groups: (typeof buttons)[] = [[]];
    for (const b of buttons) {
      const row = [...groups.at(-1)!, b];
      if (groups.at(-1)!.length && buttonRows(row, { tall: false, maxW: width, dry: true }).width > width) groups.push([b]);
      else groups[groups.length - 1] = row;
    }
    const out = Array.from({ length: n }, (_, i) => left[i] ?? "");
    for (const g of groups) out.push(...buttonRows(g, { x0, y0: y0 + out.length, tall: false, maxW: width }).rows);
    return out;
  }
  const bx0 = x0 + Math.max(leftW + 2, width - measured.width);
  const btns = buttonRows(buttons, { x0: bx0, y0, tall, maxW: room });
  return Array.from({ length: n }, (_, i) => padCells(left[i] ?? "", bx0 - x0) + (btns.rows[i] ?? ""));
}

/** Info text on the label row of a head (the middle one when tall). */
export const infoRows = (text, tall) => (tall ? ["", text, ""] : [text]);

function statusLabel(st) {
  const m = statusMeta(st);
  const word = st === "online" ? "on" : st === "stopped" ? "off" : st;
  return `${m.color}${m.dot} ${word}${A.reset}`;
}

function renderTenants(lines, width, height) {
  const tall = barRows(height) > 1;
  const bodyTop = lines.length + 1;                       // 1-based row of the first body line
  const bodyH = Math.max(4, height - lines.length - 2);   // body + hr + status line
  const focusPanel = state.focus === "panel";
  const sel = state.rows[state.selected];
  if (sel) showBackupsOf(sel.name);

  // ── Sidebar ──
  const longest = state.rows.reduce((n, r) => Math.max(n, r.name.length), 7);
  const sbW = Math.min(30, Math.max(20, longest + 8));
  const left = [];
  // New (a tenant): a block across the top of the list, like every button
  // (the rail already says TENANTS and how many).
  const newOff = !!state.working && !allowedWhileWorking("new");
  const newRows = tall ? 3 : 1;
  const newW = sbW - 1;
  const newLabel = padCells(`  + ${U}N${UO}ew tenant`, newW);
  const paintNew = (t) => newOff ? `${ESC}[48;5;236;90m${t}${A.reset}` : state.pressed === "new" ? `${A.inv}${A.bold}${pill(t, "blue")}` : pill(t, "blue");
  state.buttonRegions.push({ x1: 1, x2: newW, y1: bodyTop, y2: bodyTop + newRows - 1, y: bodyTop, action: "new", disabled: newOff });
  for (let i = 0; i < newRows; i++) left.push(paintNew(tall && i !== 1 ? " ".repeat(newW) : newLabel));
  left.push("");
  const listH = Math.max(1, bodyH - newRows - 2); // New + gap + legend
  state.tableH = listH;
  state.rowRegionStart = bodyTop + newRows + 1;
  state.sidebarW = sbW;
  if (state.selected < state.scroll) state.scroll = state.selected;
  if (state.selected >= state.scroll + listH) state.scroll = state.selected - listH + 1;
  for (let i = 0; i < listH; i++) {
    const row = state.rows[state.scroll + i];
    if (!row) { left.push(i === 0 && !state.rows.length ? `  ${A.dim}none yet — + New tenant${A.reset}` : ""); continue; }
    const isSel = state.scroll + i === state.selected;
    const m = statusMeta(row.status);
    const nameW = sbW - 8;
    const name = (row.name.length > nameW ? row.name.slice(0, nameW - 1) + "…" : row.name).toUpperCase().padEnd(nameW);
    const cp = row.controlPlane ? "◆" : " ";
    // HTTPS: ⚠ when one of its certificates is missing, failing or about to expire.
    const certLvl = tenantCertLevel(row.name);
    const ssl = certLvl ? `${certLvl === "error" ? A.red : A.yellow}⚠${A.reset}` : " ";
    if (isSel && !focusPanel) left.push(`${A.inv}❯ ${m.dot} ${A.bold}${name}${A.reset}${A.inv} ${cp}${A.reset}${ssl}${A.inv} ${A.reset}`);
    else if (isSel) left.push(`${A.primary}❯${A.reset} ${m.color}${m.dot}${A.reset} ${A.bold}${A.under}${name}${A.reset} ${A.magenta}${cp}${A.reset}${ssl}`);
    else left.push(`  ${m.color}${m.dot}${A.reset} ${name} ${A.magenta}${cp}${A.reset}${ssl}`);
  }
  const more = state.rows.length > listH ? ` ${A.dim}${state.scroll + 1}–${Math.min(state.scroll + listH, state.rows.length)}/${state.rows.length}${A.reset}` : "";
  left.push(`  ${A.green}▶${A.reset}${A.dim}on ${A.reset}${A.red}■${A.reset}${A.dim}off ${A.reset}${A.magenta}◆${A.reset}${A.dim}cp ${A.reset}${A.yellow}⚠${A.reset}${A.dim}ssl${A.reset}${more}`);

  // ── Panel ──
  const px0 = sbW + 3;                 // 1-based column where the panel starts
  const panelW = Math.max(20, width - px0);
  state.panelX = px0;
  const right = renderTenantPanel(sel, { px0, panelW, bodyTop, bodyH, tall });

  const sepColor = focusPanel ? A.primary : A.gray;
  for (let i = 0; i < bodyH; i++) {
    lines.push(`${padCells(left[i] || "", sbW)}${sepColor}│${A.reset} ${right[i] || ""}`);
  }
  lines.push(hr(width));

  const icon = state.messageKind === "error" ? `${A.red}✗` : state.messageKind === "ok" ? `${A.green}✓` : `${A.gray}·`;
  const msgColor = state.messageKind === "error" ? A.red : state.messageKind === "ok" ? A.green : A.dim;
  const hint = state.panelTab === "logs"
    ? `${A.dim}←→ sidebar/panel · ↑↓ scroll · End follow · 1 backups · 2 logs${A.reset}`
    : `${A.dim}←→ sidebar/panel · ↑↓ move · b back up · ⏎ restore · ⌫ delete · 1 backups · 2 logs${A.reset}`;
  lines.push(state.busy
    ? ` ${A.yellow}◐ ${state.message || "working…"}${A.reset}`
    : (state.message ? ` ${icon} ${msgColor}${state.message}${A.reset}` : ` ${hint}`));
}

/** The panel's lines (exactly bodyH of them, may be shorter): heading, actions, backups. */
function renderTenantPanel(sel, { px0, panelW, bodyTop, bodyH, tall }) {
  const out = [];
  const y = () => bodyTop + out.length; // 1-based row of the next line
  if (!sel) {
    out.push(`${A.dim}No tenant selected.${A.reset}`);
    return out;
  }

  // Heading: identity of the tenant; the URL opens it.
  const name = `${A.bold}${sel.name.toUpperCase()}${A.reset}`;
  const head = `${name}  ${statusLabel(sel.status)}${sel.controlPlane ? `  ${A.magenta}◆ control plane${A.reset}` : ""}  `;
  const urlX = px0 + displayWidth(stripAnsi(head));
  const urlTxt = sel.url ? `${sel.url} ↗` : "";
  if (sel.url) state.buttonRegions.push({ x1: urlX, x2: urlX + displayWidth(urlTxt) - 1, y1: y(), y2: y(), y: y(), action: "open" });
  out.push(head + (sel.url ? `${A.cyan}${A.under}${link(sel.url, sel.url)}${A.reset}${A.cyan} ↗${A.reset}` : ""));
  // Its HTTPS certificates (one per public domain: primary and websites).
  const certs = tenantCerts(sel.name);
  if (tall || certs?.length) {
    let line = "";
    if (certs === null) line = `${A.dim}HTTPS off — the edge serves http only (config/core.json edge.https)${A.reset}`;
    else if (!certs.length) line = `${A.dim}HTTPS · no public domain (local) — nothing to certify${A.reset}`;
    else {
      const one = (d) => d.daysLeft === null
        ? `${A.red}✖ ${d.domain} no certificate${A.reset}${d.lastError ? `${A.dim} (${cut(d.lastError, 48)})${A.reset}` : ""}`
        : `${d.daysLeft < 7 ? A.red : d.daysLeft < 14 || d.lastError ? A.yellow : A.green}● ${d.domain} ${d.daysLeft} days${A.reset}${d.lastError ? `${A.dim} · renewal failing${A.reset}` : ""}`;
      line = `${A.dim}HTTPS${A.reset}  ${certs.map(one).join("   ")}`;
    }
    out.push(line);
  }

  // Tenant head: its tabs (children) on the left, its actions on the right.
  const tab = state.panelTab === "logs" ? "logs" : "backups";
  const b = state.backups && state.backups.tenant === sel.name ? state.backups : null;
  const rows = b?.rows || [];
  const busy = state.busy;
  const online = sel.status === "online";
  const tabBtns = buttonRows([
    { label: ` ${U}1${UO} Backups ${rows.length} `, color: tab === "backups" ? "primary" : "dark", action: "panel-backups" },
    { label: ` ${U}2${UO} Logs `, color: tab === "logs" ? "primary" : "dark", action: "panel-logs" },
  ], { x0: px0, y0: y(), tall, maxW: Math.floor(panelW / 2) });
  out.push(...headRows({
    left: tabBtns.rows, leftW: tabBtns.width, x0: px0, y0: y(), width: panelW, tall,
    buttons: [
      // One switch: what it does now (on → Stop, off → Start).
      online
        ? { label: ` ■ S${U}t${UO}op `, color: "yellow", action: "stop" }
        : { label: ` ▶ ${U}S${UO}tart `, color: "green", action: "start" },
      { label: ` ◆ Control ${U}p${UO}lane `, color: "magenta", action: "control-plane" },
      { label: ` ⌫ Cle${U}a${UO}r data `, color: "yellow", action: "clear" },
      { label: ` ⟲ R${U}e${UO}set `, color: "yellow", action: "reset" },
      { label: ` × ${U}D${UO}estroy `, color: "red", action: "destroy" },
    ],
  }));
  out.push(`${A.gray}${"─".repeat(panelW)}${A.reset}`);

  // Container head: what the active tab shows on the left, its actions right.
  const L = state.logs?.embedded && state.logs.tenant === sel.name ? state.logs : null;
  const info = tab === "backups"
    ? `${A.dim}${rows.length} backup(s) · ${b?.destination ? `this server + ${b.destination}` : "this server only"}${b?.loading ? " · loading…" : ""}${A.reset}`
    : (!L ? `${A.dim}loading…${A.reset}`
      : L.follow ? `${A.green}● following${A.reset}` : `${A.yellow}❚❚ paused${A.dim} · End follows${A.reset}`);
  out.push(...headRows({
    left: infoRows(info, tall), leftW: displayWidth(stripAnsi(info)), x0: px0, y0: y(), width: panelW, tall,
    buttons: tab === "backups"
      ? [
        { label: ` + ${U}B${UO}ack up `, color: "green", action: "backups-new", disabled: busy },
        { label: ` ↺ Restore ⏎ `, color: "yellow", action: "backups-restore", disabled: busy || !rows.length },
        { label: ` × Delete ⌫ `, color: "red", action: "backups-delete", disabled: busy || !rows.length },
      ]
      : [
        { label: ` ⤓ Follow `, color: "green", action: "panel-logs-follow", disabled: !L || L.follow },
        { label: ` ≣ Server ${U}l${UO}ogs `, color: "white", action: "server-logs" },
      ],
  }));

  if (tab === "logs") return renderPanelLogs(out, sel, L, { panelW, bodyH, bodyTop });

  // Tree of backups.
  const tree = b?.tree || { nodes: [], width: 1 };
  const lineage = b?.lineage || { lit: new Set(), current: null };
  const graphW = Math.max(2, tree.width * 2 + 1);
  const showWhere = panelW >= graphW + 17 + 13 + 10 + 14 + 12;
  const showFile = panelW >= graphW + 17 + 13 + 10 + (showWhere ? 14 : 0) + 24;
  out.push(`${" ".repeat(graphW)}${A.bold}${A.gray}${pad("DATE", 18)}${pad("KIND", 13)}${pad("SIZE", 10)}${showWhere ? pad("WHERE", 14) : ""}${showFile ? "FILE" : ""}${A.reset}`);

  const listH = Math.max(1, bodyH - out.length);
  if (b) b.listH = listH;
  state.backupRowStart = y();
  if (!b || !rows.length) {
    out.push(`${A.dim}${b?.loading ? "loading…" : "No backups yet — + Back up (b) makes one."}${A.reset}`);
    return out;
  }
  const nodes = tree.nodes;
  const curRow = b.cursor + 1; // row 0 is "You are here"
  if (curRow - 1 < b.scroll) b.scroll = Math.max(0, curRow - 1);
  if (curRow >= b.scroll + listH) b.scroll = curRow - listH + 1;
  b.scroll = Math.min(b.scroll, Math.max(0, nodes.length - listH));
  const fileW = Math.max(8, panelW - graphW - 18 - 13 - 10 - (showWhere ? 14 : 0) - 1);
  const current = lineage.current ? rows.find((r) => r.file === lineage.current) : null;
  const focusPanel = state.focus === "panel";

  for (let i = 0; i < listH; i++) {
    const n = nodes[b.scroll + i];
    if (!n) break;
    const graph = padCells(graphCells(n, tree.width, lineage), graphW);
    if (n.id === HERE) {
      const from = current ? `${A.dim}· from the ${current.kind} backup of ${fmtWhen(current.date)}${A.reset}` : `${A.dim}· current state${A.reset}`;
      out.push(`${graph}${A.bold}${A.primary}You are here${A.reset} ${from}`);
      continue;
    }
    if (n.id === ROOT) { out.push(`${graph}${A.dim}${sel.name} · origin${A.reset}`); continue; }
    const r = n.row;
    const isCur = rows[b.cursor]?.file === r.file;
    const isHead = r.file === lineage.current;
    const loc = [r.local ? "local" : null, r.remote ? "remote" : null].filter(Boolean).join("+") + (r.encrypted ? " ·enc" : "");
    const fileTxt = !showFile ? "" : r.file.length > fileW ? r.file.slice(0, fileW - 1) + "…" : r.file;
    const whereTxt = showWhere ? pad(loc, 14) : "";
    const cols = `${pad(fmtWhen(r.date), 18)}${pad(r.kind, 13)}${pad(fmtBytes(r.size), 10)}${whereTxt}${fileTxt}`;
    if (isCur && focusPanel) out.push(`${graph}${A.inv}${cols}${A.reset}`);
    else if (isCur) out.push(`${graph}${A.under}${cols}${A.reset}`);
    else if (isHead) out.push(`${graph}${A.bold}${A.cyan}${pad(fmtWhen(r.date), 18)}${pad(r.kind, 13)}${A.reset}${pad(fmtBytes(r.size), 10)}${A.dim}${whereTxt}${fileTxt}${A.reset}`);
    else out.push(`${graph}${pad(fmtWhen(r.date), 18)}${KIND_COLOR[r.kind] || ""}${pad(r.kind, 13)}${A.reset}${pad(fmtBytes(r.size), 10)}${A.dim}${whereTxt}${fileTxt}${A.reset}`);
  }
  return out;
}

let pendingLogs = null;
let pendingTimer = null;
const LOGS_SETTLE_MS = 250;

/** Open (or re-point) the embedded log stream at `tenant` — once, after this frame. */
function wantTenantLogs(tenant) {
  if (pendingLogs === tenant) return;
  pendingLogs = tenant;
  // Only once the cursor rests on the tenant: scrolling through the sidebar
  // must not read every tenant's log file on the way.
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(() => {
    pendingLogs = null;
    const still = state.view === "tenants" && state.panelTab === "logs" && state.rows[state.selected]?.name === tenant;
    if (still && !(state.logs?.embedded && state.logs.tenant === tenant)) openLogs(CORE_PROCESS_NAME, { tenant, embedded: true });
  }, LOGS_SETTLE_MS);
}

/** The tenant's own log lines (the core's logs filtered by its "[tenant]" stamp). */
function renderPanelLogs(out, sel, L, { panelW, bodyH, bodyTop }) {
  if (!L) { wantTenantLogs(sel.name); out.push(`${A.dim}loading…${A.reset}`); return out; }
  const viewH = Math.max(1, bodyH - out.length);
  L.viewH = viewH;
  state.panelLogRowStart = bodyTop + out.length;
  const total = L.lines.length;
  const maxStart = Math.max(0, total - viewH);
  if (L.follow) L.scroll = maxStart;
  else L.scroll = Math.min(Math.max(0, L.scroll), maxStart);
  if (!L.follow && L.scroll >= maxStart) L.follow = true; // back at the bottom
  for (const e of L.lines.slice(L.scroll, L.scroll + viewH)) {
    if (e.s === "meta") { out.push(`${A.dim}${e.text}${A.reset}`); continue; }
    const time = e.at ? `${A.dim}${new Date(e.at).toTimeString().slice(0, 8)}${A.reset} ` : "";
    const room = panelW - (e.at ? 9 : 0);
    const plain = stripAnsi(e.text);
    out.push(`${time}${paintLog(plain, e.s)}${plain.length > room ? plain.slice(0, room - 1) + "…" : plain}${A.reset}`);
  }
  return out;
}

// ─── Log line classification ─────────────────────────────────────────────────
// The log files only tell us the STREAM (stdout/stderr); everything React, Node and the
// core write as a warning also lands on stderr, so painting the whole stream
// red buried the actual error. Color by what the line IS instead:
//   error headline  → bold red      [500] … / SyntaxError: … / Error: …
//   stack frame     → gray, but frames in OUR code keep the normal color
//   4xx / warning   → yellow        [404] … / Warning: … / React key warnings
//   anything else   → stream default (stderr = plain, not red)
const FRAME_RE = /^\s+at\s/;
const ERROR_RE = /^(\[5\d\d\]|\s*(?:[A-Z][A-Za-z]*Error|Error)\b\s*:|Uncaught\b|UnhandledPromiseRejection|FATAL\b)/;
const HTTP_WARN_RE = /^\[[34]\d\d\]/;
// Chatter: real warnings, but ones you rarely act on from the log tail.
const NOISE_WARN_RE = /^(\(node:\d+\)\s*(?:\[\w+\]\s*)?Warning:|Warning:|Each child in a list|Check the render method|React does not recognize|Received `|Invalid DOM property|Unsupported style property|In HTML,|\[Cache\]|.*⚠)/;
// Continuation lines of a warning ("(Use `node --trace-warnings ...`", "See https://…").
const CONT_RE = /^(\(Use `node --trace-warnings|See https?:\/\/|\s{2,}\S)/;
const NOISE_FRAME_RE = /node_modules|node:internal|<anonymous>|react-dom-server|react\.development/;

export function paintLog(text, stream?) {
  if (FRAME_RE.test(text)) return NOISE_FRAME_RE.test(text) ? LOG.frame : LOG.ownFrame;
  if (ERROR_RE.test(text)) return LOG.error;
  if (HTTP_WARN_RE.test(text)) return LOG.http;
  if (NOISE_WARN_RE.test(text)) return LOG.noise;
  if (CONT_RE.test(text)) return LOG.cont;
  return "";
}

/**
 * The server's log lines for a pane `width` cells wide and `viewH` tall
 * (the SERVER tab's Logs pane). Follows the tail unless scrolled up.
 */
export function logPaneLines(L, width, viewH) {
  const out = [];
  L.viewH = viewH;
  const total = L.lines.length;
  const maxStart = Math.max(0, total - viewH);
  if (L.follow) L.scroll = maxStart;
  else L.scroll = Math.min(Math.max(0, L.scroll), maxStart);
  if (!L.follow && L.scroll >= maxStart && total > viewH) L.follow = true; // back at the bottom

  for (const e of L.lines.slice(L.scroll, L.scroll + viewH)) {
    if (e.s === "meta") { out.push(`${A.dim}${e.text}${A.reset}`); continue; }
    // Live lines carry the bus timestamp; history lines don't.
    const time = e.at ? `${A.dim}${new Date(e.at).toTimeString().slice(0, 8)}${A.reset} ` : "";
    const timeW = e.at ? 9 : 0;
    // All-processes scope: `tail -f`-style name prefix, colored per process.
    const pName = e.p ? (e.p.length > 12 ? e.p.slice(0, 12) : e.p) : "";
    const pfx = e.p ? `${nameColor(e.p)}${pName.padEnd(12)}${A.reset} ${A.gray}│${A.reset} ` : "";
    const pfxW = e.p ? 15 : 0;
    const plain = stripAnsi(e.text);
    const color = paintLog(plain, e.s);
    const room = width - timeW - pfxW;
    // Keep the app's own ANSI when the line fits; drop it when truncating
    // (slicing mid-escape corrupts the frame).
    const body = plain.length > room ? plain.slice(0, Math.max(0, room - 1)) + "…" : onlyColors(e.text);
    // "[tenant] " stamp (core/server/tenant-log-prefix.ts) in the tenant's color.
    const stamp = e.t ? `[${e.t}] ` : "";
    if (stamp && plain.startsWith(stamp)) {
      out.push(`${time}${pfx}${nameColor(e.t)}[${e.t}]${A.reset} ${color}${body.slice(stamp.length)}${A.reset}`);
      continue;
    }
    out.push(`${time}${pfx}${color}${body}${A.reset}`);
  }
  return out;
}

// ─── Tests tab ───────────────────────────────────────────────────────────────

const FILE_GLYPH = {
  running:   { g: "◐", c: A.yellow },
  passed:    { g: "✓", c: A.green },
  failed:    { g: "✗", c: A.red },
  cancelled: { g: "■", c: A.gray },
  none:      { g: "◌", c: A.gray },
};

const cut = (text, n) => {
  const t = String(text ?? "");
  if (n <= 0) return "";
  return t.length > n ? t.slice(0, Math.max(0, n - 1)) + "…" : t;
};

/** Status and tally of a group's files in the current run. */
function rowSummary(run, files) {
  let pass = 0, fail = 0, ran = 0, running = false;
  for (const file of files) {
    const f = run?.files?.[file];
    if (run?.status === "running" && run.current?.file === file) running = true;
    if (!f) continue;
    ran++; pass += f.pass || 0; fail += f.fail || 0;
  }
  const status = running ? "running" : !ran ? "none" : fail ? "failed" : "passed";
  return { status, pass, fail, ran };
}

function fileStatus(run, file) {
  const f = run?.files?.[file];
  if (!f) return run?.status === "running" && run.current?.file === file ? "running" : "none";
  if (run.status === "running") return f.fail > 0 ? "failed" : "running";
  return f.status || "none";
}

/** Right pane: failures with their diff, then the tail of the output. */
function testDetailLines(run, total) {
  const out = [];
  const push = (text, color = "") => out.push({ text: String(text ?? ""), color });
  if (!run) {
    push("No run yet.", A.dim);
    push("");
    push("space  check (a group: all its files)", A.dim);
    push("⏎      open/close a group, run a file", A.dim);
    push("r      run the row (its ▶)   p  run the checked", A.dim);
    push("a      every test            c  the framework", A.dim);
    push("u      unit only             i  integration only", A.dim);
    push("f      re-run failed files   x  stop the run", A.dim);
    push("");
    push(`${total} test files (test/ and apps/<app>/test/)`, A.dim);
    return out;
  }
  // What runs now lives here, not in the head: the head keeps its width for the buttons.
  if (run.status === "running" && run.current) {
    push(`◐ ${run.current.file}`, A.yellow);
    if (run.current.name) push(`  › ${run.current.name}`, A.dim);
    push("");
  }
  for (const f of run.failures) {
    push(`✗ ${[...(f.path || []), f.name].join(" › ")}`, `${A.bold}${A.red}`);
    push(`  ${f.file}${f.line ? `:${f.line}` : ""}${f.durationMs != null ? `  (${Math.round(f.durationMs)}ms)` : ""}`, A.dim);
    const e = f.error || {};
    const msg = String(e.message || "(no message)").split("\n").filter((l) => l.trim() !== "").slice(0, 8);
    for (const l of msg) push(`  ${l}`, LOG.error);
    if (e.actual !== undefined || e.expected !== undefined) {
      push(`  actual:   ${String(e.actual).split("\n")[0]}`, A.yellow);
      push(`  expected: ${String(e.expected).split("\n")[0]}`, A.green);
    }
    const frame = String(e.stack || "").split("\n").find((l) => /^\s+at\s/.test(l) && !/node:internal|node_modules/.test(l));
    if (frame) push(`  ${frame.trim()}`, LOG.ownFrame);
    push("");
  }
  if (!run.failures.length) {
    if (run.status === "passed") push(`✓ all ${run.counts.tests} tests passed`, `${A.bold}${A.green}`);
    else if (run.status === "running") push(`running… ${run.counts.tests} done`, A.yellow);
    else push(`${run.status} (exit ${run.exitCode ?? "?"})`, A.yellow);
    push("");
  }
  const tail = run.output.slice(-12);
  if (tail.length) {
    push("── output ──", A.dim);
    for (const o of tail) push(`${o.file ? `[${o.file.replace(/^test\//, "")}] ` : ""}${onlyColors(o.text)}`, o.stream === "runner" ? LOG.noise : A.dim);
  }
  return out;
}

function renderTests(lines, width, height) {
  const t = state.tests;
  const run = t.handle?.run || null;
  const c = run?.counts;

  // Info line
  const chip = !run ? pill(" NO RUN ", "gray")
    : run.status === "running" ? pill(" ◐ RUNNING ", "yellow")
    : run.status === "passed" ? pill(" ✓ PASSED ", "green")
    : pill(` ✗ ${run.status.toUpperCase()} `, "red");
  const secs = run ? (((run.durationMs ?? (Date.now() - Date.parse(run.startedAt))) / 1000).toFixed(1) + "s") : "";
  const counts = run
    ? ` ${A.green}${c.pass} passed${A.reset} ${c.fail ? A.red : A.dim}${c.fail} failed${A.reset}${c.skip ? ` ${A.dim}${c.skip} skipped${A.reset}` : ""} ${A.dim}${secs}${A.reset}`
    : ` ${A.dim}${t.files.length} files${A.reset}`;
  const followChip = run?.status === "running"
    ? (t.follow !== false ? `  ${A.green}● following${A.reset}` : `  ${A.yellow}❚❚ paused${A.dim} · scroll to the bottom to follow${A.reset}`)
    : "";
  // Tests head: the run's status on the left, the run actions on the right.
  const tall = barRows(height) > 1;
  const status = ` ${chip}${counts}${followChip}`;
  lines.push(...headRows({
    left: infoRows(status, tall), leftW: displayWidth(stripAnsi(status)), x0: 1, y0: lines.length + 1, width: width - 1, tall,
    buttons: [
      { label: ` ▶ ${U}A${UO}ll `, color: "green", action: "tests-all" },
      { label: ` ${U}U${UO}nit `, color: "primary", action: "tests-unit" },
      { label: ` ${U}I${UO}ntegration `, color: "primary", action: "tests-integration" },
      { label: ` ▶ ${U}P${UO}icked${t.picked.size ? ` (${t.picked.size})` : ""} `, color: "white", action: "tests-selected", disabled: !t.picked.size },
      { label: ` ↻ ${U}F${UO}ailed `, color: "yellow", action: "tests-failed", disabled: !run?.counts?.fail },
      { label: ` ■ Stop ${U}x${UO} `, color: "red", action: "tests-stop", disabled: run?.status !== "running" },
    ],
  }));
  lines.push(hr(width));

  // body + rule + status line below it
  const bodyH = Math.max(3, height - lines.length - 2);
  t.listH = bodyH;
  const leftW = Math.min(52, Math.max(30, Math.floor(width * 0.4)));
  const rightW = Math.max(10, width - leftW - 4);

  const rows = treeRows();
  t.cursor = Math.min(t.cursor, Math.max(0, rows.length - 1));
  if (t.cursor < t.scroll) t.scroll = t.cursor;
  if (t.cursor >= t.scroll + bodyH) t.scroll = t.cursor - bodyH + 1;
  t.scroll = Math.max(0, Math.min(t.scroll, Math.max(0, rows.length - bodyH)));
  const shown = rows.slice(t.scroll, t.scroll + bodyH);
  state.testRowStart = lines.length + 1; // 1-based terminal row of the first row
  // Click targets (1-based columns, before the rail's offset is added below):
  // a row's check sits after its indent and chevron (checkX0 + 2 × depth,
  // three columns wide); the ▶ is the last column of the list pane (input.ts).
  t.checkX0 = 6;
  t.playX = leftW + 1;

  const detail = testDetailLines(run, t.files.length);
  const maxScroll = Math.max(0, detail.length - bodyH);
  // Follow the run like `tail -f`: while it runs, the results pane stays on
  // the newest output. Scrolling up pauses it; reaching the bottom again (or
  // a new run) resumes. When the run ends the pane stays where it is.
  const runId = run?.startedAt || null;
  if (runId !== t.followRun) { t.followRun = runId; t.follow = true; }
  const running = run?.status === "running";
  if (t.follow && running) t.detailScroll = maxScroll;
  t.detailScroll = Math.min(t.detailScroll, maxScroll);
  if (running && t.detailScroll >= maxScroll) t.follow = true;
  const right = detail.slice(t.detailScroll, t.detailScroll + bodyH);

  // Right pane: the separator doubles as its scrollbar; ←/→ (or the mouse
  // wheel over a pane) choose which pane ↑↓ / wheel scroll.
  t.splitX = leftW + 3; // 1-based column of the separator
  const focusDetail = t.focus === "detail";
  const thumbH = maxScroll ? Math.max(1, Math.round(bodyH * bodyH / detail.length)) : 0;
  const thumbY = maxScroll ? Math.round((t.detailScroll / maxScroll) * (bodyH - thumbH)) : 0;
  const sepColor = focusDetail ? A.primary : A.gray;

  for (let i = 0; i < bodyH; i++) {
    let left = " ".repeat(leftW);
    const row = shown[i];
    if (row) {
      const idx = t.scroll + i;
      const isCur = idx === t.cursor;
      const files = row.kind === "file" ? [row.file] : row.files;
      const checked = files.filter((f) => t.picked.has(f)).length;
      const box = checked === 0 ? "[ ]" : checked === files.length ? "[x]" : "[-]";
      const sum = rowSummary(run, files);
      const st = FILE_GLYPH[row.kind === "file" ? fileStatus(run, row.file) : sum.status];
      const tally = sum.ran ? `${sum.pass}/${sum.fail}` : "";
      const indent = "  ".repeat(row.depth);
      const chevron = row.kind === "group" ? (t.open.has(row.key) ? "▾" : "▸") : " ";
      const label = row.kind === "file"
        ? row.file.split("/").pop()
        : `${row.depth === 0 ? A.bold : ""}${row.label}${A.reset}${isCur ? A.inv : ""} ${A.dim}(${files.length})${A.reset}${isCur ? A.inv : ""}`;
      const labelW = displayWidth(stripAnsi(label));
      // "❯ " + indent + chevron + " " + box + " " + glyph + " " + name + " " + tally + " " + ▶
      const nameW = Math.max(4, leftW - 2 - indent.length - 2 - 4 - 2 - (tally ? tally.length + 1 : 0) - 2);
      const name = row.kind === "file"
        ? cut(label, nameW).padEnd(nameW)
        : (labelW > nameW ? cut(stripAnsi(label), nameW) : label + " ".repeat(nameW - labelW));
      const body = `${indent}${A.gray}${chevron}${A.reset}${isCur ? A.inv : ""} ${box} ${st.c}${st.g}${A.reset}${isCur ? A.inv : ""} ${name}${tally ? ` ${tally}` : ""}${A.reset} ${A.green}▶${A.reset}`;
      const curOn = isCur && !focusDetail ? A.inv : "";
      const body2 = focusDetail ? body.split(A.inv).join(A.under) : body;
      left = isCur ? `${curOn}❯ ${A.reset}${body2}` : `  ${body}`;
    }
    const r = right[i];
    const rText = r ? `${r.color}${cut(r.text, rightW)}${A.reset}` : "";
    const thumb = thumbH && i >= thumbY && i < thumbY + thumbH;
    lines.push(` ${left} ${thumb ? `${focusDetail ? A.primary : A.reset}┃` : `${sepColor}│`}${A.reset} ${rText}`);
  }

  lines.push(hr(width));

  const icon = state.messageKind === "error" ? `${A.red}✗` : state.messageKind === "ok" ? `${A.green}✓` : `${A.gray}·`;
  const msgColor = state.messageKind === "error" ? A.red : state.messageKind === "ok" ? A.green : A.dim;
  lines.push(state.message
    ? ` ${icon} ${msgColor}${state.message}${A.reset}`
    : ` ${A.dim}←→ pane · ↑↓ move · space check · ⏎ open/run · r run row · p run checked${A.reset}`);
}

// ─── Backups (shared formatting) ─────────────────────────────────────────────

const KIND_COLOR = { scheduled: A.cyan, manual: MAGENTA, "pre-update": A.yellow, "pre-restore": A.yellow, "pre-migrate": A.yellow, "pre-clear": A.yellow, uploaded: A.gray };
const fmtBytes = (n) => (n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : `${Math.max(1, Math.round((n || 0) / 1024))} KB`);
const fmtWhen = (d) => {
  const x = new Date(d);
  const p = (v) => String(v).padStart(2, "0");
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())} ${p(x.getHours())}:${p(x.getMinutes())}`;
};


// ─── Modal overlay ───────────────────────────────────────────────────────────
// Confirm / name-to-confirm / new-tenant wizard render as a centred box on
// top of the frame (the frame behind is dimmed). The box owns the mouse while
// it is open: its buttons are the only click regions.

function wrapText(text, w) {
  const out = [];
  for (const para of String(text).split("\n")) {
    let cur = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      if (!cur) cur = word;
      else if (displayWidth(cur) + 1 + displayWidth(word) <= w) cur += " " + word;
      else { out.push(cur); cur = word; }
      while (displayWidth(cur) > w) { out.push(cur.slice(0, w)); cur = cur.slice(w); }
    }
    out.push(cur);
  }
  return out;
}

/** Slice plain text by terminal cells [from, to). */
function sliceCells(plain, from, to = Infinity) {
  let out = "", col = 0;
  for (const ch of plain) {
    const w = displayWidth(ch);
    if (col >= from && col + w <= to) out += ch;
    col += w;
    if (col >= to) break;
  }
  return out;
}

export const padCells = (s, n) => s + " ".repeat(Math.max(0, n - displayWidth(stripAnsi(s))));

/** Text field: gray bar, › prompt, block cursor; shows the tail when long. */
function inputField(value, w) {
  const room = Math.max(1, w - 4);
  const shown = displayWidth(value) > room ? "…" + value.slice(-(room - 1)) : value;
  const rest = Math.max(0, w - 3 - displayWidth(shown) - 1);
  return `${ESC}[100;97m › ${shown}${ESC}[7m ${ESC}[27m${" ".repeat(rest)}${A.reset}`;
}

function modalSpec() {
  const w = state.working;
  if (w && !w.hidden) {
    const slow = workingSlow(w);
    const shown = w.steps.slice(-6);
    const steps = shown.map((text, i) => i < shown.length - 1
      ? { mark: "✓", color: A.green, text, dim: true }
      : { mark: spinFrame(w), color: A.yellow, text });
    if (!steps.length) steps.push({ mark: spinFrame(w), color: A.yellow, text: "working…" });
    return {
      title: w.title, border: slow ? A.red : A.primary,
      steps,
      buttons: [],
      hint: slow
        ? `No answer · Esc hides this (it keeps running) · Ctrl+C quits`
        : `${workingSecs(w)}s · Ctrl+C quits`,
    };
  }
  const n = state.notice;
  if (n) {
    const color = { error: "red", warn: "yellow", ok: "green", info: "cyan" }[n.kind] || "cyan";
    const icon = { error: "✗", warn: "⚠", ok: "✓", info: "ℹ" }[n.kind] || "ℹ";
    return {
      title: `${icon} ${n.title}`, border: A[color],
      body: n.text,
      buttons: [{ label: ` ${U}O${UO}K `, color, action: "notice-ok" }],
      hint: "Enter / Esc close",
    };
  }
  if (state.help) {
    const { title, keys } = helpOf();
    return { title: `Keys · ${title}`, border: A.primary, keys, buttons: [], hint: "Esc / Enter / ? close" };
  }
  if (state.mode === "confirm" && state.confirm) {
    return {
      title: state.confirm.title || "Confirm", border: A.yellow,
      body: state.confirm.question,
      buttons: [
        { label: state.confirm.yesLabel || ` ✓ ${U}Y${UO}es `, color: state.confirm.yesColor || "green", action: "confirm-yes" },
        { label: state.confirm.noLabel || ` ✗ ${U}N${UO}o `, color: state.confirm.noColor || "red", action: "confirm-no" },
      ],
      hint: state.confirm.hint || "Y / Enter yes · N no · Esc cancel",
    };
  }
  if (state.mode === "destroy" && state.danger === "clear") {
    const target = state.rows[state.selected]?.name || "";
    const matches = state.input.trim() === target.toLowerCase();
    return {
      title: "⚠ Clear data", border: A.red,
      body: state.clearMasters
        ? `Deletes ${target}'s transactions AND master data (customers, suppliers, items, employees), with their history. Configuration, users and apps stay. A backup is taken first.`
        : `Deletes ${target}'s transactions (quotes, invoices, payments, projects…), with their history. Master data, configuration, users and apps stay. A backup is taken first.`,
      inputLabel: `Type ${A.reset}${A.bold}${target}${A.reset}${A.dim} to confirm`,
      input: state.input,
      buttons: [
        { label: " ⌫ Clear ", color: matches ? "red" : "gray", action: "modal-submit" },
        { label: " Cancel ", color: "gray", action: "modal-cancel" },
      ],
      hint: "Enter confirm · Esc cancel",
    };
  }
  if (state.mode === "destroy") {
    const target = state.rows[state.selected]?.name || "";
    const reset = state.danger === "reset";
    const matches = state.input.trim() === target.toLowerCase();
    return {
      title: reset ? "⚠ Reset tenant" : "⚠ Destroy tenant", border: A.red,
      body: reset
        ? `Drops ${target}'s database. The tenant stays and reopens the setup wizard.`
        : `Drops the database and deletes sites/${target} from disk. This cannot be undone.`,
      inputLabel: `Type ${A.reset}${A.bold}${target}${A.reset}${A.dim} to confirm`,
      input: state.input,
      buttons: [
        { label: reset ? " ⟲ Reset " : " × Destroy ", color: matches ? "red" : "gray", action: "modal-submit" },
        { label: " Cancel ", color: "gray", action: "modal-cancel" },
      ],
      hint: "Enter confirm · Esc cancel",
    };
  }
  if (state.mode === "create" && state.wizard) {
    const w = state.wizard;
    const st = w.steps[w.idx];
    const last = w.idx === w.steps.length - 1;
    const dots = w.steps.map((_, i) =>
      i < w.idx ? `${A.green}●${A.reset}` : i === w.idx ? `${A.primary}●${A.reset}` : `${A.gray}○${A.reset}`
    ).join(" ");
    const border = { cyan: A.primary, primary: A.primary, yellow: A.yellow, red: A.red, green: A.green }[w.border || "primary"] || A.primary;
    return {
      title: w.title, border,
      body: w.body || "",
      // Progress dots only when there is more than one step.
      bodyAnsi: w.steps.length > 1 ? `${dots}  ${A.dim}step ${w.idx + 1} of ${w.steps.length}${A.reset}` : "",
      inputLabel: st.label,
      input: st.mask ? "*".repeat(state.input.length) : state.input,
      error: state.messageKind === "error" ? state.message : "",
      buttons: [
        last
          ? { label: w.submitLabel || " ✓ Create ", color: w.submitColor || "green", action: "modal-submit" }
          : { label: " → Next ", color: "blue", action: "modal-submit" },
        { label: " Cancel ", color: "gray", action: "modal-cancel" },
      ],
      hint: `Enter ${last ? "confirm" : "next"} · Esc cancel`,
    };
  }
  return null;
}

function drawModal(lines, width, height) {
  const spec = modalSpec();
  if (!spec) return;
  state.buttonRegions = []; // the box owns the mouse

  const boxW = Math.min(width - 2, spec.keys ? 78 : 64);
  const inner = boxW - 4;
  const content = [""];
  if (spec.body) for (const l of wrapText(spec.body, inner)) content.push(`${A.bold}${l}${A.reset}`);
  if (spec.bodyAnsi) content.push(spec.bodyAnsi);
  for (const st of spec.steps || []) {
    content.push(`${st.color}${st.mark}${A.reset} ${st.dim ? A.dim : ""}${cut(st.text, inner - 2)}${A.reset}`);
  }
  if (spec.keys) {
    // Two columns (down, then across): it has to fit an 80×24 terminal.
    const colW = Math.floor(inner / 2);
    const half = Math.ceil(spec.keys.length / 2);
    const cell = (k) => k ? padCells(`${A.primary}${padCells(k[0], 9)}${A.reset} ${cut(k[1], colW - 11)}`, colW) : "";
    for (let i = 0; i < half; i++) content.push(cell(spec.keys[i]) + cell(spec.keys[half + i]));
  }
  if (spec.input !== undefined) {
    content.push("");
    // Plain labels wrap inside the box; ANSI-styled ones are short by design.
    const label = String(spec.inputLabel);
    if (stripAnsi(label) === label) for (const l of wrapText(label, inner)) content.push(`${A.dim}${l}${A.reset}`);
    else content.push(`${A.dim}${label}${A.reset}`);
    content.push(inputField(spec.input, inner));
  }
  if (spec.error) {
    content.push("");
    for (const l of wrapText(`✗ ${spec.error}`, inner)) content.push(`${A.red}${l}${A.reset}`);
  }
  content.push("");

  // Buttons: 3-row pills centred in the box.
  const GAP = 3;
  const btns = spec.buttons.map((b) => {
    const label = ` ${b.label} `;
    return { ...b, label, w: displayWidth(stripAnsi(label)) };
  });
  const total = btns.reduce((n, b) => n + b.w, 0) + GAP * (btns.length - 1);
  const btnRow = content.length; // index in content of the first pill row
  const lead = Math.max(0, Math.floor((inner - total) / 2));
  const paint = (b, txt) => state.pressed === b.action ? `${A.inv}${A.bold}${pill(txt, b.color)}` : pill(txt, b.color);
  const rowOf = (mid) => " ".repeat(lead) + btns.map((b) => paint(b, mid ? b.label : " ".repeat(b.w))).join(" ".repeat(GAP));
  if (btns.length) {
    content.push(rowOf(false), rowOf(true), rowOf(false));
    content.push("");
  }
  for (const h of wrapText(spec.hint, inner)) {
    content.push(`${A.dim}${padCells("", Math.max(0, Math.floor((inner - displayWidth(h)) / 2)))}${h}${A.reset}`);
  }

  const boxH = content.length + 2;
  const x0 = Math.max(0, Math.floor((width - boxW) / 2)); // 0-based column
  const y0 = Math.max(0, Math.floor((height - boxH) / 2)); // 0-based row

  // Click regions (1-based terminal coords). Gaps split between neighbours.
  let cx = x0 + 2 + lead + 1;
  btns.forEach((b, i) => {
    const half = Math.floor(GAP / 2);
    state.buttonRegions.push({
      x1: i === 0 ? cx : cx - half,
      x2: i === btns.length - 1 ? cx + b.w - 1 : cx + b.w - 1 + (GAP - half),
      y1: y0 + 1 + btnRow + 1, y2: y0 + 1 + btnRow + 3, y: y0 + 1 + btnRow + 1,
      action: b.action,
    });
    cx += b.w + GAP;
  });

  const bc = spec.border;
  const tw = displayWidth(spec.title);
  const box = [
    `${bc}╭─ ${A.reset}${A.bold}${spec.title}${A.reset}${bc} ${"─".repeat(Math.max(0, boxW - 5 - tw))}╮${A.reset}`,
    ...content.map((c) => `${bc}│${A.reset} ${padCells(c, inner)} ${bc}│${A.reset}`),
    `${bc}╰${"─".repeat(boxW - 2)}╯${A.reset}`,
  ];

  // Composite: dim the whole frame, then lay the box over its rows.
  while (lines.length < height) lines.push("");
  for (let i = 0; i < height; i++) {
    const plain = stripAnsi(lines[i] || "");
    const bi = i - y0;
    if (bi >= 0 && bi < box.length) {
      const left = padCells(sliceCells(plain, 0, x0), x0);
      const right = sliceCells(plain, x0 + boxW);
      lines[i] = `${A.gray}${A.dim}${left}${A.reset}${box[bi]}${A.gray}${A.dim}${right}${A.reset}`;
    } else {
      lines[i] = `${A.gray}${A.dim}${plain}${A.reset}`;
    }
  }
}

export function render() {
  const width = process.stdout.columns || 100;
  const height = process.stdout.rows || 30;
  state.buttonRegions = [];

  // The active section renders as if it started at column 1, `cw` wide;
  // its click regions (and the columns the mouse handler compares) are then
  // shifted right of the rail.
  const cw = Math.max(40, width - RAIL_W);
  const lines = [];
  const before = state.buttonRegions.length;
  if (state.view === "tests" && state.tests) renderTests(lines, cw, height);
  else if (state.view === "tenants") renderTenants(lines, cw, height);
  else if (state.view === "code") renderCode(lines, cw, height);
  else renderServer(lines, cw, height);
  const XO = RAIL_W;
  for (const r of state.buttonRegions.slice(before)) { r.x1 += XO; r.x2 += XO; }
  state.contentX = XO + 1;
  if (state.panelX) state.panelX += XO;
  if (state.tests?.splitX) state.tests.splitX += XO;
  // The tests list's click targets move with the content too (set by this
  // render only when the tests view drew them).
  if (state.view === "tests" && state.tests) {
    state.tests.playX += XO;
    state.tests.checkX0 += XO;
  }

  const rail = railRows(height);
  const frame = [];
  for (let i = 0; i < height; i++) {
    frame.push(`${padCells(rail[i] || "", RAIL_W - 1)}${A.gray}│${A.reset}${clipLine(lines[i] || "", cw)}`);
  }
  drawModal(frame, width, height);

  process.stdout.write(A.mouseKeep + A.clear + frame.slice(0, height).map((l) => clipLine(l, width)).join("\n"));
}
