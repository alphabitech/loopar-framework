import type { ComponentProps, KeyboardEvent, PointerEvent, ReactNode } from "react";
import { BrushIcon, InfoIcon, SparklesIcon, XIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { usePersist } from "@services/persist-state";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { closeDock, DOCK_WIDTH, dockWidth, offered, useDock } from "./dock-store";
import type { DockId } from "./dock-store";

const PANELS: Record<DockId, { Icon: typeof XIcon; label: () => string }> = {
  details: { Icon: InfoIcon, label: () => __("Details") },
  designer: { Icon: BrushIcon, label: () => __("Designer") },
  assistant: { Icon: SparklesIcon, label: () => __("AI assistant") },
};

/** The desk's root: it holds the dock's width (`--dock-width`), see desk-workspace. */
const ROOT = "[data-desk-root]";

/** The left edge: dragged, or with the arrows. A double click gives back the first width. */
function Resizer() {
  const [width = DOCK_WIDTH.initial, setWidth] = usePersist(DOCK_WIDTH.key, undefined, { scope: "workspace" });
  const start = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const edge = e.currentTarget;
    const root = edge.closest<HTMLElement>(ROOT);
    if (!root) return;
    edge.setPointerCapture(e.pointerId);
    root.dataset.dockResizing = "";
    let next: number | null = null;
    // Only the variable while it is dragged: nothing of React's renders again.
    const move = (ev: globalThis.PointerEvent) => {
      next = Math.min(DOCK_WIDTH.max, Math.max(DOCK_WIDTH.min, document.documentElement.clientWidth - ev.clientX));
      root.style.setProperty("--dock-width", dockWidth(next));
    };
    const end = () => {
      edge.removeEventListener("pointermove", move);
      edge.removeEventListener("lostpointercapture", end);
      delete root.dataset.dockResizing;
      if (next !== null) setWidth(Math.round(next));
    };
    edge.addEventListener("pointermove", move);
    edge.addEventListener("lostpointercapture", end);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
    if (!by) return;
    e.preventDefault();
    setWidth(Math.min(DOCK_WIDTH.max, Math.max(DOCK_WIDTH.min, Number(width) + by)));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={__("Width of the panel")}
      aria-valuenow={Number(width)}
      aria-valuemin={DOCK_WIDTH.min}
      aria-valuemax={DOCK_WIDTH.max}
      title={__("Drag to change the width")}
      tabIndex={0}
      className="absolute inset-y-0 left-0 z-10 w-1.5 cursor-col-resize touch-none outline-none transition-colors hover:bg-primary/40 focus-visible:bg-primary/60 active:bg-primary/60 max-lg:hidden"
      onPointerDown={start}
      onKeyDown={onKeyDown}
      onDoubleClick={() => setWidth(DOCK_WIDTH.initial)}
    />
  );
}

interface DockPanelProps extends Omit<ComponentProps<"aside">, "id" | "title"> {
  id: DockId;
  /** Its name, unless it says more. */
  title?: ReactNode;
  /** Its own buttons, before Close. */
  actions?: ReactNode;
  /** Out of the dock (the assistant in a window): where it is. */
  floating?: string | null;
  /** Mounted but not shown: another panel has the dock. */
  hidden?: boolean;
  /** False: below lg only (a drawer), the page keeps its width. */
  docked?: boolean;
  onClose?: () => void;
}

/**
 * A panel of the dock: its box, its width and the tabs of the others. On wide
 * screens the page makes room for whatever says `data-docked-panel`
 * (desk-workspace), so the server's HTML is already laid out; below lg it goes
 * over the page.
 */
export function DockPanel({ id, title, actions, floating = null, hidden = false, docked = true, onClose = () => closeDock(id), className, children, ...props }: DockPanelProps) {
  const dock = useDock();
  const { fullScreen } = dock;
  const others = floating || !docked ? [] : offered(dock);
  const { Icon, label } = PANELS[id];
  return (
    <aside
      data-print-hide
      data-docked-panel={floating || hidden || !docked ? undefined : id}
      aria-label={label()}
      hidden={hidden}
      className={cn(
        "fixed z-30 flex flex-col overflow-hidden border-border bg-background",
        floating || cn("bottom-0 right-0 w-[26rem] max-w-full border-l lg:w-[var(--dock-width)]", fullScreen ? "top-0" : "top-header-height"),
        className,
        hidden && "hidden",
      )}
      {...props}
    >
      {!floating && docked && <Resizer />}
      <header className="flex shrink-0 items-center gap-1 border-b border-border py-1.5 pl-2 pr-1.5 [&_button:not(h2_button)]:h-8 [&_button:not(h2_button)]:w-8 [&_button:not(h2_button)]:shrink-0">
        {others.length > 1 ? (
          <div role="group" aria-label={__("Panels")} className="flex shrink-0 items-center gap-0.5">
            {others.map((e) => {
              const { Icon: Its, label: its } = PANELS[e.id];
              return (
                <Button key={e.id} type="button" size="icon" variant={e.id === id ? "secondary" : "ghost"} className={cn("relative h-8 w-8", e.id === id ? "text-primary" : "text-muted-foreground")} aria-pressed={e.id === id} title={its()} aria-label={its()} onClick={() => { if (e.id !== id) e.show(); }}>
                  <Its className="h-4 w-4" />
                  {e.busy && e.id !== id && <span className="absolute right-0.5 top-0.5 h-2 w-2 animate-pulse rounded-full bg-primary" />}
                </Button>
              );
            })}
          </div>
        ) : <Icon className="ml-1 h-4 w-4 shrink-0 text-primary" />}
        <h2 className="min-w-0 flex-1 truncate pl-1 text-sm font-semibold">{title ?? label()}</h2>
        {actions}
        <Button type="button" variant="ghost" size="icon" title={__("Close")} aria-label={__("Close")} onClick={() => onClose()}>
          <XIcon className="h-4 w-4" />
        </Button>
      </header>
      {children}
    </aside>
  );
}
