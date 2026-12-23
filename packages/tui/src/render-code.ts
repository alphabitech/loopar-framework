/**
 * CODE section drawing — see code.ts.
 *
 *   ⎇ branch · changes · last commit         [⚒ Build] [⟲ Rollback] [⇄ Prod] [⬇ Install] [✓ Check] [■ Stop]
 *   live release · releases · waiting
 *   production · build ✓ 14:01 · install ✓ · check ✖ 3 errors · console —
 *   ───────────────────────────────────────────────────────────────────
 *   [1 Build] [2 Install] [3 Check] [4 Console]   ● live          [⤓ Follow]
 *   the task's output (the console: the CLI's help until a command runs)
 *   › the console's input line
 */
import { A, displayWidth, stripAnsi } from "./term.ts";
import { state } from "./state.ts";
import { serverState } from "./health.ts";
import { codeState, taskProc, taskRunning, runningTask, buildRunning, typeErrors, TASKS, TASK_KEYS, type TaskKey } from "./code.ts";
import { headRows, hr, barRows, paintLog, buttonRows, U, UO } from "./render.ts";
import { fmtDur, since, clock, cut, cut2 } from "./render-server.ts";
import { coreEnv } from "loopar/core/config/core-config";

const when = (at: number | null) => (at ? new Date(at).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : "?");

/** One task in the head's summary row. */
function taskChip(k: TaskKey) {
  const t = taskProc(k);
  const label = TASKS[k].label.toLowerCase();
  if (taskRunning(k)) return `${A.yellow}◐ ${label} ${fmtDur(since(t!.startedAt))}${A.reset}`;
  const lock = serverState()?.build?.lock;
  if (k === "build" && lock) return `${A.yellow}◐ build ${fmtDur(since(lock.startedAt))} ${A.dim}(${lock.initiator || "elsewhere"})${A.reset}`;
  if (!t?.exitedAt) return `${A.dim}${label} —${A.reset}`;
  if (t.exitCode === 0) return `${A.green}✓ ${label}${A.reset} ${A.dim}${clock(t.exitedAt)}${A.reset}`;
  const what = k === "check" && typeErrors() ? ` ${typeErrors()} errors` : "";
  return `${A.red}✖ ${label}${what}${A.reset} ${A.dim}${clock(t.exitedAt)}${A.reset}`;
}

/** A task's output for a pane `w` wide and `h` tall (scrolled up when the user did). */
function outputLines(k: TaskKey, w: number, h: number) {
  const p = codeState()!;
  const lines = p.lines[k].filter((l) => stripAnsi(l.text).trim() !== "");
  const maxUp = Math.max(0, lines.length - h);
  p.scroll[k] = Math.min(p.scroll[k], maxUp);
  const end = lines.length - p.scroll[k];
  const out = [];
  for (const l of lines.slice(Math.max(0, end - h), end)) {
    const plain = stripAnsi(l.text);
    const t = l.at ? `${A.dim}${new Date(l.at).toTimeString().slice(0, 8)}${A.reset} ` : "";
    // The supervisor says how it ended: finished (green), exited with an error (red), stopped (gray).
    const color = /^\[supervisor\] finished/.test(plain) ? A.green
      : /^\[supervisor\] exited \(code 0\)/.test(plain) ? A.green // an older supervisor's wording for "finished"
      : /^\[supervisor\] exited/.test(plain) ? A.red
      : /^\[supervisor\]/.test(plain) ? A.dim
      : /❌|✖|error TS\d+|^error\b/i.test(plain) ? A.red
      : /✅|✓/.test(plain) ? A.green
      : /^▶ {2}bun /.test(plain) ? A.cyan
      : paintLog(plain);
    out.push(`${t}${color}${cut(plain, w - (l.at ? 9 : 0))}${A.reset}`);
  }
  return out;
}

