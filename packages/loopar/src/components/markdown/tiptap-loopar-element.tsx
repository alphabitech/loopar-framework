import { useState } from "react";
import loopar from "loopar";
import { Node, Extension } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import Suggestion from "@tiptap/suggestion";
import { Pencil, Trash2 } from "lucide-react";
import MetaComponent from "@meta-component";
import { DesignerContext } from "@context/designer-context";
import { useMetaModule } from "@loopar/components-loader";
import { elementsDict } from "@global/element-definition";
import { ELEMENT_TAG, parseElementLine, serializeElement } from "@global/markdown-elements";
import { __ } from "@global/i18n";
import { cn } from "@cn/lib/utils";

/**
 * A Loopar element inside the markdown (core/global/markdown-elements.ts):
 * the editor shows the real component, edits its data in a panel, and
 * writes it back as `<loopar-element element="…" … />`. Inserted from the
 * `/` menu, which also offers the usual blocks.
 */

// Rendered as published: no designer chrome around it, and it isn't the
// element being designed.
const PUBLISHED = { designerMode: false, designing: false, designerModeType: "preview", previewing: true };

const newNode = (element: string) => `md_${element}_${Math.random().toString(36).slice(2, 9)}`;

const label = (element: string) => element.split("_").map((w) => w[0]?.toUpperCase() + w.slice(1)).join(" ");

/** Starting data: its text fields filled in, so it shows up. */
function initialData(element: string): Record<string, any> {
  const content = elementsDict[element]?.def?.content || {};
  const data: Record<string, any> = {};
  for (const [name, kind] of Object.entries(content)) {
    if (kind === "line") data[name] = label(name);
    else if (kind === "text") data[name] = __("Write something here.");
    else if (kind === "lines") data[name] = ["One", "Two", "Three"].join("\n");
  }
  return data;
}

export const LooparElement = Node.create({
  name: "looparElement",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,

  addAttributes: () => ({
    element: { default: "" },
    node: { default: "" },
    data: { default: {} },
  }),

  parseHTML: () => [{
    tag: ELEMENT_TAG,
    getAttrs: (el: HTMLElement) => parseElementLine(el.outerHTML.replace(/>\s*<\/[^>]+>$/, " />")) || false,
  }],
  renderHTML: ({ node }) => ["div", { "data-loopar-element": node.attrs.element }],

  markdownTokenizer: {
    name: "looparElement",
    level: "block",
    start: (src: string) => src.indexOf(`<${ELEMENT_TAG}`),
    tokenize(src) {
      const line = /^[^\n]*(?:\n|$)/.exec(src)?.[0] || "";
      const el = parseElementLine(line.replace(/\n$/, ""));
      if (!el) return undefined;
      return { type: "looparElement", raw: line, el };
    },
  },
  parseMarkdown: (token, helpers) => helpers.createNode("looparElement", { ...token.el }),
  renderMarkdown: (node) => serializeElement({ element: node.attrs?.element, node: node.attrs?.node, data: node.attrs?.data || {} }),

  addNodeView() {
    return ReactNodeViewRenderer(ElementView, {
          // Its toolbar's clicks are its own.
      stopEvent: ({ event }) => !!(event.target as HTMLElement)?.closest?.("[data-element-toolbar]"),
    });
  },
});

function ElementView({ node, updateAttributes, deleteNode, selected, editor }: Record<string, any>) {
  const { element, data } = node.attrs;
  const known = !!elementsDict[element];
  const meta = { element, node: node.attrs.node, data: { ...data, key: node.attrs.node } };

  // Edited in a dialog: its fields beside a live preview; each change goes
  // into the document as it's made.
  const edit = () => loopar.dialog({
    id: `md-element-${node.attrs.node}`,
    title: `${__("Edit")} ${label(element)}`,
    size: "lg",
    content: <ElementDialog element={element} node={node.attrs.node} data={data} onChange={(next) => updateAttributes({ data: next })} />,
    buttons: [{ name: "close", text: __("Done"), variant: "secondary", dismiss: true, onClick: () => {} }],
  });

  return (
    <NodeViewWrapper className={cn("loopar-md-element group relative my-4 rounded-md border border-dashed border-transparent", selected && "border-primary", "hover:border-border")} data-drag-handle>
      {editor.isEditable && (
        <div data-element-toolbar className="absolute -top-3 right-2 z-10 flex items-center gap-1 rounded border bg-popover px-1 text-xs opacity-0 shadow-sm group-hover:opacity-100 data-[on=true]:opacity-100" data-on={selected} contentEditable={false}>
          <span className="px-1 font-mono text-muted-foreground">{element}</span>
          {known && (
            <button type="button" className="rounded p-1 hover:bg-accent" title={__("Edit")} onClick={edit}>
              <Pencil className="size-3.5" />
            </button>
          )}
          <button type="button" className="rounded p-1 hover:bg-accent" title={__("Remove")} onClick={() => deleteNode()}>
            <Trash2 className="size-3.5" />
          </button>
        </div>
      )}
      {/* The component as published; inert in the document (double click edits it). */}
      <div className="loopar-md-component not-prose pointer-events-none select-none" contentEditable={false}>
        {known ? <ElementPreview meta={meta} /> : (
          <div className="rounded bg-destructive/10 p-2 text-sm text-destructive">{__("Unknown element")}: {element}</div>
        )}
      </div>
      {known && editor.isEditable && <div className="absolute inset-0" onDoubleClick={edit} />}
    </NodeViewWrapper>
  );
}

