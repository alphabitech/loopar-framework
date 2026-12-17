import loopar, { __ } from "loopar";
import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { cn } from "@cn/lib/utils";
import { DynamicIcon } from "@icon";
import { FolderDownIcon, Trash2Icon } from "@@tools/icons";

/**
 * Dependency graph of the apps on this server, from each app's `requires`
 * (installer.json). Layered layout: an app sits one column to the right of
 * the deepest app it requires; edges are SVG curves measured from the DOM.
 * Hover or click an app to follow its chain (what it needs, what needs it).
 * Apps with no relations at all are listed apart.
 */

/** Nodes, edges, columns and the apps without relations. */
export function buildGraph(apps = []) {
  // Every app depends on the framework, said or not: an app with no other
  // requirement hangs from it; one that requires other apps reaches it
  // through them (no extra edge).
  const framework = apps.find((a) => a.is_framework)?.name;
  const requiresOf = (a?) => {
    if (a.is_framework) return [];
    const own = (a.requires || []).filter((r) => r !== framework);
    return own.length || !framework ? own : [framework];
  };
  const byName = new Map(apps.map((a) => [a.name, { ...a, requires: requiresOf(a) }]));

  // A requirement that isn't on this server still gets a node: it blocks installs.
  for (const app of [...byName.values()]) {
    for (const r of app.requires) {
      if (!byName.has(r)) byName.set(r, { name: r, requires: [], missing: true });
    }
  }

  const edges = [];
  for (const node of byName.values()) {
    for (const r of node.requires) edges.push({ from: r, to: node.name });
  }

  const related = new Set(edges.flatMap((e) => [e.from, e.to]));

  // Depth = longest chain of requirements (a cycle is cut where it closes).
  const depth = new Map<any, any>();
  const visiting = new Set<any>();
  const depthOf = (name?) => {
    if (depth.has(name)) return depth.get(name);
    if (visiting.has(name)) return 0;
    visiting.add(name);
    const reqs = byName.get(name)?.requires || [];
    const d = reqs.length ? 1 + Math.max(...reqs.map(depthOf)) : 0;
    visiting.delete(name);
    depth.set(name, d);
    return d;
  };

  const columns = [];
  for (const name of related) {
    const d = depthOf(name);
    (columns[d] ||= []).push(name);
  }

  // Order each column by where its requirements sit (fewer crossings);
  // the first column by how many apps depend on it.
  const dependents = (name?) => edges.filter((e) => e.from === name).length;
  const position = new Map<any, any>();
  columns.forEach((col, i) => {
    if (i === 0) {
      col.sort((a, b) => dependents(b) - dependents(a) || a.localeCompare(b));
    } else {
      const center = (name?) => {
        const ps = (byName.get(name)?.requires || []).map((r) => position.get(r)).filter((p) => p != null);
        return ps.length ? ps.reduce((s, p) => s + p, 0) / ps.length : Infinity;
      };
      col.sort((a, b) => center(a) - center(b) || a.localeCompare(b));
    }
    col.forEach((name, idx) => position.set(name, idx));
  });

  const standalone = [...byName.values()].filter((n) => !related.has(n.name)).map((n) => n.name).sort();

  return { byName, edges, columns: columns.filter(Boolean), standalone };
}

/** Everything `name` needs and everything that needs it. */
function chainOf(name?, edges?) {
  const chain = new Set([name]);
  const walk = (current?, next?) => {
    for (const e of edges) {
      const [a, b] = next === "up" ? [e.to, e.from] : [e.from, e.to];
      if (a === current && !chain.has(b)) {
        chain.add(b);
        walk(b, next);
      }
    }
  };
  walk(name, "up");
  walk(name, "down");
  return chain;
}

/** What the node offers: install what's missing here, uninstall what's installed. */
function nodeAction(node?) {
  if (node.is_framework || node.missing || node.folder_mismatch) return null;
  if (node.installed) return { verb: "uninstall", label: __("Uninstall"), Icon: Trash2Icon, danger: true };
  if (!node.template_locked) return { verb: "install", label: __("Install"), Icon: FolderDownIcon };
  return null;
}