/** What the console can run: how to use it, then the CLI's own help. */
function consoleHelp(w: number) {
  const p = codeState()!;
  const out = [
    `${A.bold}Type a command, Enter runs it.${A.reset} ${A.dim}A CLI command as below (backup list dev), loopar …, or bun … (bun run test core).${A.reset}`,
    `${A.dim}It runs under the supervisor (goes on if you quit) and can't answer questions: give every value as an argument. ↑↓ history · Esc clears.${A.reset}`,
    "",
  ];
  if (!p.help) return out;
  if (!p.help.length) return [...out, `${A.dim}reading the CLI's help…${A.reset}`];
  for (const l of p.help) {
    // The command column in cyan, its description dim (the CLI's own layout: 2 spaces, command, gap, text).
    const m = /^(\s{2})(\S.*?)(\s{2,})(.*)$/.exec(l);
    out.push(m ? `${m[1]}${A.cyan}${m[2]}${A.reset}${m[3]}${A.dim}${m[4]}${A.reset}` : /:\s*$/.test(l) ? `${A.bold}${l}${A.reset}` : `${A.dim}${l}${A.reset}`);
  }
  return out.map((l) => cut2(l, w));
}

export function renderCode(lines: string[], width: number, height: number) {
  const p = codeState();
  if (!p) { lines.push(` ${A.dim}loading…${A.reset}`); return; }
  const s = serverState();
  const b = s?.build;
  const tall = barRows(height) > 1;

  // ── Head: where the code stands, the release, the tasks · their actions ──
  const g = p.git;
  const gitLine = g
    ? ` ${A.bold}⎇ ${g.branch}${A.reset} ${g.changed ? `${A.yellow}· ${g.changed} changed${A.reset}` : `${A.green}· clean${A.reset}`} ${A.dim}· ${cut(g.last, 56)}${A.reset}`
    : ` ${A.dim}⎇ …${A.reset}`;
  const rolledBack = !!b?.releases?.length && !b.releases[0].live && b.releases.some((r) => r.live);
  const pending = b?.pending?.length
    ? ` ${A.yellow}· ${b.pending.length} change${b.pending.length === 1 ? "" : "s"} waiting (${cut(b.pending.map((e) => e.app).join(", "), 30)})${A.reset}`
    : ` ${A.dim}· nothing waiting${A.reset}`;
  const relLine = !b ? ` ${A.dim}…${A.reset}` : b.tag
    ? ` ${A.dim}live${A.reset} ${A.bold}${when(b.tagAt)}${A.reset} ${A.dim}· built ${fmtDur(since(b.tagAt))} ago · ${b.releases.length} release${b.releases.length === 1 ? "" : "s"}${A.reset}${rolledBack ? ` ${A.yellow}· rolled back${A.reset}` : ""}${pending}`
    : ` ${A.yellow}no release yet${A.reset} ${A.dim}— build one to run in production${A.reset}${pending}`;
  // Which code the core runs: the release above, or the source.
  let prod = false;
  try { prod = coreEnv() === "production"; } catch { /* no core config */ }
  const modeText = prod ? `${A.green}● production${A.reset}` : `${A.magenta}● development${A.reset}`;
  const taskLine = ` ${TASK_KEYS.map(taskChip).join(`${A.dim} · ${A.reset}`)}`;

  const building = buildRunning();
  const busy = runningTask();
  lines.push(...headRows({
    left: tall ? [gitLine, relLine, ` ${modeText} ${A.dim}·${A.reset}${taskLine}`] : [` ${modeText} ${A.dim}·${A.reset}${gitLine}`],
    leftW: Math.max(...[gitLine, relLine, taskLine].map((l) => displayWidth(stripAnsi(l))), displayWidth(stripAnsi(taskLine)) + displayWidth(stripAnsi(modeText)) + 3),
    x0: 1, y0: lines.length + 1, width: width - 1, tall,
    buttons: [
      { label: building ? ` ◐ Building… ` : ` ⚒ ${U}B${UO}uild `, color: "yellow", action: "code-build", disabled: building || taskRunning("install") },
      { label: ` ⟲ Rollback ${U}v${UO} `, color: "white", action: "rollback", disabled: building || (b?.releases?.length || 0) < 2 },
      { label: prod ? ` ⇄ Dev ${U}m${UO} ` : ` ⇄ Prod ${U}m${UO} `, color: prod ? "magenta" : "green", action: "mode", disabled: building },
      { label: ` ⬇ ${U}I${UO}nstall `, color: "blue", action: "code-install", disabled: building || taskRunning("install") },
      { label: ` ✓ ${U}C${UO}heck `, color: "green", action: "code-check", disabled: taskRunning("check") },
      { label: ` ■ Stop ${U}x${UO} `, color: "red", action: "code-stop", disabled: !busy },
    ],
  }));
  lines.push(hr(width));

  // ── Pane: the selected task's output ──
  const k = p.pane;
  const y0 = lines.length + 1;
  const tabs = buttonRows(TASK_KEYS.map((key, i) => ({
    label: ` ${U}${i + 1}${UO} ${TASKS[key].label}${taskRunning(key) ? " ◐" : ""} `,
    color: key === k ? "primary" : "dark",
    action: `code-pane-${key}`,
  })), { x0: 2, y0, tall: false, maxW: Math.floor(width * 0.6) });
  const following = !p.scroll[k];
  const where = !following ? `${A.yellow}❚❚ ${p.scroll[k]} up${A.dim} · End follows${A.reset}`
    : taskRunning(k) ? `${A.green}● live${A.reset}`
    : p.lines[k].length ? `${A.dim}last run${A.reset}` : "";
  const left = `${tabs.rows[0]}  ${where}`;
  lines.push(...headRows({
    left: [" " + left], leftW: 1 + displayWidth(stripAnsi(left)), x0: 1, y0, width: width - 1, tall: false,
    buttons: [{ label: ` ⤓ ${U}F${UO}ollow `, color: "green", action: "code-follow", disabled: following }],
  }));

  const inputRows = k === "cmd" ? 1 : 0;
  const viewH = Math.max(1, height - lines.length - 2 - inputRows);
  const w = width - 2;
  let body: string[] = [];
  if (k === "build" && b?.releases?.length > 1) {
    body.push(`${A.dim}releases${A.reset} ${b.releases.map((r) => (r.live ? `${A.green}● ${when(r.at)}${A.reset}` : `${A.dim}${when(r.at)}${A.reset}`)).join(`${A.dim} · ${A.reset}`)}`);
  }
  const out = outputLines(k, w, viewH - body.length);
  if (out.length) body.push(...out);
  else if (k === "cmd") body = consoleHelp(w);
  else body.push(`${A.dim}${{
    build: "No build output yet — b builds a new release.",
    install: "No install output yet — i runs bun install.",
    check: "No check output yet — c checks both TypeScript projects.",
  }[k]}${A.reset}`);
  for (let i = 0; i < viewH; i++) lines.push(body[i] ? ` ${cut2(body[i], w)}` : "");

  // The console's input line.
  if (k === "cmd") {
    const room = Math.max(10, w - 4);
    const shown = p.input.length > room ? "…" + p.input.slice(-(room - 1)) : p.input;
    lines.push(` ${A.cyan}›${A.reset} ${shown}\x1b[7m \x1b[27m`);
  }

  lines.push(hr(width));
  const icon = state.messageKind === "error" ? `${A.red}✗` : state.messageKind === "ok" ? `${A.green}✓` : `${A.gray}·`;
  const msgColor = state.messageKind === "error" ? A.red : state.messageKind === "ok" ? A.green : A.dim;
  const hint = k === "cmd"
    ? "type a command · Enter runs · ↑↓ history · PgUp/PgDn scroll · Esc clears · Tab sections · 1-3 other panes need the input empty"
    : "b build · m dev/prod · v rollback · i install · c check · x stop · 1-4 panes · ↑↓ scroll · End follow · Tab sections";
  lines.push(state.message ? ` ${icon} ${msgColor}${state.message}${A.reset}` : ` ${A.dim}${hint}${A.reset}`);
}
