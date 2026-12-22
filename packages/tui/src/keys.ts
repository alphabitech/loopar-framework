/**
 * Terminal input → events: raw stdin bytes become key presses, mouse reports
 * and pasted text. Pure (no TUI state), so it is tested on its own.
 *
 * The rule that matters: in the TUI a plain letter is an action, so a piece
 * of an escape sequence must NEVER come out as letters (Ctrl+→ is
 * `ESC [ 1 ; 5 C`, and C restarts the server). Every sequence is read whole:
 * known keys are given in one spelling whatever the terminal, the rest is
 * dropped, and one cut in half by a slow connection waits for its other half.
 */
import { StringDecoder } from "node:string_decoder";

export type InputEvent =
  | { type: "key"; ch: string | null; seq: string }
  | { type: "mouse"; seq: string }
  | { type: "paste"; text: string };

/** How long a lone ESC waits for the rest of a sequence before it is the Esc key. */
const ESC_MS = 80;
/** A tail ("[C") this soon after that Esc is still its other half (slow SSH). */
const TAIL_MS = 600;
/** A sequence or a paste that never ends is dropped after this. */
const STALE_MS = 2000;

const PASTE_START = "\x1b[200~";
const PASTE_END = "\x1b[201~";

const CSI = /^\x1b\[[0-?]*[ -/]*[@-~]/;       // ESC [ params final
const CSI_PART = /^\x1b\[[0-?]*[ -/]*$/;      // the same, still without its final
const LINUX_FKEY = /^\x1b\[\[([A-E])/;        // F1-F5 on the Linux console
const MOUSE = /^\x1b\[<\d+;\d+;\d+[Mm]$/;
const TAIL = /^(?:\[[0-?]*[ -/]*[@-~]|O[A-DFH])$/;

/** Other spellings of the keys the TUI uses → the one input.ts compares with. */
const SAME: Record<string, string> = {
  "\x1bOA": "\x1b[A", "\x1bOB": "\x1b[B", "\x1bOC": "\x1b[C", "\x1bOD": "\x1b[D",
  "\x1bOH": "\x1b[H", "\x1bOF": "\x1b[F",
  "\x1b[1~": "\x1b[H", "\x1b[7~": "\x1b[H",
  "\x1b[4~": "\x1b[F", "\x1b[8~": "\x1b[F",
};

/** The sequences that are keys here; any other one is dropped. */
const KNOWN = new Set([
  "\x1b[A", "\x1b[B", "\x1b[C", "\x1b[D", "\x1b[H", "\x1b[F", "\x1b[Z",
  "\x1b[3~", "\x1b[5~", "\x1b[6~", "\x1b[15~",
]);

/** Feed it the bytes as they arrive; `emit` gets each event, in order. */
export function createDecoder(emit: (e: InputEvent) => void) {
  const utf8 = new StringDecoder("utf8");
  let buf = "";
  let timer: ReturnType<typeof setTimeout> | null = null;
  let loneEscAt = 0;

  const sequence = (raw: string) => {
    if (MOUSE.test(raw)) return emit({ type: "mouse", seq: raw });
    const seq = SAME[raw] ?? raw;
    if (KNOWN.has(seq)) emit({ type: "key", ch: null, seq });
  };

  /** Take one event off the buffer; false when it needs more bytes. */
  const next = (): boolean => {
    if (buf[0] !== "\x1b") {
      const ch = String.fromCodePoint(buf.codePointAt(0)!);
      buf = buf.slice(ch.length);
      emit({ type: "key", ch, seq: ch });
      return true;
    }
    if (buf.startsWith(PASTE_START)) {
      const end = buf.indexOf(PASTE_END);
      if (end < 0) return false;
      const text = buf.slice(PASTE_START.length, end);
      buf = buf.slice(end + PASTE_END.length);
      emit({ type: "paste", text });
      return true;
    }
    if (buf === "\x1b" || buf === "\x1bO" || buf === "\x1b[[" || CSI_PART.test(buf)) return false;
    const fkey = buf.match(LINUX_FKEY);
    if (fkey) {
      buf = buf.slice(fkey[0].length);
      if (fkey[1] === "E") emit({ type: "key", ch: null, seq: "\x1b[15~" }); // F5
      return true;
    }
    const csi = buf.match(CSI);
    if (csi) { buf = buf.slice(csi[0].length); sequence(csi[0]); return true; }
    if (buf[1] === "O") { const s = buf.slice(0, 3); buf = buf.slice(3); sequence(s); return true; } // SS3
    if (buf[1] === "\x1b") { buf = buf.slice(1); emit({ type: "key", ch: "\x1b", seq: "\x1b" }); return true; }
    if (buf[1] === "[") { buf = buf.slice(2); return true; } // malformed
    // Alt + key: not used here, and it must not act as the bare key.
    buf = buf.slice(1 + String.fromCodePoint(buf.codePointAt(1)!).length);
    return true;
  };

  const expire = () => {
    timer = null;
    const was = buf;
    buf = "";
    if (was === "\x1b") { loneEscAt = Date.now(); emit({ type: "key", ch: "\x1b", seq: "\x1b" }); }
    // else: half a sequence, or a paste without its end. Never let it out as keys.
  };

  return (bytes: Buffer) => {
    if (timer) { clearTimeout(timer); timer = null; }
    let text = utf8.write(bytes);
    // Its ESC was already given as the Esc key: this is the rest of an arrow.
    if (!buf && loneEscAt && Date.now() - loneEscAt < TAIL_MS && TAIL.test(text)) text = `\x1b${text}`;
    loneEscAt = 0;
    buf += text;
    while (buf.length && next());
    if (buf.length) timer = setTimeout(expire, buf === "\x1b" ? ESC_MS : STALE_MS);
  };
}
