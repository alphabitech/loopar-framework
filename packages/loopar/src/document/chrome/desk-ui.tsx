import { useEffect, useState } from "react";
import { AppBar } from "./app-bar";
import { useDocument, useViewOptions } from "@loopar/document";
import { usePersist } from "@services/persist-state";
import { useWorkspace } from "@workspace/workspace-context";
import { DockPanel } from "../../components/dock/dock-panel";
import { closeDock, openDock, SCREEN_DEFAULT, screenKey, screenKind, useDock, useDockEntry } from "../../components/dock/dock-store";
import { leaveDock, useAssistantDocked } from "../../components/assistant/assistant-store";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/**
 * The designer's panel takes the details' place in the dock (components/dock).
 * By CSS, while it is in the document: the server's HTML is already laid out,
 * nothing moves when the page hydrates.
 */
const HIDE_WHEN_DESIGNING = "group-has-[[data-docked-panel=designer]]/document:hidden";
const LG = "(min-width: 1024px)";

/** Matches `lg` after hydration (false on the server and on the first render). */
function useIsLg() {
  const [lg, setLg] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(LG);
    const sync = () => setLg(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return lg;
}

/**
 * Record panel: information about the record, never actions — the view's
 * `summary` (state, amounts, dates…) and its activity (Document History). In
 * the desk's dock on lg; a drawer below. Outside the desk there is no dock: it
 * goes beside the content.
 */
function RecordPanel({ inDesk, docked, drawer, onClose, summary, history }: Record<string, any>) {
  const content = (
    <>
      {summary && <section className="flex flex-col gap-3">{summary}</section>}
      {history}
    </>
  );
  if (!inDesk) {
    return docked && (
      <aside data-print-hide aria-label={__("Details")} className="flex min-w-0 flex-col gap-6 overflow-x-hidden [overflow-wrap:anywhere] max-lg:hidden lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:w-80 lg:shrink-0 lg:self-start lg:overflow-y-auto lg:border-l lg:pl-6">
        {content}
      </aside>
    );
  }
  if (!docked && !drawer) return null;
  return (
    <>
      {drawer && <div className={cn("fixed inset-0 z-40 bg-black/40 lg:hidden", HIDE_WHEN_DESIGNING)} onClick={onClose} aria-hidden="true" />}
      <DockPanel
        id="details"
        docked={docked}
        onClose={drawer ? onClose : undefined}
        className={cn("max-lg:z-50 max-lg:w-[min(22rem,90vw)] max-lg:shadow-xl", !drawer && "max-lg:hidden", !docked && "lg:hidden", HIDE_WHEN_DESIGNING)}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overflow-x-hidden p-3 [overflow-wrap:anywhere]">{content}</div>
      </DockPanel>
    </>
  );
}

export default function DeskUI(props?) {
  const docRef = props.docRef;
  const { Document = {}, inModal } = useDocument();
  const options = useViewOptions();
  const isLg = useIsLg();
  const inDesk = useWorkspace().workspace === "desk";
  const assistant = useAssistantDocked();
  const kind = screenKind(Document);
  const [choice, setChoice] = usePersist(screenKey(kind), SCREEN_DEFAULT[kind], { scope: "workspace" });
  /** Below lg it goes over the page: only while it is asked for. */
  const [drawer, setDrawer] = useState(false);

  const hasHeader = options.hasHeader !== false;
  const hasBreadcrumb = options.hasBreadcrumb !== false;
  const action = Document.meta?.action;

  const summary = typeof options.summary === "function" ? options.summary() : options.summary;
  const history = options.hasHistory !== false && ["update", "view"].includes(action)
    ? docRef?.getDocumentHistory?.(false, { panel: true })
    : null;
  const panelAvailable = !inModal && options.hasSidebar !== false && !!(summary || history);

  const { entries } = useDock();
  const designer = !inModal && entries.some((e) => e.id === "designer");
  const docked = choice !== "none" && !assistant;
  // What is kept is for wide screens: a drawer is only opened and closed.
  const wide = () => window.matchMedia(LG).matches;
  const show = () => {
    // Off the canvas the details stand in for the designer: it is still what the canvas shows.
    if (kind === "design") setChoice(designer ? "details" : "designer");
    else if (wide()) setChoice("details");
    if (!wide()) setDrawer(true);
    leaveDock();
  };
  const hide = () => { if (wide()) setChoice("none"); setDrawer(false); };
  useDockEntry("details", { available: panelAvailable && inDesk, show, hide });

  // The header's button closes and opens the dock, whichever panel is in it.
  const shownAs = (lg: boolean) => {
    if (assistant) return "assistant";
    if (designer && choice === "designer") return "designer";
    return panelAvailable && (lg ? docked : drawer) ? "details" : null;
  };
  const panel = inDesk && (panelAvailable || designer) ? {
    available: true,
    open: !!shownAs(isLg),
    toggle: () => {
      const shown = shownAs(wide());
      if (shown) closeDock(shown); else openDock();
    },
  } : null;

  return (
    <div className={cn("flex w-full flex-1 flex-row items-start gap-4", !inModal && "group/document")}>
      <div className="flex min-w-0 flex-1 flex-col space-y-3">
        {hasHeader &&
          <AppBar
            Document={docRef.Document}
            viewTypeToggle={props.viewTypeToggle}
            setViewType={props.setViewType}
            viewType={props.viewType}
            applyView={props.applyView}
            panel={panel}
            hasBreadcrumb={hasBreadcrumb}
          />
        }
        {props.children}
      </div>
      {panelAvailable && (
        <RecordPanel inDesk={inDesk} docked={docked} drawer={drawer && !assistant} onClose={() => setDrawer(false)} summary={summary} history={history} />
      )}
    </div>
  );
}
