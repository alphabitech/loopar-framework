import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { Dynamic, Portal } from "@solidjs/web";
import loopar, { useRealtime } from "loopar";
import { ChevronRightIcon, ChevronsDownUpIcon, ChevronsUpDownIcon, CheckIcon, CornerLeftUpIcon, Loader2, PlusIcon } from "@@tools/icons";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@cn/components/ui/table";
import { cn } from "@cn/lib/utils";
import { EntryModal } from "@loopar/entry-modal-host";
import { useWorkspace } from "@workspace/workspace-context";
import { useViewOptions } from "@loopar/document";
import { usePersist } from "@services/persist-state";
import { canOn } from "@context/permissions";
import { useTable } from "@@table/table-context";
import { TableSearch } from "@@table/TableSearch";
import { ListFilters } from "@@table/ListFilters";
import { RowMenu } from "@@table/RowMenu";
import { recordLink } from "@@table/record-link";
import { titleFieldsOf } from "@@table/list-columns";
import { listFields, summableFields } from "@@table/list-fields";
import { queryOf } from "@@table/list-url";
import { resolveListColumns } from "@global/list-settings";
import { parseOptionLines } from "@global/select-options";
import { multipleValues } from "@global/element-definition";
import { REPORT_PARAMS } from "@global/list-report";
import { buildTree, canMoveUnder, withAncestors, flattenTree, branchTotals } from "@global/tree";
import { formatDate, formatDateTime, formatCurrency, formatNumber } from "@global/format";
import { __ } from "@global/i18n";
import { treeOf } from "./views";

/**
 * Tree view for entities that nest (global/tree.ts): the list's records as
 * an outline, each under the one its parent field names. The whole tree
 * loads at once (`{Entity}/tree`); branches fold, and what is folded is
 * remembered per user. Dropping a record on another hangs it from it (a
 * plain `update` of the parent field); a record never goes under itself or
 * under one below it. Numeric columns add up along the branch: a parent
 * shows its own value plus everything below. Records open in a modal: trees
 * are mostly short catalogs, edited without leaving the outline.
 *
 * With filters the tree keeps the records they match and the ones above
 * them (dimmed), so every match stays in its place.
 */

const ROOT = "__root__";
const INDENT = 20;
const truthy = (value?) => [1, "1", true, "true"].includes(value);
const blank = (value?) => value === null || value === undefined || value === "";

/** A cell as the list shows it: regional formats, option labels and linked titles. */
function cellOf(col?, row?) {
  const name = col.data.name;
  const value = row[name];
  if (["switch", "checkbox"].includes(col.element)) {
    return truthy(value)
      ? <CheckIcon class="mx-auto size-4 text-green-500" aria-label={__("Yes")} />
      : <span class="text-muted-foreground" aria-label={__("No")}>—</span>;
  }
  if (blank(value)) return "";
  if (col.element === "date") return formatDate(value, "short");
  if (col.element === "date_time") return formatDateTime(value, "short");
  if (["select", "radio_group"].includes(col.element) && typeof col.data.options === "string") {
    const labels = Object.fromEntries(parseOptionLines(col.data.options).map((o) => [o.value, o.label]));
    return truthy(col.data.multiple)
      ? multipleValues(value).map((v) => __(labels[v] ?? v)).join(", ")
      : __(labels[value] ?? value);
  }
  return String(row.__titles__?.[name] ?? value);
}

const amount = (value?, format?) => (format === "currency" ? formatCurrency(value) : formatNumber(value, { maximumFractionDigits: 2 }));

const DRAG_DISTANCE = 6;

type Drag = { row: any; x: number; y: number; over: string | null };
type TreeState = { loading: boolean; data: any; issue: string | null };

function RootDrop(props: { over: boolean }) {
  return (
    <Portal>
      <div
        data-tree-target={ROOT}
        class={cn(
          // Floats over the page: showing it must not push the rows being aimed at.
          "fixed inset-x-0 bottom-6 z-50 mx-auto flex w-fit items-center gap-2 rounded-full border border-dashed bg-popover px-5 py-3 text-sm text-muted-foreground shadow-lg transition-colors",
          props.over && "border-primary bg-primary text-primary-foreground",
        )}
      >
        <CornerLeftUpIcon class="size-4" />
        {__("Drop here to move it to the top level")}
      </div>
    </Portal>
  );
}

