/**
 * Terminal primitives: ANSI codes, text measurement, screen lifecycle.
 * No local imports — every other TUI module can depend on this one freely.
 */

const ESC = "\x1b";

export const A = {
  reset: `${ESC}[0m`,
  bold: `${ESC}[1m`,
  dim: `${ESC}[2m`,
  under: `${ESC}[4m`,
  inv: `${ESC}[7m`,
  green: `${ESC}[32m`,
  red: `${ESC}[31m`,
  yellow: `${ESC}[33m`,
  cyan: `${ESC}[36m`,
  primary: "", // set below, once the terminal's color depth is known
  magenta: `${ESC}[35m`,
  gray: `${ESC}[90m`,
  altOn: `${ESC}[?1049h`,
  altOff: `${ESC}[?1049l`,
  cursorOff: `${ESC}[?25l`,
  cursorOn: `${ESC}[?25h`,
  mouseOn: `${ESC}[?1000;1002;1006h`,
  mouseOff: `${ESC}[?1000;1002;1006l`,
  // Asked again on every frame: another program on this terminal (a test
  // process, Bun itself) can turn the mouse off without the TUI knowing. The
  // mode already in use, so a click in progress isn't touched.
  mouseKeep: `${ESC}[?1002;1006h`,
  // Pasted text arrives marked, so it is never taken for key presses (keys.ts).
  pasteOn: `${ESC}[?2004h`,
  pasteOff: `${ESC}[?2004l`,
  clear: `${ESC}[2J${ESC}[H`,
};

// 24-bit color when the terminal advertises it (iTerm2, Kitty, WezTerm,
// Ghostty, VS Code, Windows Terminal); otherwise the bright ANSI (9x) slot,
// which is still far more vivid than the base 3x colors used above.
const TRUECOLOR = /^(truecolor|24bit)$/i.test(process.env.COLORTERM || "")
  || /^(iTerm\.app|WezTerm|ghostty|vscode)$/i.test(process.env.TERM_PROGRAM || "")
  || !!process.env.KITTY_WINDOW_ID || !!process.env.WT_SESSION;

const tc = (r, g, b, fallback) => (TRUECOLOR ? `${ESC}[38;2;${r};${g};${b}m` : `${ESC}[${fallback}m`);

/**
 * Loopar's primary for the terminal: the active tab, action buttons, cursor
 * and focus. A step deeper and more violet than the desk's --primary
 * (#5A64FF) so white text on it keeps a 5:1 contrast — VS Code's terminal
 * (terminal.integrated.minimumContrastRatio, 4.5 by default) turns text dark
 * on anything less. Bare SGR parameters, to combine with others
 * (`${ESC}[${PRIMARY_BG};97m`); the 256-color slot 62 (#5F5FD7) where 24-bit
 * color isn't advertised.
 */
export const PRIMARY_BG = TRUECOLOR ? "48;2;100;80;230" : "48;5;62";
/** The primary as text on the dark background: lighter, lilac, to read well. */
export const PRIMARY_FG = TRUECOLOR ? "38;2;155;140;255" : "38;5;141";
A.primary = `${ESC}[${PRIMARY_FG}m`;

/** Log-line palette (see render.js paintLog). */
export const LOG = {
  error:    `${A.bold}${tc(255, 92, 92, 91)}`,   // 5xx headline, "SyntaxError: …"
  ownFrame: `${A.bold}${tc(86, 214, 255, 96)}`,  // stack frames in OUR code
  frame:    tc(112, 120, 135, 90),               // node_modules / internals
  http:     tc(255, 200, 70, 93),                // [4xx]
  noise:    tc(168, 150, 90, 33),                // React/Node warnings, [Cache]
  cont:     tc(112, 120, 135, 90),               // continuation lines
};

/**
 * OSC 8 hyperlink — renders `text` as a real clickable link (Cmd/Ctrl+click)
 * in iTerm2, Kitty, WezTerm, Ghostty, Windows Terminal and VS Code; terminals
 * without OSC 8 support (e.g. macOS Terminal.app) ignore the sequence and
 * show plain text. Zero display width — strip with stripAnsi before padding.
 */
