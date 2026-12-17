import { createEffect, createMemo, createSignal, For, Match, onSettled, Show, Switch, untrack } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useDocument } from "@loopar/document";
import { PageLayout } from "@loopar/page";
import { loopar } from "loopar";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
import { ContextMenu, ContextMenuTrigger, ContextMenuContent, ContextMenuItem, ContextMenuSeparator } from "@cn/components/ui/context-menu";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@cn/components/ui/dialog";
import { cn } from "@cn/lib/utils";
import {
  DatabaseBackupIcon, DownloadIcon, UploadIcon, RotateCcwIcon, Trash2Icon, RefreshCwIcon, SettingsIcon,
  LockIcon, ServerIcon, CloudIcon, LoaderCircleIcon, TriangleAlertIcon, CheckCircle2Icon, LinkIcon,
  ListIcon, GitForkIcon, MapPinIcon, XIcon,
} from "@@tools/icons";
import { Pill, Panel, Empty, fmtDateTime, fieldClass } from "../../../../debug/ui/shared.tsx";
import { __ } from "loopar";

const call = (action?, query: Record<string, any> = {}, opts: Record<string, any> = {}) => loopar.call("Backups", action, { query, freeze: false, ...opts });

const KIND = {
  scheduled: { label: "Scheduled", tone: "info" },
  manual: { label: "Manual", tone: "primary" },
  "pre-update": { label: "Before update", tone: "warning" },
  "pre-restore": { label: "Before restore", tone: "warning" },
  "pre-migrate": { label: "Before migration", tone: "warning" },
  "pre-clear": { label: "Before clear data", tone: "warning" },
  uploaded: { label: "Uploaded", tone: "muted" },
};

const STEP = {
  starting: "Starting…", database: "Copying the database…", archive: "Packing files…", encrypt: "Encrypting…",
  upload: "Sending to the destination…", prune: "Applying retention…", verify: "Checking the backup…",
  safety: "Snapshot of the current state…", swap: "Replacing the site…", done: "Done",
};

/** A step's text: the known ones by name, a detailed one (`database: export 3/40 …`) as it comes. */
const stepText = (step?) => STEP[step] || (step ? `${STEP[String(step).split(":")[0]] || ""} ${String(step).includes(":") ? String(step).split(":").slice(1).join(":").trim() : step}`.trim() : "Working…");

/** How a backup's database was saved: native (the engine's dump) or Loopar's own format. */
function FormatPill(props: { db?: any }) {
  return (
    <Show when={props.db}>
      <Show
        when={props.db.format === "loopar"}
        fallback={
          <Pill tone="muted" title={`${__("Native")} ${props.db.dialect} ${__("dump: restores into")} ${props.db.dialect}${props.db.requires?.length ? ` — ${__("needs")} ${props.db.requires.join(", ")}` : ""}`}>
            {__("Native")} · {props.db.dialect}
          </Pill>
        }
      >
        <Pill tone="info" title={__("Loopar's format: restores into any engine, nothing to install")}>{__("Loopar")}</Pill>
      </Show>
    </Show>
  );
}

/** Why this backup can't be restored here (null: it can). */
function restoreBlocker(db?, here?) {
  if (!db || !here) return null;
  if (db.format === "loopar") {
    return here.dialect === "sqlite" ? __("A backup in Loopar's format restores into PostgreSQL, MySQL or MariaDB; this site uses SQLite.") : null;
  }
  if (db.dialect !== here.dialect) return `${__("Native")} ${db.dialect} ${__("backup: this site uses")} ${here.dialect}. ${__("Only a backup in Loopar's format restores across engines.")}`;
  const missing = (db.requires || []).filter((t) => /restore/.test(t) && here.tools?.[t] === false);
  return missing.length ? `${__("Restoring it needs")} ${missing.join(", ")}, ${__("not installed on this server.")}` : null;
}