type RowProps = {
  node: any;
  row: any;
  title: string;
  columns: any[];
  totals: Record<string, number> | undefined;
  sums: Record<string, any>;
  dimmed: boolean;
  movable: boolean;
  accepts: boolean;
  dragging: boolean;
  isDragged: boolean;
  isOver: boolean;
  onPress: (e: PointerEvent) => void;
  onToggle: (name: string) => void;
  onAddChild: ((row: any) => void) | null;
  onOpen: ((row: any) => void) | null;
  Entity: any;
  portal: boolean;
  onDelete: (row: any) => void;
};

function Row(props: RowProps) {
  const showName = () => String(props.title).toLowerCase() !== String(props.row.name).toLowerCase();

  return (
    <TableRow
      data-tree-target={props.dragging && props.accepts ? props.row.name : undefined}
      class={cn(
        // A tree reads by its indentation: compact rows, no rules between them.
        "group border-0",
        props.isDragged && "opacity-40",
        props.dragging && !props.accepts && !props.isDragged && "opacity-50",
        props.dragging && props.accepts && props.isOver && "bg-primary/10 ring-2 ring-inset ring-primary/40",
      )}
    >
      <TableCell class="py-0">
        <div class="flex min-w-0 items-center gap-1" style={{ "padding-left": `${props.node.depth * INDENT}px` }}>
          <Show when={props.node.hasChildren} fallback={<span class="size-6 shrink-0" />}>
            <Button
              variant="ghost"
              class="size-6 shrink-0 p-0"
              onClick={() => props.onToggle(props.row.name)}
              aria-expanded={props.node.open ? "true" : "false"}
              aria-label={props.node.open ? __("Collapse") : __("Expand")}
            >
              <ChevronRightIcon class={cn("size-4 transition-transform", props.node.open && "rotate-90")} />
            </Button>
          </Show>
          <div
            onPointerDown={props.movable ? props.onPress : undefined}
            class={cn("flex min-w-0 flex-1 items-center", props.movable && "cursor-grab touch-none", props.dimmed && "opacity-60")}
          >
            <Link
              to={recordLink(props.Entity, props.row.name, props.row, { portal: props.portal })}
              renderOnRestrict={true}
              // Edits in place (modal); without it the link opens the record's page.
              onClick={props.onOpen ? () => props.onOpen(props.row) : undefined}
              class="flex h-auto min-w-0 flex-col items-start justify-center gap-0 p-0 leading-tight hover:underline"
            >
              <span class={cn("truncate text-foreground", props.node.hasChildren ? "font-semibold" : "font-medium")}>{props.title}</span>
              <Show when={showName()}><span class="truncate text-xs text-muted-foreground">{props.row.name}</span></Show>
            </Link>
          </div>
        </div>
      </TableCell>
      <For each={props.columns}>{(col) => {
        const name = col.data.name;
        const summed = () => props.sums[name];
        return (
          <Show
            when={summed()}
            fallback={
              <TableCell class={cn("max-w-64 truncate py-0 align-middle", col.numeric && "text-right tabular-nums", props.dimmed && "opacity-60")}>
                {cellOf(col, props.row)}
              </TableCell>
            }
          >
            {(() => {
              const own = Number(props.row[name]) || 0;
              const total = props.totals?.[name] ?? own;
              const rolled = props.node.hasChildren && total !== own;
              return (
                <TableCell
                  class={cn("py-0 text-right align-middle tabular-nums", props.node.hasChildren && "font-semibold", props.dimmed && "opacity-60")}
                  title={rolled ? __("Own: {0}", [amount(own, summed().format)]) : undefined}
                >
                  {props.node.hasChildren || !blank(props.row[name]) ? amount(total, summed().format) : ""}
                </TableCell>
              );
            })()}
          </Show>
        );
      }}</For>
      <TableCell class="w-24 py-0 pr-2 text-right align-middle">
        <div class="flex items-center justify-end">
          <Show when={props.onAddChild}>
            <Button
              variant="ghost"
              class="size-8 p-0 focus-visible:opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"
              onClick={() => props.onAddChild(props.row)}
              title={__("New under {0}", [props.title])}
              aria-label={__("New under {0}", [props.title])}
            >
              <PlusIcon />
            </Button>
          </Show>
          <RowMenu row={props.row} Entity={props.Entity} onDelete={props.onDelete} onEdit={props.onOpen} />
        </div>
      </TableCell>
    </TableRow>
  );
}

