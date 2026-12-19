import { lazy, Suspense, useEffect, useRef, useState } from "react";
import loopar from "loopar";
import { ErrorBoundary } from "react-error-boundary";
import { Node, mergeAttributes } from "@tiptap/core";
import { NodeViewWrapper, ReactNodeViewRenderer } from "@tiptap/react";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { Code2, Pencil, Trash2 } from "lucide-react";
import { baseExtensions, loadLanguage, CM_SCOPE } from "./codemirror-setup.ts";
import { cn } from "@cn/lib/utils";
import { balancedHtmlBlock } from "markdown/prepare";
import { parseImgTag } from "./tiptap-image.tsx";
import { __ } from "@global/i18n";

/**
 * Raw HTML blocks in the markdown, shown as they publish: rendered with the
 * page's own markdown renderer. Edited in a dialog: HTML source in
 * CodeMirror beside a live preview.
 *
 * A block element runs from its opening tag to the matching close, blank
 * lines and indented lines inside included (balancedHtmlBlock, shared with
 * the renderer's prepareMarkdown, which reads it the same way) — plain
 * CommonMark would end it at the first blank line and read the indented
 * lines as a code block.
 */

const Preview = lazy(() => import("./preview.tsx"));

/**
 * The HTML rendered by the page's renderer. HTML that can't be parsed (a
 * half-typed tag) shows its error instead, and the next change tries again.
 */
function Rendered({ source }: { source: string }) {
  return (
    <ErrorBoundary
      resetKeys={[source]}
      fallbackRender={({ error }) => (
        <div className="rounded border border-destructive/40 bg-destructive/5 p-2 font-mono text-xs text-destructive">
          {__("This HTML can't be rendered")}: {String((error as any)?.message || error)}
        </div>
      )}
    >
      <Suspense fallback={<pre className="text-xs text-muted-foreground">{source}</pre>}>
        <Preview source={source} className="" />
      </Suspense>
    </ErrorBoundary>
  );
}

/**
 * Other block syntax the page's renderer knows and Tiptap doesn't, kept
 * verbatim: front matter (only at the very start), footnote definitions and
 * `:::name … :::` directives.
 */
const FRONT_MATTER_RE = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/;
const FOOTNOTE_DEF_RE = /^ {0,3}\[\^[^\]\s]+\]:[^\n]*(?:\n(?:[ \t]+[^\n]*|[ \t]*(?=\n[ \t]+\S)))*(?:\n|$)/;
const DIRECTIVE_RE = /^ {0,3}(:{3,})[A-Za-z][^\n]*\n[\s\S]*?\n {0,3}\1[ \t]*(?:\n|$)/;

function rawBlockAt(src: string, tokens: any[]): string | null {
  if (!tokens.length) {
    const fm = FRONT_MATTER_RE.exec(src);
    if (fm) return fm[0];
  }
  return FOOTNOTE_DEF_RE.exec(src)?.[0] || DIRECTIVE_RE.exec(src)?.[0] || balancedHtmlBlock(src);
}

const isComment = (source: string) => /^\s*<!--[\s\S]*-->\s*$/.test(source);
/** Not HTML (front matter, a footnote, a directive): shown as its source. */
const isVerbatim = (source: string) => isComment(source) || !/^\s*</.test(source);

