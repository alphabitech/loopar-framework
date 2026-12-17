import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { Portal } from "@solidjs/web";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import { Loader2 } from "@@tools/icons";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { STATE_COLORS, runTransition } from "../form/workflow-bar";
import { EntryModal } from "@loopar/entry-modal-host";
import { useWorkspace } from "@workspace/workspace-context";
import { __ } from "@global/i18n";
import { REPORT_PARAMS } from "@global/list-report";

/**
 * Kanban board for entities with an active workflow: one column per state
 * (`show_on_board`), cards = records. Dropping a card on another column runs
 * the transition that joins both states; columns without one (for this user)
 * don't accept the drop. Data per column comes from `{Entity}/board?board=`.
 */

const PAGE = 20;
const DRAG_DISTANCE = 6;
const titleOf = (row?, titleFields?) =>
  (titleFields || []).map((f) => row[f]).filter((v) => v !== null && v !== undefined && v !== "").join(" - ") || row.name;

/** Transition that moves a card from `from` to `to`, or null. */
function transitionFor(board?, states?, from?, to?) {
  if (from === to) return null;
  const fromFinal = states.find((s) => s.state === from)?.is_final;
  return (board || []).find((t) => t.to === to && (t.from.includes(from) || (t.from.includes("*") && !fromFinal))) || null;
}

type ColumnData = { rows: any[]; total: number; page: number; loading: boolean };
type Drag = { row: any; x: number; y: number; offsetX: number; offsetY: number; width: number; over: string | null };

function CardView(props: { row: any; title: string; details: [string, any][]; class?: string } & JSX.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...props} class={cn("select-none rounded-lg border bg-card p-3 text-card-foreground shadow-sm", props.class)}>
      <p class="truncate text-sm font-medium">{props.title}</p>
      <Show when={props.details.length > 0}>
        <div class="mt-1 space-y-0.5">
          <For each={props.details}>{([label, value]) => (
            <p class="truncate text-xs text-muted-foreground">
              <span class="text-foreground/70">{label}:</span> {String(value)}
            </p>
          )}</For>
        </div>
      </Show>
      <Show when={props.title !== props.row.name}><p class="mt-1.5 text-[11px] text-muted-foreground">{props.row.name}</p></Show>
    </div>
  );
}