export function TreeView(props: { ctrl: any }) {
  const Document = () => props.ctrl.Document;
  const Entity = () => Document().Entity;
  const entity = () => Entity()?.name;
  const tree = () => treeOf(Document());
  const parent = () => tree()?.parent;
  const workspace = useWorkspace();
  const table = useTable();
  const options = useViewOptions();
  const portal = () => workspace.workspace === "portal";

  const [state, setState] = createSignal<TreeState>({ loading: true, data: null, issue: null }, { ownedWrite: true });
  const [tick, setTick] = createSignal(0, { ownedWrite: true });
  const [drag, setDrag] = createSignal<Drag | null>(null, { ownedWrite: true });
  const [opened, setOpened] = createSignal<string | null>(null, { ownedWrite: true });
  // Branches are open unless the user folded them.
  const [folded, setFolded] = usePersist<string[]>(() => `${entity()}_treeFolded`, []);

  // The list's filters live in the URL: the tree applies the same ones.
  const filters = createMemo(() => {
    const params = queryOf(workspace.pathname);
    ["page", "sort", "preloaded", "workspace", ...REPORT_PARAMS].forEach((key) => params.delete(key));
    return params.toString();
  });

  const reload = () => setTick((n) => n + 1);
  useRealtime(() => (entity() ? `${entity()}.changed` : null), reload);

  createEffect(
    () => [entity(), filters(), tick()] as const,
    ([name, query]) => {
      let alive = true;
      setState((s) => ({ ...s, loading: true }));
      loopar.call(name, "tree", { query: Object.fromEntries(new URLSearchParams(query)), freeze: false })
        .then((data) => alive && setState({ loading: false, data, issue: null }))
        .catch((e) => alive && setState({ loading: false, data: null, issue: e?.message || String(e) }));
      return () => { alive = false; };
    },
  );

  const titleFields = createMemo(() => titleFieldsOf(Entity()));
  const titleOf = (row: any) => titleFields().map((f) => row.__titles__?.[f] ?? row[f]).filter((v) => !blank(v)).join(" ") || row.name;

  // The list's columns (the user's order and hidden ones), without what the outline already says.
  const columns = createMemo(() => {
    const visible = resolveListColumns(table.baseColumns(), table.listSettings)
      .filter((col) => col.data?.name && !["name", parent(), ...titleFields()].includes(col.data.name));
    const kinds = Object.fromEntries(listFields(visible).map((f) => [f.name, f]));
    return visible.map((col) => ({ ...col, numeric: kinds[col.data.name]?.kind === "number" }));
  });

  const sums = createMemo(() => Object.fromEntries(summableFields(listFields(columns())).map((f) => [f.name, f])));

  const rows = () => state().data?.rows;
  const built = createMemo(() => buildTree(rows() || [], parent()));
  const matches = createMemo(() => (state().data?.matches ? new Set<string>(state().data.matches) : null));
  const visible = createMemo(() => (matches() ? withAncestors(built().byName, parent(), matches()) : null));
  const foldedSet = createMemo(() => new Set<string>(Array.isArray(folded()) ? folded() : []));

  const nodes = createMemo(() => {
    // A filtered tree shows every match: nothing stays folded.
    if (visible()) return flattenTree(built(), { visible: visible() });
    const expanded = new Set(Object.keys(built().children).filter((name) => !foldedSet().has(name)));
    return flattenTree(built(), { expanded });
  });

  // A `no_rollup` column already holds branch totals (the model computes them): shown as it is.
  const rollups = createMemo(() => Object.keys(sums()).filter((name) => !truthy(sums()[name].data?.no_rollup)));
  const totals = createMemo(() => branchTotals(built(), rollups(), visible()));

  const toggle = (name: string) => {
    const next = new Set(foldedSet());
    next.has(name) ? next.delete(name) : next.add(name);
    // Only records that still exist are worth remembering.
    setFolded([...next].filter((n) => built().byName[n]));
  };

  const canCreate = () => !Entity().read_only && canOn(entity(), "create");
  const movable = (row: any) => !!tree()?.editable && !Entity().read_only && !visible() && canOn(entity(), "update", row);

  const move = (row: any, target: string) => {
    const p = parent();
    const above = target === ROOT ? null : target;
    if ((row[p] || null) === above) return;
    // Shown at once; the server has the last word.
    setState((s) => (s.data ? { ...s, data: { ...s.data, rows: s.data.rows.map((r) => (r.name === row.name ? { ...r, [p]: above } : r)) } } : s));
    if (above && foldedSet().has(above)) setFolded([...foldedSet()].filter((n) => n !== above));
    loopar.call(entity(), "update", {
      query: { name: row.name },
      body: { [p]: above ?? "" },
      freeze: false,
      success: reload,
      error: reload,
    });
  };

  const accepts = (row: any) => {
    const d = drag();
    return !!d && canMoveUnder(built().children, d.row.name, row.name) && (d.row[parent()] || null) !== row.name;
  };

  // A row follows the pointer once it moved a few pixels; what is under the
  // pointer when it is let go is where it goes.
  // A drag in progress is dropped if the view goes away.
  let stopDrag: (() => void) | null = null;
  onCleanup(() => stopDrag?.());

  const press = (row: any, e: PointerEvent) => {
    if (e.button !== 0) return;
    const startX = e.clientX;
    const startY = e.clientY;
    let started = false;
    const targetAt = (x: number, y: number) =>
      (document.elementFromPoint(x, y)?.closest("[data-tree-target]") as HTMLElement | null)?.dataset.treeTarget ?? null;

    const onMove = (me: PointerEvent) => {
      if (!started && Math.hypot(me.clientX - startX, me.clientY - startY) < DRAG_DISTANCE) return;
      started = true;
      setDrag({ row, x: me.clientX, y: me.clientY, over: targetAt(me.clientX, me.clientY) });
    };
    const onUp = (ue: PointerEvent) => {
      cleanup();
      if (!started) return;
      // The click that ends a drag must not open the record.
      const swallow = (ce: MouseEvent) => { ce.preventDefault(); ce.stopPropagation(); };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
      const target = targetAt(ue.clientX, ue.clientY);
      setDrag(null);
      if (!target) return;
      if (target !== ROOT && !canMoveUnder(built().children, row.name, target)) return;
      move(row, target);
    };
    const onKey = (ke: KeyboardEvent) => {
      if (ke.key !== "Escape") return;
      cleanup();
      setDrag(null);
    };
    const cleanup = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("keydown", onKey);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("keydown", onKey);
    stopDrag = cleanup;
  };

  const closeModal = () => { setOpened(null); reload(); };
  const addChild = () => (canCreate()
    ? (row: any) => setOpened(`/desk/${entity()}/create?${new URLSearchParams({ [parent()]: row.name }).toString()}`)
    : null);

  // Records the user may edit open in a modal; the rest follow their link (view).
  const openRecord = (row: any) => (!portal() && !Entity().read_only && canOn(entity(), "update", row)
    ? (r: any) => setOpened(`/desk/${entity()}/update?name=${encodeURIComponent(r.name)}`)
    : null);

  const branches = createMemo(() => Object.keys(built().children).filter((name) => built().children[name].length));
  const allFolded = () => branches().length > 0 && branches().every((name) => foldedSet().has(name));
  const firstLabel = () => table.baseColumns().find((col) => col.data?.name === titleFields()[0])?.data?.label || "Name";

  return (
    <Show when={tree()}>
      <div class="flex flex-col gap-3">
        <div class="flex items-start gap-2">
          <div class="min-w-0 flex-1"><Show when={options.hasSearchForm ?? true}><TableSearch onChange={table.search} /></Show></div>
          <ListFilters />
          <Show when={!visible() && branches().length > 0}>
            <Button
              variant="secondary"
              class="px-2"
              onClick={() => setFolded(allFolded() ? [] : branches())}
              title={allFolded() ? __("Expand all") : __("Collapse all")}
            >
              <Dynamic component={allFolded() ? ChevronsUpDownIcon : ChevronsDownUpIcon} />
              <span class="lp-menu-label pl-1">{allFolded() ? __("Expand all") : __("Collapse all")}</span>
            </Button>
          </Show>
        </div>

        <Show when={state().data?.truncated}>
          <div class="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
            {__("This tree has more records than it can show ({0}). The rest is in the list view.", [formatNumber(rows().length)])}
          </div>
        </Show>

        <Show when={drag() && !blank(drag().row[parent()])}>
          <RootDrop over={drag()?.over === ROOT} />
        </Show>

        <Show
          when={!state().issue}
          fallback={<div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{state().issue}</div>}
        >
          <Show
            when={state().data}
            fallback={<div class="flex justify-center py-10"><Loader2 class="size-6 animate-spin text-muted-foreground" /></div>}
          >
            <Show
              when={nodes().length}
              fallback={
                <div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                  {matches() ? __("No records match these filters.") : __("No records yet.")}
                </div>
              }
            >
              <div class={cn("overflow-x-auto rounded-xl border", state().loading && "opacity-70")}>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{__(firstLabel())}</TableHead>
                      <For each={columns()}>{(col) => (
                        <TableHead class={cn((col.numeric || sums()[col.data.name]) && "text-right")}>
                          {__(col.data.label || col.data.name)}
                        </TableHead>
                      )}</For>
                      <TableHead class="w-24"><span class="sr-only">{__("Actions")}</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <For each={nodes()}>{(node) => {
                      const row = () => built().byName[node.name];
                      return (
                        <Row
                          node={node}
                          row={row()}
                          title={titleOf(row())}
                          columns={columns()}
                          sums={sums()}
                          totals={totals()[row().name]}
                          dimmed={!!matches() && !matches().has(row().name)}
                          movable={movable(row())}
                          dragging={!!drag()}
                          isDragged={drag()?.row?.name === row().name}
                          isOver={drag()?.over === row().name}
                          accepts={accepts(row())}
                          onPress={(e) => press(row(), e)}
                          onToggle={toggle}
                          onAddChild={addChild()}
                          onOpen={openRecord(row())}
                          Entity={Entity()}
                          portal={portal()}
                          onDelete={(r) => table.deleteRow(r, true)}
                        />
                      );
                    }}</For>
                  </TableBody>
                </Table>
              </div>
            </Show>
          </Show>
        </Show>

        <Show when={state().data && nodes().length > 0}>
          <p class="text-xs text-muted-foreground">
            {matches()
              ? __("{0} of {1} records match", [formatNumber(matches().size), formatNumber(rows().length)])
              : __("{0} records", [formatNumber(rows().length)])}
          </p>
        </Show>
      </div>

      <Show when={opened()}>
        <EntryModal initialPath={opened()} onClose={closeModal} onSaved={closeModal} />
      </Show>
      <Show when={drag()}>
        {(d) => (
          <Portal>
            <div
              class="pointer-events-none fixed left-0 top-0 z-[200] inline-flex max-w-xs cursor-grabbing items-center rounded-lg border bg-card px-3 py-1.5 text-sm font-medium shadow-lg"
              style={{ transform: `translate(${d().x + 12}px, ${d().y + 8}px)` }}
            >
              <span class="truncate">{titleOf(d().row)}</span>
            </div>
          </Portal>
        )}
      </Show>
    </Show>
  );
}