const ElementPreview = ({ meta }: Record<string, any>) => (
  <DesignerContext.Provider value={PUBLISHED}>
    <MetaComponent elements={[meta]} />
  </DesignerContext.Provider>
);

/** The dialog's body: the element as it looks now, and its fields. */
function ElementDialog({ element, node, data: initial, onChange }: Record<string, any>) {
  const [data, setData] = useState(initial || {});
  const change = (next) => {
    setData(next);
    onChange(next);
  };
  return (
    <div className="grid max-h-[70vh] gap-4 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="not-prose pointer-events-none select-none self-start rounded-md border bg-background p-4">
        <ElementPreview meta={{ element, node, data: { ...data, key: node } }} />
      </div>
      <ElementPanel element={element} data={data} onChange={change} />
    </div>
  );
}

const FIELD_TYPES = new Set([INPUT, TEXTAREA, SELECT, SWITCH, CHECKBOX, ICON_INPUT, COLOR_PICKER]);

/** The element's fields: its text (palette `content`) and its simple settings (`metaFields`). */
function useElementFields(element: string) {
  const module = useMetaModule(element, true);
  const Comp = module?.default || module;
  const fields: { name: string; kind: string; options?: any[]; description?: string }[] = [];
  const seen = new Set<string>();
  for (const [name, kind] of Object.entries(elementsDict[element]?.def?.content || {})) {
    fields.push({ name, kind: kind === "line" ? "line" : "text" });
    seen.add(name);
  }
  for (const group of Comp?.metaFields?.() || []) {
    for (const [name, field] of Object.entries<any>(group.elements || {})) {
      if (seen.has(name) || !FIELD_TYPES.has(field.element)) continue;
      seen.add(name);
      const options = field.data?.options;
      fields.push({
        name,
        kind: field.element === SELECT ? "select" : [SWITCH, CHECKBOX].includes(field.element) ? "flag" : field.element === TEXTAREA ? "text" : "line",
        options: typeof options === "string" ? options.split("\n").map((v) => ({ value: v, label: v })) : options,
        description: field.data?.description,
      });
    }
  }
  return fields;
}

const inputClass = "w-full rounded border bg-background px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-ring";

function ElementPanel({ element, data, onChange }: Record<string, any>) {
  const fields = useElementFields(element);
  const set = (name: string, value: any) => onChange({ ...data, [name]: value });

  return (
    <div className="grid content-start gap-3 text-sm sm:grid-cols-2">
      {fields.map(({ name, kind, options, description }) => (
        <label key={name} className={cn("flex flex-col gap-1", kind === "text" && "sm:col-span-2")} title={description}>
          <span className="text-xs font-medium text-muted-foreground">{label(name)}</span>
          {kind === "text" ? (
            <textarea className={cn(inputClass, "min-h-16")} value={data[name] ?? ""} onChange={(e) => set(name, e.target.value)} />
          ) : kind === "select" ? (
            <select className={inputClass} value={data[name] ?? ""} onChange={(e) => set(name, e.target.value)}>
              <option value=""></option>
              {(options || []).map((o) => {
                const value = typeof o === "object" ? o.value : o;
                return <option key={value} value={value}>{typeof o === "object" ? o.label ?? value : o}</option>;
              })}
            </select>
          ) : kind === "flag" ? (
            <input type="checkbox" className="size-4" checked={[1, "1", true, "true"].includes(data[name])} onChange={(e) => set(name, e.target.checked ? "1" : "")} />
          ) : (
            <input className={inputClass} value={data[name] ?? ""} onChange={(e) => set(name, e.target.value)} />
          )}
        </label>
      ))}
    </div>
  );
}

/* ---- The `/` menu ----------------------------------------------------- */

type SlashItem = { title: string; group: string; keywords?: string; run: (chain: any) => any };

