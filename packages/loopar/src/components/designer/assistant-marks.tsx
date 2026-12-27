import { useEffect, useRef } from "react";
import Emitter from "@services/emitter/emitter";
import { SparklesIcon } from "lucide-react";
import { __ } from "@global/i18n";
import type { Marks } from "../assistant/design-context";
import { useHistoryFlags } from "./history-flags";
import type { HistoryFlagsStore } from "./history-flags";

const rule = (keys: string[], color: string) => (keys.length
  ? `${keys.map((k) => `[data-node-key=${JSON.stringify(k)}]`).join(",")}{outline:2px solid ${color};outline-offset:2px;border-radius:4px}`
  : "");

/** What the assistant put in the canvas, told apart until it is saved, undone or seen enough. */
export function AssistantMarks({ marks, flags, onUndo, onEnd }: { marks: Marks; flags: HistoryFlagsStore; onUndo: () => void; onEnd: () => void }) {
  const { unsaved } = useHistoryFlags(flags);
  const was = useRef(unsaved);
  useEffect(() => {
    if (was.current && !unsaved) onEnd();
    was.current = unsaved;
  }, [unsaved]);
  // Saving mounts the designer again: whatever ends them, the assistant looks at how it was left.
  useEffect(() => () => { Emitter.emit("designer:settled"); }, []);
  return (
    <div role="status" data-assistant-marks className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-t border-b border-primary/30 bg-primary/10 px-3 py-1.5 text-xs">
      <style>{rule(marks.added, "#10b981") + rule(marks.changed, "#f59e0b")}</style>
      <span className="flex items-center gap-1.5 font-medium"><SparklesIcon className="h-3.5 w-3.5" /> {__("From the assistant, not saved yet:")}</span>
      {!!marks.added.length && <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> {__("{0} new", [marks.added.length])}</span>}
      {!!marks.changed.length && <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> {__("{0} changed", [marks.changed.length])}</span>}
      {!!marks.removed && <span className="flex items-center gap-1"><i className="h-2.5 w-2.5 rounded-sm bg-destructive" /> {__("{0} removed", [marks.removed])}</span>}
      <span className="ml-auto flex gap-3">
        <button type="button" className="underline" onClick={onUndo}>{__("Undo")}</button>
        <button type="button" className="underline" onClick={onEnd}>{__("Hide the marks")}</button>
      </span>
    </div>
  );
}

/** The tabs an element is in are opened, from the outside in, and it is brought into view. */
export function reveal(canvas: HTMLElement | null, keys: string[]) {
  let left = 15;
  const look = () => {
    const at = keys.map((k) => canvas?.querySelector<HTMLElement>(`[data-node-key=${JSON.stringify(k)}]`)).find(Boolean) ?? canvas;
    const closed: HTMLElement[] = [];
    for (let el = at; el; el = el.parentElement) if (el.getAttribute("role") === "tabpanel" && el.dataset.state === "inactive") closed.unshift(el);
    for (const panel of closed) document.getElementById(panel.getAttribute("aria-labelledby") || "")?.focus();
    if (at && at !== canvas && !closed.length && at.offsetParent) at.scrollIntoView({ block: "center", behavior: "smooth" });
    else if (left-- > 0) setTimeout(look, 100);
  };
  setTimeout(look, 50);
}