export const RawHtmlBlock = Node.create({
  name: "rawHtmlBlock",
  group: "block",
  atom: true,
  selectable: true,
  draggable: true,
  markdownTokenName: "html",
  addAttributes: () => ({ source: { default: "" } }),
  parseHTML: () => [{ tag: "div[data-raw-html-block]", getAttrs: (el: HTMLElement) => ({ source: el.getAttribute("data-source") || "" }) }],
  renderHTML: ({ node, HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-raw-html-block": "", "data-source": node.attrs.source })],

  markdownTokenizer: {
    name: "html",
    level: "block",
    // (Front matter only where the source starts with it: a `---` further down
    // is a rule or a setext heading, and must not cut a paragraph.)
    start: (src: string) => /^---[ \t]*\n/.test(src) ? 0 : src.search(/^ {0,3}(?:<[A-Za-z]|\[\^[^\]\s]+\]:|:{3,}[A-Za-z])/m),
    tokenize(src, tokens) {
      const raw = rawBlockAt(src, tokens || []);
      return raw ? { type: "html", block: true, raw, text: raw } : undefined;
    },
  },
  // Block HTML only; inline HTML goes to RawHtmlInline.
  // An <img> alone on its line is an image (LooparImage), not an HTML block.
  parseMarkdown: (token) => {
    if (!token.block) return null;
    const source = String(token.raw || token.text || "").replace(/\s+$/, "");
    const image = parseImgTag(source);
    if (image) return { type: "paragraph", content: [{ type: "image", attrs: { ...image, title: image.title || null, class: image.class || null, width: image.width || null, height: image.height || null } }] };
    return { type: "rawHtmlBlock", attrs: { source } };
  },
  renderMarkdown: (node) => node.attrs?.source || "",

  addNodeView() {
    return ReactNodeViewRenderer(RawHtmlView, {
      stopEvent: ({ event }) => !!(event.target as HTMLElement)?.closest?.("[data-element-toolbar]"),
    });
  },
});

function RawHtmlView({ node, editor, updateAttributes, deleteNode, selected }: Record<string, any>) {
  const source: string = node.attrs.source || "";

  const edit = () => loopar.dialog({
    id: `md-html-${Math.random().toString(36).slice(2)}`,
    title: __("Edit HTML"),
    size: "xl",
    content: <HtmlDialog source={source} onChange={(next) => updateAttributes({ source: next })} />,
    buttons: [{ name: "close", text: __("Done"), variant: "secondary", dismiss: true, onClick: () => {} }],
  });

  // An attribute comment (<!--rehype:…-->) renders nothing, and front matter,
  // footnotes and directives aren't HTML: shown as their source.
  if (isVerbatim(source)) {
    return (
      <NodeViewWrapper className={cn("my-1 rounded border border-dashed bg-muted/40 px-2 py-1 font-mono text-[11px] text-muted-foreground", selected && "border-primary")} onDoubleClick={editor.isEditable ? edit : undefined} title={__("Kept as written (double click to edit)")}>
        <pre className="m-0 whitespace-pre-wrap bg-transparent p-0 font-mono text-[11px]">{source}</pre>
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper className={cn("loopar-md-element group relative my-2 rounded-md border border-dashed border-transparent hover:border-border", selected && "border-primary")} data-drag-handle>
      {editor.isEditable && (
        <div data-element-toolbar contentEditable={false} className="absolute -top-3 right-2 z-10 flex items-center gap-1 rounded border bg-popover px-1 text-xs opacity-0 shadow-sm group-hover:opacity-100 data-[on=true]:opacity-100" data-on={selected}>
          <span className="flex items-center gap-1 px-1 font-mono text-muted-foreground"><Code2 className="size-3.5" />HTML</span>
          <button type="button" className="rounded p-1 hover:bg-accent" title={__("Edit")} onClick={edit}><Pencil className="size-3.5" /></button>
          <button type="button" className="rounded p-1 hover:bg-accent" title={__("Remove")} onClick={() => deleteNode()}><Trash2 className="size-3.5" /></button>
        </div>
      )}
      <div className="pointer-events-none select-none" contentEditable={false}>
        <Rendered source={source} />
      </div>
      {editor.isEditable && <div className="absolute inset-0" onDoubleClick={edit} />}
    </NodeViewWrapper>
  );
}

/** The dialog's body: the HTML in CodeMirror, and what it renders, live. */
function HtmlDialog({ source: initial, onChange }: Record<string, any>) {
  const [source, setSource] = useState(initial);
  const host = useRef<HTMLDivElement>(null);
  const changed = useRef(onChange);
  changed.current = onChange;

  useEffect(() => {
    if (!host.current) return;
    let view: EditorView | null = null;
    let live = true;
    loadLanguage("html").then((language) => {
      if (!live || !host.current) return;
      view = new EditorView({
        parent: host.current,
        state: EditorState.create({
          doc: initial,
          extensions: [
            ...baseExtensions(),
            language,
            EditorView.updateListener.of((u) => {
              if (!u.docChanged) return;
              const text = u.state.doc.toString();
              setSource(text);
              changed.current(text);
            }),
          ],
        }),
      });
      view.focus();
    });
    return () => { live = false; view?.destroy(); };
  }, []);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Each pane scrolls on its own, so long HTML never pushes the dialog off screen. */}
      <div className={cn(CM_SCOPE, "max-h-[35vh] min-h-64 overflow-auto rounded-md border md:max-h-[70vh]")}><div ref={host} /></div>
      <div className="max-h-[35vh] overflow-auto rounded-md border bg-background p-3 md:max-h-[70vh]">
        <Rendered source={source} />
      </div>
    </div>
  );
}