/** Loopar elements offered in markdown: blocks that stand alone (no children). */
const ELEMENTS = ["link", "button", "feature_card", "pricing_plan", "steps", "stats", "image", "video_embed", "business_hours", "contact_links", "whatsapp_button", "example_viewer"];

function slashItems(): SlashItem[] {
  const blocks: SlashItem[] = [
    { title: "Heading 1", group: "Text", run: (c) => c.setNode("heading", { level: 1 }) },
    { title: "Heading 2", group: "Text", run: (c) => c.setNode("heading", { level: 2 }) },
    { title: "Heading 3", group: "Text", run: (c) => c.setNode("heading", { level: 3 }) },
    { title: "Bullet list", group: "Text", keywords: "ul", run: (c) => c.toggleBulletList() },
    { title: "Numbered list", group: "Text", keywords: "ol", run: (c) => c.toggleOrderedList() },
    { title: "Task list", group: "Text", keywords: "todo check", run: (c) => c.toggleTaskList() },
    { title: "Quote", group: "Text", run: (c) => c.toggleBlockquote() },
    { title: "Alert", group: "Text", keywords: "note callout", run: (c) => c.toggleAlert("NOTE") },
    { title: "Code block", group: "Text", run: (c) => c.toggleCodeBlock() },
    { title: "Table", group: "Text", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }) },
    { title: "Divider", group: "Text", keywords: "hr", run: (c) => c.setHorizontalRule() },
  ];
  const elements: SlashItem[] = ELEMENTS.filter((e) => elementsDict[e]).map((element) => ({
    title: label(element),
    group: "Loopar",
    keywords: element,
    run: (c) => c.insertContent({ type: "looparElement", attrs: { element, node: newNode(element), data: initialData(element) } }),
  }));
  return [...blocks, ...elements];
}

/** A plain DOM list under the caret: up/down to move, Enter to pick, Esc to close. */
function slashMenu() {
  let el: HTMLDivElement | null = null;
  let items: SlashItem[] = [];
  let index = 0;
  let pick: (item: SlashItem) => void = () => {};

  const draw = () => {
    if (!el) return;
    el.innerHTML = "";
    if (!items.length) {
      el.innerHTML = `<div class="px-3 py-2 text-sm text-muted-foreground">${__("No results")}</div>`;
      return;
    }
    let group = "";
    items.forEach((item, i) => {
      if (item.group !== group) {
        group = item.group;
        const h = document.createElement("div");
        h.className = "px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground";
        h.textContent = group === "Loopar" ? __("Loopar elements") : __("Blocks");
        el!.appendChild(h);
      }
      const b = document.createElement("button");
      b.type = "button";
      b.className = cn("block w-full rounded px-2 py-1.5 text-left text-sm", i === index ? "bg-accent text-accent-foreground" : "hover:bg-accent/60");
      b.textContent = __(item.title);
      b.addEventListener("mousedown", (e) => { e.preventDefault(); pick(item); });
      el!.appendChild(b);
      if (i === index) queueMicrotask(() => b.scrollIntoView({ block: "nearest" }));
    });
  };
  const place = (rect?: DOMRect | null) => {
    if (!el || !rect) return;
    el.style.left = `${rect.left}px`;
    el.style.top = `${rect.bottom + 6}px`;
  };

  return {
    onStart: (props) => {
      el = document.createElement("div");
      el.className = "loopar-slash-menu fixed z-[1000] max-h-72 w-60 overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-lg";
      document.body.appendChild(el);
      items = props.items; index = 0; pick = props.command;
      draw(); place(props.clientRect?.());
    },
    onUpdate: (props) => {
      items = props.items; index = 0; pick = props.command;
      draw(); place(props.clientRect?.());
    },
    onKeyDown: ({ event }) => {
      if (!items.length) return false;
      if (event.key === "ArrowDown") { index = (index + 1) % items.length; draw(); return true; }
      if (event.key === "ArrowUp") { index = (index - 1 + items.length) % items.length; draw(); return true; }
      if (event.key === "Enter") { pick(items[index]); return true; }
      if (event.key === "Escape") { el?.remove(); el = null; return true; }
      return false;
    },
    onExit: () => { el?.remove(); el = null; },
  };
}

export const SlashCommand = Extension.create({
  name: "slashCommand",
  addProseMirrorPlugins() {
    const all = slashItems();
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        char: "/",
        items: ({ query }) => {
          const q = query.toLowerCase();
          return all.filter((i) => !q || `${i.title} ${i.keywords || ""}`.toLowerCase().includes(q)).slice(0, 30);
        },
        command: ({ editor, range, props }) => {
          props.run(editor.chain().focus().deleteRange(range)).run();
        },
        render: slashMenu,
      }),
    ];
  },
});
