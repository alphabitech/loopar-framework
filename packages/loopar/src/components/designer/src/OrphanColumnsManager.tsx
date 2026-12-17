import { createMemo, createSignal, For, onSettled, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import loopar from "loopar";
import {
  AlertTriangle,
  Trash2,
  Unlock,
  RefreshCw,
  Database,
  CheckCircle2,
  XCircle,
  Info,
  Clock,
  ShieldOff,
} from "@@tools/icons";
import { __ } from "@global/i18n";

const COLUMN_STATES = {
  ORPHAN: "orphan",
  RELEASED: "released",
};

const ACTIONS = {
  RELEASE: "release",
  DROP: "drop",
};


function relativeDate(iso?) {
  if (!iso) return "—";
  const diff = Date.now() - new Date(iso).getTime();
  const d    = Math.floor(diff / 86_400_000);
  if (d === 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

const BADGE = "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium";
const CODE = "rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs dark:bg-zinc-800";

function StatusBadge(props: { col: Record<string, any> }) {
  return (
    <Show
      when={props.col.state !== COLUMN_STATES.RELEASED}
      fallback={
        <span class={`${BADGE} border-amber-500/20 bg-amber-500/10 text-amber-600 dark:text-amber-400`}>
          <ShieldOff size={11} />
          {__("released")}
        </span>
      }
    >
      <Show
        when={props.col.nullable}
        fallback={
          <span class={`${BADGE} border-red-500/20 bg-red-500/10 text-red-600 dark:text-red-400`}>
            <XCircle size={11} />
            {__("NOT NULL")}
          </span>
        }
      >
        <span class={`${BADGE} border-green-500/20 bg-green-500/10 text-green-600 dark:text-green-400`}>
          <CheckCircle2 size={11} />
          {__("nullable")}
        </span>
      </Show>
    </Show>
  );
}

function TypeBadge(props: { type: string }) {
  return (
    <code class="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800">
      {props.type}
    </code>
  );
}

const confirmBody: Record<string, (col: Record<string, any>, doc: string) => JSX.Element> = {
  [ACTIONS.DROP]: (col, doc) => (
    <div class="flex items-start gap-3">
      <Trash2 size={36} class="shrink-0 text-red-500" />
      <p>
        <code class={CODE}>{col.name}</code> {__("will be permanently removed from")} <code class={CODE}>{doc}</code>.{" "}
        <strong class="text-red-500">{__("All data in this column will be lost")}</strong> {__("and this action cannot be undone.")}
      </p>
    </div>
  ),
  [ACTIONS.RELEASE]: (col) => (
    <div class="flex items-start gap-3">
      <Unlock size={36} class="shrink-0 text-amber-500" />
      <p>
        {__("Removes")} <code class={CODE}>NOT NULL</code>, <code class={CODE}>DEFAULT</code> {__("and")}{" "}
        <code class={CODE}>UNIQUE</code> {__("from")} <code class={CODE}>{col.name}</code>.{" "}
        {__("The column stays in the database and data is preserved.")}
      </p>
    </div>
  ),
};

function EmptyState() {
  return (
    <div class="flex flex-col items-center justify-center gap-3 py-16 text-zinc-400 dark:text-zinc-600">
      <Database size={32} stroke-width={1.25} />
      <p class="text-sm">{__("No orphan columns found")}</p>
    </div>
  );
}

function ColumnRow(props: { col: Record<string, any>; onAction: (action: string, col: Record<string, any>) => void }) {
  const col = () => props.col;
  return (
    <tr class={`group border-b border-zinc-100 transition-colors last:border-0 hover:bg-zinc-50 dark:border-zinc-800 dark:hover:bg-zinc-800/50 ${col().state !== COLUMN_STATES.ORPHAN ? "opacity-50" : ""}`}>
      <td class="py-3 pl-4 pr-3">
        <div class="flex items-center gap-2">
          <code class="font-mono text-xs font-medium text-zinc-800 dark:text-zinc-200">{col().name}</code>
          <Show when={col().default !== null && col().default !== undefined}>
            <span class="text-[10px] text-zinc-400 dark:text-zinc-600">{__("default:")} {String(col().default)}</span>
          </Show>
        </div>
      </td>
      <td class="px-3 py-3"><TypeBadge type={col().type} /></td>
      <td class="px-3 py-3"><StatusBadge col={col()} /></td>
      <td class="px-3 py-3">
        <span class="flex items-center gap-1.5 text-xs text-zinc-400 dark:text-zinc-600">
          <Clock size={11} />
          {relativeDate(col().detected_at)}
        </span>
      </td>
      <td class="py-3 pl-3 pr-4">
        <div class="flex items-center justify-end gap-1.5">
          <button
            disabled={col().state === COLUMN_STATES.RELEASED}
            title={__("Release constraints (NOT NULL, UNIQUE)")}
            onClick={() => props.onAction(ACTIONS.RELEASE, col())}
            class="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 px-2.5 py-1.5 text-xs text-amber-700 transition-colors hover:bg-amber-50 disabled:cursor-not-allowed disabled:opacity-30 dark:border-amber-900/60 dark:text-amber-400 dark:hover:bg-amber-900/20"
          >
            <Unlock size={12} />
            {__("Release")}
          </button>
          <button
            title={__("Drop column permanently from the table")}
            onClick={() => props.onAction(ACTIONS.DROP, col())}
            class="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-2.5 py-1.5 text-xs text-red-600 transition-colors hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-900/20"
          >
            <Trash2 size={12} />
            {__("Drop")}
          </button>
        </div>
      </td>
    </tr>
  );
}

const FILTERS = [
  { key: "all", label: "All" },
  { key: COLUMN_STATES.ORPHAN, label: "Active orphans" },
  { key: COLUMN_STATES.RELEASED, label: "Released" },
];

function FilterBar(props: { active: string; counts: Record<string, number>; onChange: (key: string) => void }) {
  return (
    <div class="flex flex-wrap items-center gap-1.5">
      <For each={FILTERS}>{(f) => {
        const count = () => (f.key === "all" ? Object.values(props.counts).reduce((a, b) => a + b, 0) : props.counts[f.key] || 0);
        const isActive = () => props.active === f.key;
        return (
          <button
            onClick={() => props.onChange(f.key)}
            class={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs transition-colors ${
              isActive()
                ? "border-transparent bg-zinc-900 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "border-zinc-200 text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
            }`}
          >
            {__(f.label)}
            <Show when={count() > 0}>
              <span class={`rounded-full px-1.5 py-0.5 text-[10px] ${isActive() ? "bg-white/20 dark:bg-black/20" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400"}`}>
                {count()}
              </span>
            </Show>
          </button>
        );
      }}</For>
    </div>
  );
}

/**
 * Columns still in an entity's table whose field was removed from its
 * structure: release their constraints or drop them.
 */
export function OrphanColumnsManager(props: { document?: string }) {
  const doc = () => props.document || "Document";
  const [cols, setCols] = createSignal<Record<string, any>[]>([], { ownedWrite: true });
  const [filter, setFilter] = createSignal("all", { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });

  const loadColumns = () => {
    setLoading(true);
    loopar.call("Entity", "orphanColumns", {
      query: { name: doc() },
      success: (c: any[]) => setCols(c.map((col, i) => ({ ...col, _id: i }))),
      always: () => setLoading(false),
      freeze: false,
    });
  };
  onSettled(loadColumns);

  const run = (action: string, col: Record<string, any>) => {
    const method = action === ACTIONS.RELEASE ? "releaseColumn" : "dropColumn";
    loopar.call("Entity", method, {
      query: { name: doc(), column: col.name },
      success: () => {
        if (action === ACTIONS.RELEASE) loopar.notify(`Constraints released on "${col.name}"`, "warn");
        else loopar.notify(`Column "${col.name}" dropped permanently`);
        loadColumns();
      },
    });
  };

  const handleAction = (action: string, col: Record<string, any>) => {
    loopar.confirm((() => confirmBody[action](col, doc())) as any, () => run(action, col));
  };

  const counts = createMemo(() => cols().reduce((acc, c) => {
    acc[c.state] = (acc[c.state] || 0) + 1;
    return acc;
  }, {} as Record<string, number>));

  const visible = () => (filter() === "all" ? cols() : cols().filter((c) => c.state === filter()));
  const hasBlockers = () => cols().some((c) => c.state === COLUMN_STATES.ORPHAN && !c.nullable);

  return (
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div class="flex items-center gap-2.5">
          <div class="rounded-lg bg-zinc-100 p-2 dark:bg-zinc-800">
            <Database size={16} class="text-zinc-500 dark:text-zinc-400" />
          </div>
          <div>
            <h2 class="text-sm font-medium text-zinc-900 dark:text-zinc-100">{__("Orphan columns")}</h2>
            <p class="mt-0.5 text-xs text-zinc-400 dark:text-zinc-500">
              <code class="font-mono">{doc()}</code> — {cols().length} {__("column")}{cols().length !== 1 ? "s" : ""} {__("removed from field structure")}
            </p>
          </div>
        </div>
        <button
          onClick={loadColumns}
          disabled={loading()}
          class="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs text-zinc-500 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
        >
          <RefreshCw size={12} class={loading() ? "animate-spin" : ""} />
          {__("Refresh")}
        </button>
      </div>

      <Show when={hasBlockers()}>
        <div class="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-red-700 dark:border-red-900/40 dark:bg-red-900/10 dark:text-red-400">
          <AlertTriangle size={14} class="mt-0.5 shrink-0" />
          <p class="text-xs leading-relaxed">
            {__("One or more orphan columns still carry")} <strong>{__("NOT NULL")}</strong> {__("constraints. New records are currently padded at runtime to avoid constraint errors. Use")} <strong>{__("Release")}</strong> {__("to fix the schema, or")} <strong>{__("Drop")}</strong> {__("to remove the column.")}
          </p>
        </div>
      </Show>

      <Show when={(counts()[COLUMN_STATES.RELEASED] || 0) > 0}>
        <div class="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-700 dark:border-amber-900/40 dark:bg-amber-900/10 dark:text-amber-400">
          <Info size={14} class="mt-0.5 shrink-0" />
          <p class="text-xs leading-relaxed">
            {__("Released columns have no constraints but still occupy space in the table. Drop them when you are confident the data is no longer needed.")}
          </p>
        </div>
      </Show>

      <Show when={cols().length > 0}>
        <FilterBar active={filter()} counts={counts()} onChange={setFilter} />
      </Show>

      <div class="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
        <Show when={visible().length} fallback={<EmptyState />}>
          <table class="w-full min-w-[640px] border-collapse text-left">
            <thead>
              <tr class="bg-zinc-50 dark:bg-zinc-800/60">
                <For each={["Column", "Type", "Status", "Detected", "Actions"]}>{(h) => (
                  <th class={`border-b border-zinc-200 px-3 py-2.5 text-[11px] font-medium uppercase tracking-wide text-zinc-400 first:pl-4 last:pr-4 dark:border-zinc-800 dark:text-zinc-500 ${h === "Actions" ? "text-right" : ""}`}>
                    {__(h)}
                  </th>
                )}</For>
              </tr>
            </thead>
            <tbody>
              <For each={visible()}>{(col) => <ColumnRow col={col} onAction={handleAction} />}</For>
            </tbody>
          </table>
        </Show>
      </div>

      <Show when={cols().length > 0}>
        <p class="text-[11px] leading-relaxed text-zinc-400 dark:text-zinc-600">
          {__("Orphan columns are detected automatically during")} <code class="font-mono">makeTable</code>
          {__(". Dropped columns cannot be recovered — ensure you have a database backup before dropping.")}{" "}
          {__("To bring a column back, add a field with the same name in the designer: the column and its data are reused.")}
        </p>
      </Show>
    </div>
  );
}
