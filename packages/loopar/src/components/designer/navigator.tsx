import { createEffect, createMemo, createSignal, For, onCleanup, Show } from "solid-js";
import { ChevronRight, EyeOff, ChevronsDownUp, ChevronsUpDown } from "@@tools/icons";
import loopar from "loopar";
import Icon from "@icon";
import { cn } from "@cn/lib/utils";
import { useDesigner } from "@context/designer-context";
import { elementsDict } from "@global/element-definition";
import { getNodeKey } from "@global/prune-doc-structure";
import { __ } from "@global/i18n";

// Same hues the canvas uses for layout outlines (section → row → col).
const ICON_TONE = {
  section: "text-sky-600 dark:text-sky-400",
  row: "text-amber-600 dark:text-amber-400",
  grid: "text-amber-600 dark:text-amber-400",
  col: "text-emerald-600 dark:text-emerald-400",
};

const INDENT = 12;

const canContain = (element?) => (globalThis as any).elementIsDroppable(element);

const snippetOf = (data: Record<string, any> = {}) => {
  const raw = data.label || data.title || data.text || data.name || "";
  return String(raw).replace(/[#*_`>\[\]()]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);
};

const flatten = (elements?, collapsed?, depth = 0, parentKey = null, out = []) => {
  (elements || []).forEach((el, index) => {
    if (!el?.data) return;
    const key = getNodeKey(el);
    const children = (el.elements || []).filter(c => c?.data);
    out.push({ key, el, depth, parentKey, index, hasChildren: children.length > 0 });
    if (children.length && !collapsed.has(key)) flatten(children, collapsed, depth + 1, key, out);
  });
  return out;
};

const ancestorsOf = (elements?, key?, trail = []) => {
  for (const el of elements || []) {
    if (!el?.data) continue;
    const k = getNodeKey(el);
    if (k === key) return trail;
    const found = ancestorsOf(el.elements, key, [...trail, k]);
    if (found) return found;
  }
  return null;
};

const canvasNode = (key?) =>
  key ? document.querySelector<HTMLElement>(`[data-node-key="${CSS.escape(key)}"]`) : null;

/** The design as a tree: select, reveal and move (drag) elements. */
export function Navigator() {
  const designer = useDesigner();
  const [collapsed, setCollapsed] = createSignal<Set<string>>(new Set(), { ownedWrite: true });
  const [drop, setDrop] = createSignal<{ key: string; position: string } | null>(null, { ownedWrite: true });
  let dragging: { key: string; el: any } | null = null;
  let list!: HTMLDivElement;
  let hovered: { el: HTMLElement; outline: string; outlineOffset: string } | null = null;

  const selectedKey = () => (designer.updatingElement ? getNodeKey(designer.updatingElement) : null);
  const rows = createMemo(() => flatten(designer.metaTree, collapsed()));
  const parentOf = createMemo(() => {
    const map: Record<string, any> = {};
    const walk = (elements, parent) => (elements || []).forEach((el) => {
      if (!el?.data) return;
      const k = getNodeKey(el);
      map[k] = parent;
      walk(el.elements, el);
    });
    walk(designer.metaTree, null);
    return map;
  });

  // Reveal the selected node: expand its ancestors and scroll its row into view.
  createEffect(
    () => [selectedKey(), designer.metaTree, collapsed()] as const,
    ([key, tree, closed]) => {
      if (!key) return;
      const ancestors = ancestorsOf(tree, key) || [];
      if (ancestors.some((k) => closed.has(k))) {
        const next = new Set(closed);
        ancestors.forEach((k) => next.delete(k));
        setCollapsed(next);
        return;
      }
      list?.querySelector(`[data-nav-key="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" });
    },
  );

  // Canvas highlight while hovering a row (inline, no re-render of the canvas).
  const clearHover = () => {
    if (hovered) {
      hovered.el.style.outline = hovered.outline;
      hovered.el.style.outlineOffset = hovered.outlineOffset;
    }
    hovered = null;
  };
  const hoverCanvas = (key: string) => {
    clearHover();
    const el = canvasNode(key);
    if (!el) return;
    hovered = { el, outline: el.style.outline, outlineOffset: el.style.outlineOffset };
    el.style.outline = "2px solid var(--color-primary)";
    el.style.outlineOffset = "2px";
  };
  onCleanup(clearHover);

  const toggle = (key: string) => setCollapsed((prev) => {
    const next = new Set(prev);
    next.has(key) ? next.delete(key) : next.add(key);
    return next;
  });

  const collapseAll = () => setCollapsed(new Set<string>(rows().filter((r) => r.hasChildren).map((r) => r.key)));
  const expandAll = () => setCollapsed(new Set<string>());

  const select = (key: string) => {
    designer.selectElement(key);
    const el = canvasNode(key);
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 80 || r.top > window.innerHeight - 80) el.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  // Whether `dragged` may become a child of `parentEl` (null = page root).
  // Elements that declare a parent (col → row, tab → tabs) only live there;
  // anything else goes into any container, as on the canvas.
  const allowedIn = (dragged, parentEl) => {
    const draggedDef: Record<string, any> = elementsDict[dragged.element]?.def || {};
    const parentElement = parentEl?.element ?? null;
    if (draggedDef.parent && draggedDef.parent !== parentElement) return false;
    if (parentEl && !canContain(parentElement)) return false;
    return true;
  };

  const isDescendant = (key: string, ofKey: string) => {
    let p = parentOf()[key];
    while (p) {
      const pk = getNodeKey(p);
      if (pk === ofKey) return true;
      p = parentOf()[pk];
    }
    return false;
  };

  const resolveDrop = (e: DragEvent, row) => {
    if (!dragging || dragging.key === row.key || isDescendant(row.key, dragging.key)) return null;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const y = (e.clientY - rect.top) / rect.height;
    const container = canContain(row.el.element);
    const parentEl = parentOf()[row.key] || null;
    const candidates = container
      ? (y < 0.25 ? ["before", "inside"] : y > 0.75 ? ["after", "inside"] : ["inside", y < 0.5 ? "before" : "after"])
      : [y < 0.5 ? "before" : "after"];

    for (const position of candidates) {
      const target = position === "inside" ? row.el : parentEl;
      if (allowedIn(dragging.el, target)) return { key: row.key, position };
    }
    return null;
  };

  return (
    <div class="flex h-full flex-col">
      <div class="sticky top-0 z-10 flex items-center gap-1 bg-background px-3 py-2 dark:bg-background-dark">
        <span class="text-sm font-semibold">{__("Navigator")}</span>
        <span class="text-xs text-muted-foreground">{rows().length}</span>
        <button type="button" class="ml-auto rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" title={__("Expand all")} onClick={expandAll}>
          <ChevronsUpDown class="h-4 w-4" />
        </button>
        <button type="button" class="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground" title={__("Collapse all")} onClick={collapseAll}>
          <ChevronsDownUp class="h-4 w-4" />
        </button>
      </div>

      <div ref={list} role="tree" class="flex flex-col pb-4" onMouseLeave={clearHover}>
        <Show when={rows().length === 0}>
          <p class="px-3 py-6 text-center text-sm text-muted-foreground">{__("This page has no elements yet.")}</p>
        </Show>
        <For each={rows()}>{(row) => {
          const def: Record<string, any> = elementsDict[row.el.element]?.def || {};
          const isSelected = () => row.key === selectedKey();
          const isCollapsed = () => collapsed().has(row.key);
          const hidden = [true, "true", 1, "1"].includes(row.el.data?.hidden);
          const snippet = snippetOf(row.el.data);
          const dropHere = () => (drop()?.key === row.key ? drop().position : null);

          return (
            <div
              role="treeitem"
              aria-selected={isSelected() ? "true" : "false"}
              aria-expanded={row.hasChildren ? (!isCollapsed() ? "true" : "false") : undefined}
              data-nav-key={row.key}
              draggable="true"
              class={cn(
                "group relative flex h-7 shrink-0 cursor-pointer select-none items-center gap-1 pr-2 text-sm",
                isSelected() ? "bg-primary/15 text-foreground" : "hover:bg-muted",
                dropHere() === "inside" && "bg-primary/10 ring-1 ring-inset ring-primary",
                hidden && "opacity-50",
              )}
              style={{ "padding-left": `${4 + row.depth * INDENT}px` }}
              onClick={() => select(row.key)}
              onMouseEnter={() => hoverCanvas(row.key)}
              onDragStart={(e) => {
                dragging = { key: row.key, el: row.el };
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", row.key);
                clearHover();
              }}
              onDragOver={(e) => {
                const target = resolveDrop(e, row);
                if (!target) {
                  if (drop()?.key === row.key) setDrop(null);
                  return;
                }
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (drop()?.key !== target.key || drop()?.position !== target.position) setDrop(target);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node) && drop()?.key === row.key) setDrop(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dragged = dragging;
                const target = drop();
                setDrop(null);
                dragging = null;
                if (!dragged || !target) return;
                designer.moveElement(dragged.key, target.key, target.position);
                if (target.position === "inside") {
                  setCollapsed((prev) => {
                    const next = new Set(prev);
                    next.delete(target.key);
                    return next;
                  });
                }
              }}
              onDragEnd={() => {
                dragging = null;
                setDrop(null);
              }}
            >
              <Show when={dropHere() === "before" || dropHere() === "after"}>
                <span
                  class={cn("pointer-events-none absolute right-1 h-0.5 rounded-full bg-primary", dropHere() === "before" ? "-top-px" : "-bottom-px")}
                  style={{ left: `${4 + row.depth * INDENT}px` }}
                />
              </Show>
              <span
                class={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded text-muted-foreground", row.hasChildren && "hover:bg-muted-foreground/20")}
                onClick={(e) => {
                  if (!row.hasChildren) return;
                  e.stopPropagation();
                  toggle(row.key);
                }}
              >
                <Show when={row.hasChildren}>
                  <ChevronRight class={cn("h-3.5 w-3.5 transition-transform", !isCollapsed() && "rotate-90")} />
                </Show>
              </span>
              <Icon data={{ icon: def.icon || "Box" }} class={cn("h-3.5 w-3.5 shrink-0", ICON_TONE[row.el.element] || "text-muted-foreground")} />
              <span class="shrink-0">{loopar.utils.Capitalize(String(row.el.element || "").replaceAll("_", " "))}</span>
              <Show when={snippet}><span class="min-w-0 truncate text-xs text-muted-foreground">{snippet}</span></Show>
              <Show when={hidden}><EyeOff class="ml-auto h-3.5 w-3.5 shrink-0 text-muted-foreground" /></Show>
            </div>
          );
        }}</For>
      </div>
    </div>
  );
}
