import { useSyncExternalStore } from "react";
import type { DragEvent } from "react";
import { FileCodeIcon, XIcon } from "lucide-react";
import { __ } from "@global/i18n";

/**
 * The code file in the designer's editor, for the assistant: what is asked
 * goes with it, as it is there, saved or not (ai/open-code.ts). Any other of
 * its tabs can be dragged to the assistant.
 */

export interface OpenCode { path: string; content: string; unsaved: boolean; exists: boolean }
/** `beside`: the other files of the same document. */
interface InEditor { file: OpenCode; beside: string[] }

let open: InEditor | null = null;
const listeners = new Set<() => void>();
export function setCodeOpen(next: InEditor | null) { open = next; listeners.forEach((fn) => fn()); }
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useCodeOpen = () => useSyncExternalStore(subscribe, () => open, () => null);

export const CODE_DRAG = "application/x-loopar-code";
export function dragCode(e: DragEvent, file: OpenCode) {
  e.dataTransfer.setData(CODE_DRAG, JSON.stringify(file));
  e.dataTransfer.setData("text/plain", file.path);
  e.dataTransfer.effectAllowed = "copy";
}
export function droppedCode(data: DataTransfer): OpenCode | null {
  try { return JSON.parse(data.getData(CODE_DRAG)); } catch { return null; }
}

export function CodeFiles({ paths, onRemove }: { paths: string[]; onRemove?: (path: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-1.5 py-1">
      {paths.map((path) => (
        <li key={path} title={path} className="flex max-w-full items-center gap-1.5 rounded border border-border bg-background px-2 py-1 text-xs text-foreground">
          <FileCodeIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate font-mono">{path.split("/").pop()}</span>
          {onRemove && <button type="button" aria-label={__("Remove {0}", [path.split("/").pop()!])} onClick={() => onRemove(path)}><XIcon className="h-3.5 w-3.5" /></button>}
        </li>
      ))}
    </ul>
  );
}