export function KanbanBoard(props: { ctrl: any }) {
  const Document = () => props.ctrl.Document;
  const entity = () => Document().Entity?.name;
  const workflow = () => Document().workflow;
  const states = createMemo(() => (workflow()?.states || []).filter((s) => s.show_on_board !== false));
  const titleFields = createMemo(() => String(Document().Entity?.title_fields || "").split(",").map((s) => s.trim()).filter(Boolean));
  // Up to three list columns as card details (not the state, not the title).
  const detailFields = createMemo(() => {
    const fields = Document().fields || [];
    const labels = Document().labels || [];
    return fields
      .map((f, i) => [f, labels[i] || f])
      .filter(([f]) => f !== "name" && f !== workflow()?.field && !titleFields().includes(f))
      .slice(0, 3);
  });

  const [columns, setColumns] = createSignal<Record<string, ColumnData>>({}, { ownedWrite: true });
  const [drag, setDrag] = createSignal<Drag | null>(null, { ownedWrite: true });
  const [opened, setOpened] = createSignal<string | null>(null, { ownedWrite: true });

  // The list's filters live in the URL: the board applies the same ones.
  const workspace = useWorkspace();
  const filters = createMemo(() => {
    const params = new URLSearchParams(String(workspace.pathname || "").split("?")[1] || "");
    ["page", "sort", ...REPORT_PARAMS].forEach((k) => params.delete(k));
    return params.toString();
  });

  const load = (state: string, page = 1) => {
    setColumns((c) => ({ ...c, [state]: c[state] ? { ...c[state], loading: true } : c[state] }));
    const query = { ...Object.fromEntries(new URLSearchParams(filters())), board: state, page, page_size: PAGE };
    loopar.call(entity(), "board", { query, freeze: false })
      .then((r) => setColumns((c) => ({
        ...c,
        [state]: {
          rows: page > 1 ? [...(c[state]?.rows || []), ...(r?.rows || [])] : r?.rows || [],
          total: r?.total ?? 0,
          page,
          loading: false,
        },
      })))
      .catch(() => setColumns((c) => ({ ...c, [state]: { rows: [], total: 0, page: 1, loading: false } })));
  };

  createEffect(
    () => [states(), filters()] as const,
    ([list]) => { list.forEach((s) => load(s.state)); },
  );

  const details = (row: any): [string, any][] => detailFields()
    .map(([f, label]) => [label, row[f]] as [string, any])
    .filter(([, v]) => v !== null && v !== undefined && v !== "");

  const from = () => drag()?.row?.[workflow()?.field];
  const accepts = (state: string) => !!drag() && !!transitionFor(workflow().board, workflow().states, from(), state);

  const drop = (row: any, to: string | null) => {
    if (!to) return;
    const wf = workflow();
    const origin = row[wf.field];
    const t = transitionFor(wf.board, wf.states, origin, to);
    if (!t) return;
    runTransition({
      entity: entity(),
      name: row.name,
      transition: t,
      docStructure: Document().Entity?.doc_structure,
      current: row,
      onDone: () => { load(origin); load(to); },
      onOpen: (path?) => { load(origin); load(to); setOpened(path); },
    });
  };

  // A card follows the pointer once it moved a few pixels; a press without
  // moving opens the record.
  // A drag in progress is dropped if the view goes away.
  let stopDrag: (() => void) | null = null;
  onCleanup(() => stopDrag?.());

  const press = (row: any, e: PointerEvent) => {
    if (e.button !== 0) return;
    const card = e.currentTarget as HTMLElement;
    const rect = card.getBoundingClientRect();
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;

    const columnAt = (x: number, y: number) =>
      (document.elementFromPoint(x, y)?.closest("[data-kanban-state]") as HTMLElement | null)?.dataset.kanbanState ?? null;

    const move = (me: PointerEvent) => {
      if (!started && Math.hypot(me.clientX - startX, me.clientY - startY) < DRAG_DISTANCE) return;
      started = true;
      me.preventDefault();
      setDrag({
        row,
        x: me.clientX,
        y: me.clientY,
        offsetX: startX - rect.left,
        offsetY: startY - rect.top,
        width: rect.width,
        over: columnAt(me.clientX, me.clientY),
      });
    };
    const up = (ue: PointerEvent) => {
      cleanup();
      if (!started) {
        loopar.navigate(`/desk/${entity()}/update?name=${encodeURIComponent(row.name)}`);
        return;
      }
      const target = columnAt(ue.clientX, ue.clientY);
      setDrag(null);
      drop(row, target);
    };
    const cancel = (ke: KeyboardEvent) => {
      if (ke.key !== "Escape") return;
      cleanup();
      setDrag(null);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("keydown", cancel);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", cancel);
    stopDrag = cleanup;
  };

  return (
    <Show when={workflow()}>
      <Show
        when={states().length}
        fallback={
          <div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            {__("The workflow of {0} has no states to show on the board.", [entity()])}
          </div>
        }
      >
        <div class="flex min-w-0 gap-3 overflow-x-auto pb-4">
          <For each={states()}>{(state) => {
            const data = () => columns()[state.state];
            const canDrop = () => accepts(state.state);
            const isOver = () => drag()?.over === state.state;
            return (
              <div class="flex w-72 shrink-0 flex-col rounded-xl border bg-muted/30">
                <div class="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <span class={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium", STATE_COLORS[state.color] || STATE_COLORS.gray)}>
                    <span class="size-1.5 rounded-full bg-current" />
                    {state.state}
                  </span>
                  <span class="text-xs text-muted-foreground">{data()?.total ?? "…"}</span>
                </div>
                <div
                  data-kanban-state={canDrop() ? state.state : undefined}
                  class={cn(
                    "flex min-h-24 flex-1 flex-col gap-2 p-2 transition-colors",
                    canDrop() && "bg-primary/5",
                    canDrop() && isOver() && "rounded-b-xl bg-primary/15 ring-2 ring-inset ring-primary/40",
                    drag() && !canDrop() && "opacity-50",
                  )}
                >
                  <For each={data()?.rows || []}>{(row) => (
                    <CardView
                      row={row}
                      title={titleOf(row, titleFields())}
                      details={details(row)}
                      onPointerDown={(e) => press(row, e)}
                      class={cn("cursor-grab touch-none transition-shadow hover:shadow-md", drag()?.row?.name === row.name && "opacity-40")}
                    />
                  )}</For>
                  <Show when={!data()}>
                    <div class="flex justify-center py-4"><Loader2 class="size-5 animate-spin text-muted-foreground" /></div>
                  </Show>
                  <Show when={data() && data().rows.length < data().total}>
                    <Button variant="ghost" size="sm" onClick={() => load(state.state, (data()?.page || 1) + 1)} disabled={data().loading}>
                      {data().loading ? __("Loading…") : `${__("Show more")} (${data().total - data().rows.length})`}
                    </Button>
                  </Show>
                </div>
              </div>
            );
          }}</For>
        </div>
        <Show when={opened()}>
          <EntryModal initialPath={opened()} onClose={() => setOpened(null)} />
        </Show>
        <Show when={drag()}>
          {(d) => (
            <Portal>
              <div
                class="pointer-events-none fixed left-0 top-0 z-[200]"
                style={{ width: `${d().width}px`, transform: `translate(${d().x - d().offsetX}px, ${d().y - d().offsetY}px)` }}
              >
                <CardView row={d().row} title={titleOf(d().row, titleFields())} details={details(d().row)} class="cursor-grabbing shadow-lg" />
              </div>
            </Portal>
          )}
        </Show>
      </Show>
    </Show>
  );
}