export const link = (text, url) =>
  url ? `${ESC}]8;;${url}${ESC}\\${text}${ESC}]8;;${ESC}\\` : text;

export const stripAnsi = (s) => s
  .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "") // OSC (hyperlinks, titles)
  .replace(/\x1b\[[0-9;?]*[a-zA-Z]/g, "");           // CSI (colors, cursor)

/**
 * Text of another process, safe to draw: its colors stay; any other sequence
 * or control character (move the cursor, clear, reset, mouse off…) goes.
 */
export const onlyColors = (s) => String(s ?? "")
  .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)?/g, "")
  .replace(/\x1b\[([0-9;:?<=>!]*[ -/]*)([@-~])/g, (seq, params, final) => (final === "m" && /^[0-9;:]*$/.test(params) ? seq : ""))
  .replace(/\x1b(?!\[[0-9;:]*m)[\s\S]?/g, "")
  .replace(/\t/g, "  ")
  .replace(/[\x00-\x1a\x1c-\x1f\x7f]/g, "");

/**
 * Terminal cell width of plain text: combining marks/ZWJ/variation selectors
 * are 0, East-Asian wide and emoji are 2, everything else 1. Used for click
 * regions so they line up with what the terminal actually draws.
 */
export function displayWidth(str) {
  let w = 0;
  for (const ch of str) {
    const c = ch.codePointAt(0);
    if (c === 0x200d || (c >= 0xfe00 && c <= 0xfe0f) || (c >= 0x300 && c <= 0x36f)) continue;
    if ((c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3)
      || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60)
      || (c >= 0xffe0 && c <= 0xffe6) || (c >= 0x1f300 && c <= 0x1faff) || (c >= 0x20000 && c <= 0x3fffd)) w += 2;
    else w += 1;
  }
  return w;
}

/**
 * Clip an ANSI-colored line to `cols` terminal cells without cutting an
 * escape sequence in half. A line wider than the terminal WRAPS, pushing every
 * row below it down — and the mouse regions out of sync with what's drawn.
 */
export function clipLine(line, cols) {
  if (displayWidth(stripAnsi(line)) <= cols) return line;
  let out = "", w = 0, i = 0;
  while (i < line.length) {
    const esc = line.slice(i).match(/^(\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)|\x1b\[[0-9;?]*[a-zA-Z])/);
    if (esc) { out += esc[0]; i += esc[0].length; continue; }
    const ch = String.fromCodePoint(line.codePointAt(i));
    const cw = displayWidth(ch);
    if (w + cw > cols) break;
    out += ch; w += cw; i += ch.length;
  }
  return out + "\x1b[0m";
}

export const pad = (s, n) => {
  const visible = stripAnsi(s);
  return visible.length >= n
    ? s.slice(0, s.length - (visible.length - n))
    : s + " ".repeat(n - visible.length);
};

/** Alternate screen + hidden cursor + SGR mouse reporting. */
export function enterScreen() {
  process.stdout.write(A.altOn + A.cursorOff + A.mouseOn + A.pasteOn);
}

/** Who opened this and takes the screen back when it ends (the `loopar` command, with the Loopars of the machine); "" when it was typed. */
export const BACK = process.env.LOOPAR_BACK || "";
let given = false;

export function exitScreen() {
  if (given) return;
  process.stdout.write(A.pasteOff + A.mouseOff + A.cursorOn + A.altOff);
}

export function quit(code = 0) {
  // Its screen follows this one: the shell isn't seen in between.
  if (BACK && !code) { process.stdout.write(A.pasteOff + A.mouseOff); given = true; }
  exitScreen();
  process.exit(code);
}

/**
 * tenant-ops logs progress with console.log (fine for the CLI, corrupts an
 * alt-screen TUI) — mute the console while those calls run.
 */
export async function silenced(fn) {
  const { log, error, warn, info } = console;
  console.log = () => {};
  console.error = () => {};
  console.warn = () => {};
  console.info = () => {};
  try { return await fn(); }
  finally { console.log = log; console.error = error; console.warn = warn; console.info = info; }
}
