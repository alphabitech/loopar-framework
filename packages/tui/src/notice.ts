/**
 * Notices: errors and warnings in a modal with an OK button; outcomes that
 * went well and information in the status line (a modal for every success
 * interrupted too much). Routine chatter (refreshed, cancelled, the backup
 * count while browsing) stays in the status line too.
 *
 * The status line keeps the last notice too, after it is closed.
 * Keys: Enter / Esc / Space close it · Ctrl+C quits.
 */
import { state } from "./state.ts";

const TITLES = { error: "Error", warn: "Warning", ok: "Done", info: "Notice" };

/**
 * Say how something went. `kind`: error | warn | ok | info.
 * Errors and warnings open a modal (they need you); what went well, or is
 * just information, goes to the status line at the bottom with the time —
 * it doesn't interrupt. The caller renders.
 */
export function notice(text, kind = "info", title = null) {
  const msg = String(text ?? "").trim() || (kind === "error" ? "Something went wrong" : "");
  state.messageKind = kind === "warn" ? "error" : kind;
  if (kind === "error" || kind === "warn") {
    state.message = msg.replace(/\s*\n\s*/g, " "); // the status line is one row
    state.notice = { text: msg, kind, title: title || TITLES[kind] || TITLES.info };
    return;
  }
  const at = new Date().toTimeString().slice(0, 5);
  state.message = `${at} · ${title && title !== TITLES[kind] ? `${title}: ` : ""}${msg}`;
}

/** An error's message, for notices. */
export const errText = (err) => err?.message || String(err);

export function closeNotice() {
  state.notice = null;
}