function AppNode(props: { node: any; registerRef: (name: string, el: HTMLElement | null) => void; dimmed: boolean; active: boolean; onHover: (name: string | null) => void; onToggle: (name: string) => void; onAction?: (name: string, verb: string) => void }) {
  const node = () => props.node;
  const color = () => (node().missing ? undefined : loopar.bgColor(node().name));
  const act = () => props.onAction && nodeAction(node());
  return (
    // A div, not a button: it holds the action button.
    <div
      role="button"
      tabindex={0}
      ref={(el) => props.registerRef(node().name, el)}
      onMouseEnter={() => props.onHover(node().name)}
      onMouseLeave={() => props.onHover(null)}
      onFocus={() => props.onHover(node().name)}
      onBlur={() => props.onHover(null)}
      onClick={() => props.onToggle(node().name)}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); props.onToggle(node().name); } }}
      title={node().description || node().name}
      class={cn(
        "group/node relative z-10 flex w-60 cursor-pointer items-center gap-2.5 rounded-lg border bg-card px-3 py-2 text-left shadow-sm outline-none transition-[opacity,border-color,box-shadow] focus-visible:ring-2 focus-visible:ring-ring",
        node().missing && "border-dashed border-red-500/60",
        props.active && "border-primary shadow-md ring-1 ring-primary/40",
        props.dimmed && "opacity-35"
      )}
    >
      <span
        class={cn("flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-white", node().missing && "bg-red-500/15 text-red-500")}
        style={color() ? { "background-color": color() } : undefined}
      >
        <Show when={node().icon} fallback={<span class="text-xs font-semibold">{loopar.utils.avatar(node().name)}</span>}>
          <DynamicIcon icon={{ value: node().icon }} class="h-4 w-4" />
        </Show>
      </span>
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm font-medium">{node().name}</span>
        <span class="block truncate text-[11px] text-muted-foreground">
          {node().missing
            ? <span class="text-red-500">{__("Not on this server")}</span>
            : node().installed
              ? <span class="text-emerald-500">{__("Installed")}</span>
              : __("Not installed")}
          {node().is_template ? ` · ${__("Template")}` : ""}
        </span>
      </span>
      <Show when={act()}>
        {(a) => (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); props.onAction(node().name, a().verb); }}
            title={`${a().label} ${node().name}`}
            aria-label={`${a().label} ${node().name}`}
            class={cn(
              "flex h-7 flex-shrink-0 items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-colors",
              a().danger
                ? "border-transparent text-muted-foreground hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-500"
                : "border-primary/40 text-primary hover:bg-primary/10"
            )}
          >
            <Dynamic component={a().Icon} class="h-3.5 w-3.5" />
            <span class={cn(a().danger && "hidden group-hover/node:inline group-focus-within/node:inline")}>{a().label}</span>
          </button>
        )}
      </Show>
    </div>
  );
}

