/**
 * What the terminal screens are made of: buttons and their click regions,
 * text measured in cells, log lines in color and the modal box. Nothing here
 * knows what is shown (render.ts).
 */
import { A, LOG, onlyColors, stripAnsi, displayWidth, PRIMARY_BG } from "./term.ts";
import { state } from "./state.ts";
import { workingSlow, spinFrame, workingSecs, allowedWhileWorking } from "./working.ts";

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

export function hr(width) {
  return A.gray + "─".repeat(Math.max(0, width)) + A.reset; // edge to edge
}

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

export const cut = (t: string, n: number) => (n <= 0 ? "" : t.length > n ? t.slice(0, Math.max(0, n - 1)) + "…" : t);
export const title = (t: string, extra = "") => `${A.bold}${A.gray}${t}${A.reset}${extra ? ` ${A.dim}${extra}${A.reset}` : ""}`;
export const key = (k: string) => `${A.dim}${k.padEnd(9)}${A.reset}`;
/** Cut an ANSI line to `w` cells (keeps colors when it fits, drops them when cut). */
export function cut2(line: string, w: number) {
  const plain = stripAnsi(line);
  if (displayWidth(plain) <= w) return line;
  return cut(plain, w);
}

// Stable per-process color for the all-logs prefix (red is reserved for
// stderr bodies, so it's not in the palette).
const NAME_COLORS = [A.cyan, A.green, A.yellow, MAGENTA, BLUE, WHITE];
export function nameColor(n) {
  let h = 0;
  for (let i = 0; i < n.length; i++) h = (h * 31 + n.charCodeAt(i)) >>> 0;
  return NAME_COLORS[h % NAME_COLORS.length];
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

// ─── Modal overlay ───────────────────────────────────────────────────────────
// A centred box on top of the frame (the frame behind is dimmed). It owns the
// mouse while it is open: its buttons are the only click regions.

export function wrapText(text, w) {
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
export function sliceCells(plain, from, to = Infinity) {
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

/** The box of what any screen may open: work that blocks, a notice, the keys, a question, a wizard. */
export function commonModal(helpOf: () => { title: string; keys: [string, string][] }): any {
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

export function drawModal(lines, width, height, spec) {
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