const fmtSize = (n?) => {
  const b = Number(n) || 0;
  if (b >= 1024 ** 3) return `${(b / 1024 ** 3).toFixed(2)} GB`;
  if (b >= 1024 ** 2) return `${(b / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
};

const ROOT = "__root__";
const HERE = "__here__";
const LANE = 16;
const ROW = 36;
const laneX = (i?) => 10 + i * LANE;

/**
 * Lineage of the backups: each one under the one its state descends from
 * (its `parent`, see engine HEAD). Backups made before lineage was recorded
 * chain by date; every line that starts from nothing hangs from the tenant
 * (the root, like the VM in VMware), except uploaded archives, which come
 * from elsewhere. `lit` is the way from the root to "You are here".
 */
function buildLineage(rows?, head?) {
  const byFile = new Map(rows.map((r) => [r.file, r]));
  const asc = [...rows].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const parentOf = new Map<any, any>();
  let previous = null;
  for (const r of asc) {
    // `parent` undefined: made before lineage was recorded (chained by date); null: a root.
    let parent = r.parent !== undefined ? r.parent : (r.kind === "uploaded" ? null : previous);
    if (parent && !byFile.has(parent)) parent = null;
    if (!parent && r.kind !== "uploaded") parent = ROOT;
    parentOf.set(r.file, parent);
    if (r.kind !== "uploaded") previous = r.file;
  }
  const current = head && byFile.has(head) ? head : asc.filter((r) => r.kind !== "uploaded").at(-1)?.file ?? null;
  parentOf.set(HERE, current || ROOT);
  const lit = new Set<any>();
  for (let f = HERE; f; f = parentOf.get(f)) lit.add(f);
  return { byFile, parentOf, current, lit };
}

/**
 * Lane layout, VMware's snapshot tree drawn vertically (newest on top). The
 * lanes come from the history alone, so restoring never moves a backup:
 * - a backup's first child (the oldest) goes on in its lane: one line of history;
 * - a later child (made after going back to it) opens a lane to its right;
 * - lanes are reused where they're free, row by row.
 * Only "You are here" moves: on top, in the lane of the backup the site
 * comes from, or in a lane of its own when that backup already has children.
 */
function layoutLanes(rows?, lineage?): { nodes: Record<string, any>[]; width: number } {
  const { parentOf } = lineage;
  const desc = [...rows].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const nodes: Record<string, any>[] = [{ id: HERE }, ...desc.map((r) => ({ id: r.file, row: r })), { id: ROOT }];
  const rowOf = new Map(nodes.map((n, i) => [n.id, i]));

  // Children of each node, oldest first (rows are newest first, so walk them backwards).
  const children = new Map<any, any>();
  for (let i = nodes.length - 1; i >= 0; i--) {
    const { id } = nodes[i];
    if (id === HERE) continue;
    const p = parentOf.get(id);
    if (!p) continue;
    if (!children.has(p)) children.set(p, []);
    children.get(p).push(id);
  }
  const firstChild = (id?) => children.get(id)?.[0];

  // Chains: a start (the root, an upload, or a later child) and its line of first children.
  const starts = nodes.filter((n) => n.id !== HERE && (n.id === ROOT || !parentOf.get(n.id) || firstChild(parentOf.get(n.id)) !== n.id))
    .reverse(); // oldest first
  const laneOf = new Map<any, any>();
  const taken = []; // [{ lane, top, bottom }] in rows, inclusive
  const free = (lane?, top?, bottom?) => !taken.some((t) => t.lane === lane && !(t.bottom < top || bottom < t.top));
  for (const start of starts) {
    const chain = [start.id];
    for (let c = firstChild(start.id); c; c = firstChild(c)) chain.push(c);
    const parent = parentOf.get(start.id);
    const top = rowOf.get(chain.at(-1));
    const bottom = parent ? rowOf.get(parent) : rowOf.get(start.id);
    let lane = parent ? laneOf.get(parent) + 1 : 0;
    while (!free(lane, top, bottom)) lane++;
    for (const id of chain) laneOf.set(id, lane);
    taken.push({ lane, top, bottom });
  }

  // "You are here": on the current backup's line when it ends there, else a lane of its own.
  const at = parentOf.get(HERE);
  const atLane = laneOf.get(at) ?? 0;
  let hereLane = !children.has(at) && free(atLane, 0, rowOf.get(at) - 1) ? atLane : atLane + 1;
  while (hereLane !== atLane && !free(hereLane, 0, rowOf.get(at))) hereLane++;
  laneOf.set(HERE, hereLane);

  // What each row draws: the node, and the edges (child → parent) crossing it.
  const segments = nodes.map(() => []);
  for (const n of nodes) {
    const p = parentOf.get(n.id);
    if (!p) continue;
    const from = rowOf.get(n.id);
    const to = rowOf.get(p);
    const edge = { lane: laneOf.get(n.id), into: laneOf.get(p), lit: lineage.lit.has(n.id) };
    segments[from].push({ ...edge, part: "start" });
    for (let r = from + 1; r < to; r++) segments[r].push({ ...edge, part: "through" });
    segments[to].push({ ...edge, part: "end" });
  }
  const width = Math.max(...laneOf.values()) + 1;
  return { nodes: nodes.map((n, i) => ({ ...n, col: laneOf.get(n.id), segments: segments[i] })), width };
}

const edgeClass = (on?) => (on ? "stroke-primary/70" : "stroke-muted-foreground/35");

function LaneCell(props: { node: any; width: number; lit: Set<any>; current: any }) {
  const mid = ROW / 2;
  const xc = () => laneX(props.node.col);
  const on = () => props.lit.has(props.node.id);
  const path = (s: any) => {
    const x = laneX(s.lane);
    return s.part === "start" ? `M${x} ${mid}V${ROW}`
      : s.part === "through" ? `M${x} 0V${ROW}`
      : s.lane === s.into ? `M${x} 0V${mid}`
      : `M${x} 0C${x} ${mid} ${laneX(s.into)} ${mid * 0.35} ${laneX(s.into)} ${mid}`;
  };
  return (
    <svg width={laneX(props.width - 1) + 10} height={ROW} class="flex-shrink-0" aria-hidden="true">
      <For each={props.node.segments}>{(s: any) => <path d={path(s)} fill="none" stroke-width="2" class={edgeClass(s.lit)} />}</For>
      <Switch
        fallback={
          <circle cx={xc()} cy={mid} r="5" stroke-width="2" stroke-dasharray={props.node.row?.kind === "uploaded" ? "3 2" : undefined}
            class={props.node.id === props.current ? "fill-primary stroke-primary" : on() ? "fill-card stroke-primary" : "fill-card stroke-muted-foreground/50"} />
        }
      >
        <Match when={props.node.id === HERE}><circle cx={xc()} cy={mid} r="5" stroke-width="3" class="fill-card stroke-primary" /></Match>
        <Match when={props.node.id === ROOT}>
          <rect x={xc() - 6} y={mid - 6} width="12" height="12" rx="3" stroke-width="2" class={cn("fill-card", on() ? "stroke-primary" : "stroke-muted-foreground/50")} />
        </Match>
      </Switch>
    </svg>
  );
}

/** The backup a "Before restore" snapshot was taken for (the one restored right after it). */
const restoredAfter = (row?) => /^before restoring (\S+)$/.exec(row?.note || "")?.[1] ?? null;

function DetailItem(props: { label: string; children?: any }) {
  return (
    <div class="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2 py-1 text-xs">
      <span class="text-muted-foreground">{props.label}</span><span class="min-w-0">{props.children}</span>
    </div>
  );
}

function BackupDetail(props: { row: any; lineage: any; page: any; running: boolean; onSelect: (file: string) => void; onClose: () => void; onRestore: (row: any) => void; onRemove: (row: any) => void }) {
  const row = () => props.row;
  const blocked = () => restoreBlocker(row().database, props.page.database);
  const parentRow = () => {
    const parent = props.lineage.parentOf.get(row().file);
    return parent && parent !== ROOT ? props.lineage.byFile.get(parent) : null;
  };
  const restored = () => restoredAfter(row());
  const restoredRow = () => (restored() ? props.lineage.byFile.get(restored()) : null);
  const isCurrent = () => row().file === props.lineage.current;
  const Jump = (p: { to: any }) => (
    <button type="button" class="text-left text-primary hover:underline" onClick={() => props.onSelect(p.to.file)}>
      {fmtDateTime(p.to.date)} · {KIND[p.to.kind]?.label || p.to.kind}
    </button>
  );
  return (
    <div class="flex flex-col gap-3 p-4">
      <div>
        <div class="flex items-start justify-between gap-2">
          <div class="font-semibold">{fmtDateTime(row().date)}</div>
          <button type="button" class="-mr-1 -mt-1 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" title={__("Close")} onClick={() => props.onClose()}>
            <XIcon class="h-4 w-4" />
          </button>
        </div>
        <div class="mt-1 flex flex-wrap gap-1.5">
          <Pill tone={KIND[row().kind]?.tone}>{KIND[row().kind]?.label || row().kind}</Pill>
          <FormatPill db={row().database} />
          <Show when={isCurrent()}><Pill tone="success"><MapPinIcon class="h-3 w-3" />{__("You are here")}</Pill></Show>
        </div>
      </div>
      <div class="divide-y divide-border/60">
        <DetailItem label={__("File")}><span class="block truncate font-mono" title={row().file}>{row().file}</span></DetailItem>
        <DetailItem label={__("Size")}>{fmtSize(row().size)}</DetailItem>
        <DetailItem label={__("Stored")}>
          {[row().local && __("this server"), row().remote && props.page.settings?.destinationLabel].filter(Boolean).join(" · ")}
          <Show when={row().encrypted}><LockIcon class="ml-1 inline h-3 w-3 text-emerald-500" /></Show>
        </DetailItem>
        <Show when={row().framework}><DetailItem label={__("Loopar")}>{row().framework}</DetailItem></Show>
        <Show when={row().apps}>
          <DetailItem label={__("Apps")}>
            <For each={Object.entries(row().apps)}>{([a, v]) => <span class="block">{a} <span class="text-muted-foreground">{String(v)}</span></span>}</For>
          </DetailItem>
        </Show>
        <DetailItem label={__("Comes from")}>
          <Show when={parentRow()} fallback={<span class="text-muted-foreground">{row().kind === "uploaded" ? __("another server (uploaded)") : props.page.tenant}</span>}>
            <Jump to={parentRow()} />
          </Show>
        </DetailItem>
        <Show when={restoredRow()}><DetailItem label={__("Then restored")}><Jump to={restoredRow()} /></DetailItem></Show>
        <Show when={row().note && !restoredRow()}><DetailItem label={__("Note")}>{row().note}</DetailItem></Show>
      </div>
      <Show when={restored() && !props.lineage.lit.has(row().file)}>
        <p class="text-xs text-muted-foreground">{__("The state the site had before that restore. It was set aside, not lost: restoring this backup brings it back.")}</p>
      </Show>
      <Show when={props.page.isAdministrator}>
        <div class="flex flex-wrap gap-2">
          <Button size="sm" disabled={!!props.running || !!blocked() || isCurrent()} title={blocked() || (isCurrent() ? __("The site already comes from this backup") : "")} onClick={() => props.onRestore(row())}>
            <RotateCcwIcon class="mr-1 h-3.5 w-3.5" />{__("Restore")}
          </Button>
          <Show when={row().local}>
            <a href={`/api/Backups/download?file=${encodeURIComponent(row().file)}`} class="inline-flex h-8 items-center rounded-md border border-input px-3 text-xs hover:bg-accent">
              <DownloadIcon class="mr-1 h-3.5 w-3.5" />{__("Download")}
            </a>
          </Show>
          <Button size="sm" variant="outline" class="text-red-600 hover:bg-red-500/10" onClick={() => props.onRemove(row())}>
            <Trash2Icon class="mr-1 h-3.5 w-3.5" />{__("Delete")}
          </Button>
        </div>
      </Show>
      <Show when={blocked()}><p class="text-xs text-amber-600 dark:text-amber-400">{blocked()}</p></Show>
    </div>
  );
}

/**
 * The snapshot tree, VMware's snapshot manager drawn vertically: a lane graph
 * (newest on top) on the left, the selected backup's details and actions on
 * the right; right-click a backup for the same actions.
 */
function BackupTree(props: { rows: any[]; head?: string; page: any; running: boolean; onRestore: (row: any) => void; onRemove: (row: any) => void }) {
  const lineage = createMemo(() => buildLineage(props.rows, props.head));
  const layout = createMemo(() => layoutLanes(props.rows, lineage()));
  // The details sidebar: closed until a backup is picked; picking it again closes it.
  const [selected, setSelected] = createSignal<string | null>(null, { ownedWrite: true });
  const selectedRow = () => lineage().byFile.get(selected()) || null;
  const toggle = (file: string) => setSelected((s) => (s === file ? null : file));
  createEffect(
    () => !!selectedRow(),
    (open) => {
      if (!open) return;
      const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
      window.addEventListener("keydown", onKey);
      return () => window.removeEventListener("keydown", onKey);
    },
  );

  const Line = (p: { node: any }) => (
    <Switch
      fallback={
        <span class="flex min-w-0 items-center gap-2 text-sm" title={p.node.row.note || p.node.row.file}>
          <span class={cn("whitespace-nowrap", lineage().lit.has(p.node.row.file) ? "font-medium" : "text-muted-foreground")}>{fmtDateTime(p.node.row.date)}</span>
          <Pill tone={KIND[p.node.row.kind]?.tone}>{KIND[p.node.row.kind]?.label || p.node.row.kind}</Pill>
        </span>
      }
    >
      <Match when={p.node.id === HERE}>
        <button type="button" class="flex min-w-0 items-center gap-2 text-sm font-semibold text-primary" onClick={() => lineage().current && toggle(lineage().current)}>
          {__("You are here")}<span class="truncate text-xs font-normal text-muted-foreground">{__("the site's current state")}</span>
        </button>
      </Match>
      <Match when={p.node.id === ROOT}>
        <span class="flex min-w-0 items-center gap-2 text-sm">
          <ServerIcon class="h-3.5 w-3.5 text-muted-foreground" /><span class="font-medium">{props.page.tenant}</span>
          <Show when={props.page.database?.dialect}><Pill tone="muted">{props.page.database.dialect}</Pill></Show>
        </span>
      </Match>
    </Switch>
  );

  const Content = (p: { node: any }) => (
    <div
      class={cn("flex items-center gap-1 px-3", p.node.row && "cursor-pointer hover:bg-accent/50", p.node.id === selected() && "bg-accent")}
      style={{ height: `${ROW}px` }}
      onClick={() => { if (p.node.row) toggle(p.node.id); }}
    >
      <LaneCell node={p.node} width={layout().width} lit={lineage().lit} current={lineage().current} />
      <Line node={p.node} />
    </div>
  );

  return (
    <div class={cn("grid", selectedRow() && "lg:grid-cols-[minmax(0,1fr)_20rem]")}>
      <ul class="min-w-0 overflow-x-auto py-2">
        <For each={layout().nodes}>{(node: any) => (
          <li>
            <Show when={node.row && props.page.isAdministrator} fallback={<Content node={node} />}>
              <ContextMenu>
                <ContextMenuTrigger><Content node={node} /></ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem disabled={!!props.running || !!restoreBlocker(node.row.database, props.page.database) || node.id === lineage().current} onSelect={() => props.onRestore(node.row)}>
                    <RotateCcwIcon class="mr-2 h-4 w-4" />{__("Restore")}
                  </ContextMenuItem>
                  <Show when={node.row.local}>
                    <ContextMenuItem onSelect={() => { window.location.href = `/api/Backups/download?file=${encodeURIComponent(node.row.file)}`; }}>
                      <DownloadIcon class="mr-2 h-4 w-4" />{__("Download")}
                    </ContextMenuItem>
                  </Show>
                  <ContextMenuSeparator />
                  <ContextMenuItem class="text-red-600 focus:text-red-600" onSelect={() => props.onRemove(node.row)}>
                    <Trash2Icon class="mr-2 h-4 w-4" />{__("Delete")}
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </Show>
          </li>
        )}</For>
      </ul>
      <Show when={selectedRow()}>
        {/* A sidebar: beside the tree on wide screens, a drawer over the page on narrow ones. */}
        <aside class="fixed inset-y-0 right-0 z-40 w-80 max-w-[90vw] overflow-y-auto border-l border-border bg-card shadow-xl lg:static lg:z-auto lg:w-auto lg:max-w-none lg:overflow-visible lg:shadow-none">
          <div class="lg:sticky lg:top-16">
            <BackupDetail row={selectedRow()} lineage={lineage()} page={props.page} running={props.running}
              onSelect={setSelected} onClose={() => setSelected(null)} onRestore={props.onRestore} onRemove={props.onRemove} />
          </div>
        </aside>
      </Show>
    </div>
  );
}

/** Restore confirmation: what happens, passphrase when needed, type the site name. */
function RestoreDialog(props: { row: any; page: any; onClose: () => void; onStarted: (job: any) => void }) {
  const [confirm, setConfirm] = createSignal("", { ownedWrite: true });
  const [passphrase, setPassphrase] = createSignal("", { ownedWrite: true });
  const [busy, setBusy] = createSignal(false, { ownedWrite: true });
  const needsPassphrase = () => props.row.encrypted && (!props.page.settings.passphraseSet || props.row.kind === "uploaded");

  const start = async () => {
    setBusy(true);
    try {
      const r = await call("restore", {}, { body: { file: props.row.file, confirm: confirm(), ...(passphrase() ? { passphrase: passphrase() } : {}) } });
      props.onStarted(r.job);
    } catch { /* toast shown */ }
    setBusy(false);
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) props.onClose(); }}>
      <DialogContent class="max-w-lg">
        <DialogHeader>
          <DialogTitle class="flex items-center gap-2"><RotateCcwIcon class="h-5 w-5" />{__("Restore this backup?")}</DialogTitle>
          <DialogDescription>
            <span class="font-mono text-xs">{props.row.file}</span>
          </DialogDescription>
        </DialogHeader>
        <div class="space-y-3 text-sm">
          <div class="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed">
            {__("The data, files and settings of")} <strong>{props.page.tenant}</strong> {__("will be replaced by the ones in this backup (from")} {fmtDateTime(props.row.date)}{__("). A snapshot of the current state is taken first, so you can go back. The site is unavailable for a moment and everyone may need to sign in again.")}
          </div>
          <Show when={needsPassphrase()}>
            <label class="block text-xs">
              <span class="mb-1 block font-medium">{__("Backup passphrase")}</span>
              <input type="password" class={cn(fieldClass, "w-full")} value={passphrase()} onInput={(e) => setPassphrase(e.currentTarget.value)} />
            </label>
          </Show>
          <label class="block text-xs">
            <span class="mb-1 block font-medium">{__("Type")} <span class="font-mono">{props.page.tenant}</span> {__("to confirm")}</span>
            <input class={cn(fieldClass, "w-full")} value={confirm()} onInput={(e) => setConfirm(e.currentTarget.value)} autofocus />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => props.onClose()}>{__("Cancel")}</Button>
          <Button variant="destructive" disabled={busy() || confirm().trim() !== props.page.tenant || (needsPassphrase() && !passphrase())} onClick={start}>
            <Show when={busy()} fallback={<RotateCcwIcon class="mr-1 h-4 w-4" />}><LoaderCircleIcon class="mr-1 h-4 w-4 animate-spin" /></Show>{__("Restore")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Full-screen while a restore runs: the site answers 503 until it re-opens, then the page reloads. */
function RestoreOverlay(props: { job: any }) {
  const failed = () => props.job?.finishedAt && props.job.ok === false;
  return (
    <div class="fixed inset-0 z-50 flex items-center justify-center bg-background/90 backdrop-blur-sm">
      <div class="max-w-md space-y-3 rounded-xl border border-border bg-card p-6 text-center shadow-xl">
        <Show when={failed()} fallback={<LoaderCircleIcon class="mx-auto h-10 w-10 animate-spin text-primary" />}>
          <TriangleAlertIcon class="mx-auto h-10 w-10 text-red-500" />
        </Show>
        <div class="text-lg font-semibold">{failed() ? "The restore failed" : "Restoring the backup…"}</div>
        <div class="text-sm text-muted-foreground">
          <Show when={failed()} fallback={<>{stepText(props.job?.step)} {__("Don't close this tab: the page reloads by itself when the site is back.")}</>}>
            {__("Nothing was changed.")} <span class="block pt-2 font-mono text-xs text-red-600 dark:text-red-400">{props.job.error}</span>
          </Show>
        </div>
        <Show when={failed()}><Button variant="outline" onClick={() => window.location.reload()}>{__("Close")}</Button></Show>
      </div>
    </div>
  );
}

const VIEWS: [string, any, () => string][] = [["list", ListIcon, () => __("List")], ["tree", GitForkIcon, () => __("Tree")]];

function Backups(props: { data: any }) {
  const [page, setPage] = createSignal<any>(untrack(() => props.data) || {}, { ownedWrite: true });
  const [loading, setLoading] = createSignal(false, { ownedWrite: true });
  const [job, setJob] = createSignal<any>(untrack(() => props.data?.job) || null, { ownedWrite: true });
  const [restoreRow, setRestoreRow] = createSignal<any>(null, { ownedWrite: true });
  // List or the snapshot tree; remembered by the browser (read after mount: SSR renders the tree).
  const [view, setView] = createSignal("tree", { ownedWrite: true });
  const pickView = (v: string) => { setView(v); try { localStorage.setItem("loopar-backups-view", v); } catch { /* private mode */ } };
  const [restoring, setRestoring] = createSignal(untrack(() => !!props.data?.restoring), { ownedWrite: true });
  const [notice, setNotice] = createSignal<{ tone: string; text: string } | null>(null, { ownedWrite: true });
  let fileInput!: HTMLInputElement;
  const s = (): Record<string, any> => page()?.settings || {};

  const reload = async () => {
    setLoading(true);
    try { const r = await call("list", {}, { notifyError: false }); setPage(() => r.page); setJob(() => r.page.job); } catch { /* keep */ }
    setLoading(false);
  };

  onSettled(() => {
    try { const v = localStorage.getItem("loopar-backups-view"); if (v) setView(v); } catch { /* private mode */ }
    // First paint lists this server only; the destination comes right after.
    reload();
    const p = new URLSearchParams(window.location.search).get("gdrive");
    if (p === "connected") setNotice({ tone: "success", text: "Google Drive connected." });
    if (p === "denied") setNotice({ tone: "warning", text: "Google Drive access was not granted." });
  });

  // A running job is followed until it finishes (a restore: until the site answers again).
  createEffect(
    () => ({ active: (job() && !job().finishedAt) || restoring(), id: job()?.id, restoring: restoring() }),
    ({ active, restoring: isRestoring }) => {
      if (!active) return;
      const t = setInterval(async () => {
        try {
          const r = await call("status", {}, { notifyError: false });
          setJob(() => r.job);
          if (isRestoring && r.job?.type === "restore" && r.job.finishedAt) {
            if (r.job.ok) window.location.reload();
            clearInterval(t);
          } else if (r.job?.finishedAt && !isRestoring) {
            clearInterval(t);
            reload();
          }
        } catch { /* 503 while the site is being restored: keep waiting */ }
      }, 2000);
      return () => clearInterval(t);
    },
  );

  const backupNow = async () => {
    try { const r = await call("backupNow"); setJob(() => r.job); } catch { /* toast */ }
  };

  const upload = async (file?: File) => {
    if (!file) return;
    const body = new FormData();
    body.append("archive", file);
    try {
      const r = await call("upload", {}, { body });
      setNotice({ tone: "success", text: `Uploaded as ${r.uploaded}.` });
      reload();
    } catch { /* toast */ }
    if (fileInput) fileInput.value = "";
  };

  const remove = async (row: any) => {
    const where = row.local && row.remote ? "both" : row.local ? "local" : "remote";
    if (!window.confirm(`Delete ${row.file}${where === "both" ? " from this server and the destination" : ""}?`)) return;
    try { await call("remove", {}, { body: { file: row.file, where } }); reload(); } catch { /* toast */ }
  };

  const connectDrive = async () => {
    try { const r = await call("gdriveConnect"); window.location.href = r.url; } catch { /* toast */ }
  };

  const running = () => !!(job() && !job().finishedAt);
  const missingTools = () => Object.entries(page().database?.tools || {}).filter(([, ok]) => !ok).map(([t]) => t).join(", ");

  return (
    <div class="flex flex-col gap-4 p-1">
      <Show when={restoring()}><RestoreOverlay job={job()} /></Show>
      <Show when={restoreRow()}>
        {(row) => (
          <RestoreDialog
            row={row()}
            page={page()}
            onClose={() => setRestoreRow(null)}
            onStarted={(j) => { setRestoreRow(null); setJob(() => j); setRestoring(true); }}
          />
        )}
      </Show>

      <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex items-center gap-3">
          <DatabaseBackupIcon class="h-6 w-6 text-primary" />
          <div>
            <h1 class="text-xl font-bold text-foreground">{__("Backups")}</h1>
            <div class="mt-0.5 flex flex-wrap gap-1.5">
              <Pill tone={s().enabled ? "success" : "muted"}>{s().schedule}</Pill>
              <Pill tone={s().destination === "local" ? "muted" : "info"}>{s().destinationLabel}</Pill>
              <Pill tone={s().encrypt && s().passphraseSet ? "success" : "warning"}><LockIcon class="h-3 w-3" />{s().encrypt && s().passphraseSet ? "encrypted" : "not encrypted"}</Pill>
              <Pill>{__("keeps")} {s().retention?.daily}d · {s().retention?.weekly}w · {s().retention?.monthly}m</Pill>
            </div>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={running()} onClick={backupNow}>
            <Show when={running() && job().type === "backup"} fallback={<DatabaseBackupIcon class="mr-1 h-3.5 w-3.5" />}><LoaderCircleIcon class="mr-1 h-3.5 w-3.5 animate-spin" /></Show>{__("Back up now")}
          </Button>
          <Show when={page().isAdministrator}>
            <input ref={fileInput} type="file" accept=".gz,.enc" class="hidden" onChange={(e) => upload(e.currentTarget.files?.[0])} />
            <Button size="sm" variant="outline" onClick={() => fileInput?.click()} title={__("An archive made on another server, or downloaded earlier (up to 50 MB here; larger ones, or MySQL/PostgreSQL archives from elsewhere, with `bun run backup restore`)")}><UploadIcon class="mr-1 h-3.5 w-3.5" />{__("Upload")}</Button>
          </Show>
          <Link to="/desk/Backup Settings/update" variant="outline" class="inline-flex h-9 items-center rounded-md border border-input px-3 text-sm hover:bg-accent"><SettingsIcon class="mr-1 h-3.5 w-3.5" />{__("Settings")}</Link>
          <Button size="sm" variant="outline" onClick={reload}><RefreshCwIcon class={cn("mr-1 h-3.5 w-3.5", loading() && "animate-spin")} />{__("Refresh")}</Button>
        </div>
      </header>

      <Show when={notice()}>
        <div class={cn("rounded-lg border p-3 text-sm", notice().tone === "success" ? "border-emerald-500/30 bg-emerald-500/10" : "border-amber-500/30 bg-amber-500/10")}>{notice().text}</div>
      </Show>
      <Show when={s().destination !== "local" && s().encrypt && !s().passphraseSet}>
        <div class="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
          {__("Backups can't be sent to")} {s().destinationLabel} {__("until an encryption passphrase is set in")} <Link to="/desk/Backup Settings/update" class="underline">{__("Backup Settings")}</Link>.
        </div>
      </Show>
      <Show when={s().gdrive && !s().gdrive.connected}>
        <div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-sky-500/30 bg-sky-500/10 p-3 text-sm">
          <span>
            <Show when={s().gdrive.configured} fallback={__("Google Drive needs an OAuth client ID and secret in Backup Settings.")}>
              {__("Google Drive is the destination but it isn't connected yet. Add")} <code class="rounded bg-background px-1 text-xs">{`${typeof window !== "undefined" ? window.location.origin : ""}/desk/Backups/gdriveCallback`}</code> {__("as an authorized redirect URI of the OAuth client.")}
            </Show>
          </span>
          <Show when={s().gdrive.configured && page().isAdministrator}><Button size="sm" onClick={connectDrive}><LinkIcon class="mr-1 h-3.5 w-3.5" />{__("Connect Google Drive")}</Button></Show>
        </div>
      </Show>
      <Show when={s().gdrive?.connected}><div class="text-xs text-muted-foreground">{__("Google Drive:")} {s().gdrive.account || "connected"}</div></Show>
      <Show when={page().remoteError}>
        <div class="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm">
          <strong>{s().destinationLabel}:</strong> {page().remoteError}
        </div>
      </Show>

      <Show when={job() && !restoring()}>
        <div class={cn("flex items-center gap-2 rounded-lg border p-3 text-sm",
          !job().finishedAt ? "border-sky-500/30 bg-sky-500/10" : job().ok ? "border-emerald-500/30 bg-emerald-500/10" : "border-red-500/30 bg-red-500/10")}>
          <Switch fallback={<TriangleAlertIcon class="h-4 w-4 text-red-500" />}>
            <Match when={!job().finishedAt}><LoaderCircleIcon class="h-4 w-4 animate-spin" /></Match>
            <Match when={job().ok}><CheckCircle2Icon class="h-4 w-4 text-emerald-500" /></Match>
          </Switch>
          <span>
            {!job().finishedAt ? stepText(job().step)
              : job().ok ? (job().type === "backup" ? `Backup created: ${job().result?.file}${job().result?.remote?.ok === false ? ` — not copied to the destination: ${job().result.remote.error}` : ""}` : "Done")
              : `The ${job().type} failed: ${job().error}`}
          </span>
        </div>
      </Show>

      <Panel
        title={`Backups of ${page().tenant} · ${page().rows?.length ?? 0}`}
        bodyClass="p-0"
        actions={(
          <div class="flex rounded-md border border-border p-0.5">
            <For each={VIEWS}>{([v, Icon, label]) => (
              <button type="button" onClick={() => pickView(v)}
                class={cn("flex items-center gap-1 rounded px-2 py-1 text-xs", view() === v ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}>
                <Dynamic component={Icon} class="h-3.5 w-3.5" />{label()}
              </button>
            )}</For>
          </div>
        )}
      >
        <Show when={page().rows?.length} fallback={<Empty>{__("No backups yet. \"Back up now\" makes the first one.")}</Empty>}>
          <Show
            when={view() === "tree"}
            fallback={
              <div class="overflow-auto">
                <table class="w-full table-fixed text-sm">
                  <colgroup>
                    <col class="w-48" /><col class="w-32" /><col class="w-24" /><col /><col class="w-44" />
                  </colgroup>
                  <thead class="text-left text-xs text-muted-foreground">
                    <tr class="border-b border-border">
                      <th class="px-4 py-2 font-medium">{__("Date")}</th>
                      <th class="px-2 py-2 font-medium">{__("Type")}</th>
                      <th class="px-2 py-2 text-right font-medium">{__("Size")}</th>
                      <th class="px-3 py-2 font-medium">{__("Stored")}</th>
                      <th class="px-4 py-2 text-right font-medium" />
                    </tr>
                  </thead>
                  <tbody>
                    <For each={page().rows}>{(r: any) => {
                      const blocked = () => restoreBlocker(r.database, page().database);
                      return (
                        <tr class="border-b border-border/60 hover:bg-accent/40">
                          <td class="px-4 py-2">
                            <div class="font-medium">{fmtDateTime(r.date)}</div>
                            <div class="truncate font-mono text-[11px] text-muted-foreground" title={r.file}>{r.note || r.file}</div>
                          </td>
                          <td class="px-2 py-2"><Pill tone={KIND[r.kind]?.tone}>{KIND[r.kind]?.label || r.kind}</Pill></td>
                          <td class="px-2 py-2 text-right font-mono text-xs">{fmtSize(r.size)}</td>
                          <td class="px-3 py-2">
                            <span class="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                              <Show when={r.local}><span class="inline-flex items-center gap-1"><ServerIcon class="h-3.5 w-3.5" />{__("this server")}</span></Show>
                              <Show when={r.remote}><span class="inline-flex items-center gap-1"><CloudIcon class="h-3.5 w-3.5" />{s().destinationLabel}</span></Show>
                              <FormatPill db={r.database} />
                              <Show when={r.encrypted}><span title={__("Encrypted")}><LockIcon class="h-3.5 w-3.5 text-emerald-500" /></span></Show>
                              <Show when={r.apps}><span class="truncate" title={Object.entries(r.apps).map(([a, v]) => `${a} ${v}`).join("\n")}>· {Object.keys(r.apps).length} {__("apps")}</span></Show>
                            </span>
                          </td>
                          <td class="px-4 py-2">
                            <div class="flex justify-end gap-1">
                              <Show when={page().isAdministrator}>
                                <a href={`/api/Backups/download?file=${encodeURIComponent(r.file)}`} class="rounded p-1.5 hover:bg-accent" title={__("Download")}><DownloadIcon class="h-4 w-4" /></a>
                                <button type="button" class="rounded p-1.5 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-40"
                                  title={blocked() || __("Restore")} disabled={running() || !!blocked()} onClick={() => setRestoreRow(() => r)}>
                                  <RotateCcwIcon class="h-4 w-4" />
                                </button>
                                <button type="button" class="rounded p-1.5 text-red-600 hover:bg-red-500/10" title={__("Delete")} onClick={() => remove(r)}><Trash2Icon class="h-4 w-4" /></button>
                              </Show>
                            </div>
                          </td>
                        </tr>
                      );
                    }}</For>
                  </tbody>
                </table>
              </div>
            }
          >
            <BackupTree rows={page().rows} head={page().head} page={page()} running={running()} onRestore={(r) => setRestoreRow(() => r)} onRemove={remove} />
          </Show>
        </Show>
      </Panel>
      <p class="text-xs text-muted-foreground">
        {__("Kept on this server under")} <code>backups/{page().tenant}/</code>{s().destination !== "local" ? ` and copied to ${s().destinationLabel}` : ""}{__(". A snapshot is taken automatically before installing, updating or uninstalling an app and before every restore. From a terminal:")} <code>bun run backup</code>.
        <Show when={page().database}>
          <span class="mt-1 block">
            <Switch fallback={`${__("New backups use Loopar's format:")} ${missingTools()} ${__("is not installed on this server, so the native dump isn't available. Loopar's format restores into any engine.")}`}>
              <Match when={page().database.chosen === "native" && Object.values(page().database.tools || {}).some((ok) => !ok)}>
                <span class="text-red-500">{`${__("Backup Settings asks for the native dump, but")} ${missingTools()} ${__("is not installed on this server: backups will fail (snapshots before updates use Loopar's format).")}`}</span>
              </Match>
              <Match when={page().database.nextFormat === "native"}>{`${__("New backups use the native")} ${page().database.dialect} ${__("dump.")}`}</Match>
              <Match when={page().database.dialect === "sqlite"}>{__("New backups use Loopar's format.")}</Match>
            </Switch>
          </span>
        </Show>
      </p>
    </div>
  );
}

export default function BackupsPage() {
  const document = useDocument();
  return (
    <PageLayout>
      <Backups data={document.Document?.data} />
    </PageLayout>
  );
}