export function AppDependencies(props: { ctrl: any; onAction?: (name: string, verb: string) => void }) {
  const apps = () => props.ctrl?.Document?.dependencies || [];
  const graph = createMemo(() => buildGraph(apps()));

  let container: HTMLDivElement | undefined;
  const nodeRefs = new Map<string, HTMLElement>();
  const [paths, setPaths] = createSignal<any[]>([], { ownedWrite: true });
  const [size, setSize] = createSignal({ width: 0, height: 0 }, { ownedWrite: true });
  const [hovered, setHovered] = createSignal<string | null>(null, { ownedWrite: true });
  const [pinned, setPinned] = createSignal<string | null>(null, { ownedWrite: true });

  const focus = () => hovered() || pinned();
  const chain = createMemo(() => (focus() ? chainOf(focus(), graph().edges) : null));

  const registerRef = (name: string, el: HTMLElement | null) => {
    if (el) nodeRefs.set(name, el);
    else nodeRefs.delete(name);
  };

  // Edges are drawn from the nodes' rendered boxes: re-measured on resize.
  createEffect(graph, (g) => {
    if (!container) return;
    const measure = () => {
      const origin = container.getBoundingClientRect();
      setSize({ width: container.scrollWidth, height: container.scrollHeight });
      setPaths(g.edges.map((e) => {
        const a = nodeRefs.get(e.from)?.getBoundingClientRect();
        const b = nodeRefs.get(e.to)?.getBoundingClientRect();
        if (!a || !b) return null;
        const x1 = a.right - origin.left + container.scrollLeft;
        const y1 = a.top + a.height / 2 - origin.top;
        const x2 = b.left - origin.left + container.scrollLeft;
        const y2 = b.top + b.height / 2 - origin.top;
        const dx = Math.max(24, (x2 - x1) / 2);
        return { ...e, d: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}` };
      }).filter(Boolean));
    };
    // After the nodes of this graph are in the DOM.
    const frame = requestAnimationFrame(measure);
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(container);
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  });

  const toggle = (name: string) => setPinned((p) => (p === name ? null : name));

  return (
    <Show
      when={apps().length}
      fallback={<div class="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">{__("No apps found.")}</div>}
    >
      <div class="space-y-6">
        <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{__("Each app sits to the right of the apps it requires. Hover or click an app to follow its chain.")}</span>
          <span class="inline-flex items-center gap-1.5">
            <span class="h-3 w-3 rounded border border-dashed border-red-500/60" />{__("Required but not on this server")}
          </span>
        </div>

        <Show
          when={graph().columns.length > 0}
          fallback={<div class="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{__("No app requires another one yet.")}</div>}
        >
          <div
            ref={container}
            class="relative overflow-x-auto rounded-xl border bg-muted/20 p-6"
            onClick={(e) => { if (e.target === e.currentTarget) setPinned(null); }}
          >
            <svg aria-hidden="true" class="pointer-events-none absolute left-0 top-0" width={size().width} height={size().height}>
              <For each={paths()}>{(p: any) => {
                const lit = () => !!chain() && chain().has(p.from) && chain().has(p.to);
                return (
                  <path
                    d={p.d}
                    fill="none"
                    stroke-width={lit() ? 2 : 1.5}
                    class={cn(
                      "transition-[stroke,opacity]",
                      lit() ? "stroke-primary" : "stroke-border",
                      chain() && !lit() && "opacity-30",
                      graph().byName.get(p.from)?.missing && "[stroke-dasharray:4_4]"
                    )}
                  />
                );
              }}</For>
            </svg>

            <div class="relative flex w-max gap-20">
              <For each={graph().columns}>{(col: string[], i) => (
                <div class="flex flex-col justify-center gap-3">
                  <span class="mb-1 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {i() === 0 ? (graph().byName.get(col[0])?.is_framework ? __("Framework") : __("Base")) : `${__("Level")} ${i()}`}
                  </span>
                  <For each={col}>{(name) => (
                    <AppNode
                      node={graph().byName.get(name)}
                      registerRef={registerRef}
                      active={focus() === name}
                      dimmed={!!chain() && !chain().has(name)}
                      onHover={setHovered}
                      onToggle={toggle}
                      onAction={props.onAction}
                    />
                  )}</For>
                </div>
              )}</For>
            </div>
          </div>
        </Show>

        <Show when={graph().standalone.length > 0}>
          <div class="space-y-2">
            <h3 class="text-sm font-medium text-muted-foreground">{__("Without dependencies")}</h3>
            <div class="flex flex-wrap gap-2">
              <For each={graph().standalone}>{(name: string) => {
                const node = () => graph().byName.get(name);
                const act = () => props.onAction && nodeAction(node());
                return (
                  <span title={node().description || name}
                    class={cn("group/chip inline-flex items-center gap-2 rounded-full border bg-card py-1 pl-1 text-xs", act() ? "pr-1" : "pr-3")}>
                    <span class="flex h-5 w-5 items-center justify-center rounded-full text-white" style={{ "background-color": loopar.bgColor(name) }}>
                      <Show when={node().icon} fallback={<span class="text-[9px] font-semibold">{loopar.utils.avatar(name)}</span>}>
                        <DynamicIcon icon={{ value: node().icon }} class="h-3 w-3" />
                      </Show>
                    </span>
                    {name}
                    <Show when={node().installed}><span class="h-1.5 w-1.5 rounded-full bg-emerald-500" title={__("Installed")} /></Show>
                    <Show when={act()}>
                      {(a) => (
                        <button
                          type="button"
                          onClick={() => props.onAction(name, a().verb)}
                          title={`${a().label} ${name}`}
                          aria-label={`${a().label} ${name}`}
                          class={cn(
                            "flex h-5 w-5 items-center justify-center rounded-full transition-colors",
                            a().danger ? "text-muted-foreground hover:bg-red-500/10 hover:text-red-500" : "text-primary hover:bg-primary/10"
                          )}
                        >
                          <Dynamic component={a().Icon} class="h-3 w-3" />
                        </button>
                      )}
                    </Show>
                  </span>
                );
              }}</For>
            </div>
          </div>
        </Show>
      </div>
    </Show>
  );
}
