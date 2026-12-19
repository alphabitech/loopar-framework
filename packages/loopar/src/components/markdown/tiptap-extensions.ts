import { Node, mergeAttributes } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";
import { ListItem, TaskItem } from "@tiptap/extension-list";
import { parseImgTag } from "./tiptap-image.tsx";

/**
 * What the markdown renderer (packages/markdown) understands and Tiptap's
 * schema doesn't: kept verbatim so a round trip through the editor loses
 * nothing.
 *
 * - RawHtmlInline: inline HTML, entities and footnote references, kept as
 *   written (HTML shown rendered). Block HTML, front matter, footnote
 *   definitions and directives are tiptap-raw-html.tsx.
 * - SoftBreakParagraph: a single line break inside a paragraph is a space
 *   (that's how the page shows it), not a line break in the editor — which
 *   an edit next to it could turn into a real one (`  \n`, a <br>).
 * - Alert: GitHub alerts (`> [!NOTE]`), a callout whose body is edited as
 *   rich text.
 */

const VOID_TAGS = new Set("area base br col embed hr img input link meta source track wbr".split(" "));
const INLINE_TAG_RE = /<(\/?)([A-Za-z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/g;

/**
 * Inline syntax kept as written: HTML (`<kbd>Ctrl</kbd>`, `<span style=…>…</span>`,
 * `<br>`), comments, entities (`&copy;`) and footnote references (`[^1]`).
 * Tiptap would otherwise turn inline HTML into its own marks (dropping tags it
 * doesn't know), decode entities and escape `[^1]` into plain text.
 */
export function inlineRawAt(src: string): string | null {
  if (src.startsWith("<!--")) {
    const end = src.indexOf("-->");
    return end > 0 ? src.slice(0, end + 3) : null;
  }
  const entity = /^&(?:#\d+|#x[\da-fA-F]+|[A-Za-z][A-Za-z\d]*);/.exec(src);
  if (entity) return entity[0];
  const footnote = /^\[\^[^\]\s]+\](?!:)/.exec(src);
  if (footnote) return footnote[0];

  const open = /^<(\/?)([A-Za-z][\w-]*)(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/.exec(src);
  if (!open) return null;
  const name = open[2].toLowerCase();
  // A closing tag, a void or self-closing one: just the tag.
  // <u> is Tiptap's own underline mark, an <img> the dialog can edit an image (LooparImage).
  if (name === "u" || (name === "img" && parseImgTag(open[0]))) return null;
  if (open[1] || open[3] || VOID_TAGS.has(name)) return open[0];
  // An element: up to its matching close (else the opening tag alone).
  INLINE_TAG_RE.lastIndex = 0;
  let depth = 0;
  for (let m = INLINE_TAG_RE.exec(src); m; m = INLINE_TAG_RE.exec(src)) {
    if (m[2].toLowerCase() !== name || m[3]) continue;
    depth += m[1] ? -1 : 1;
    if (depth === 0) return src.slice(0, m.index + m[0].length);
  }
  return open[0];
}

const isEntity = (source: string) => /^&[^;\s]+;$/.test(source);
const isFootnoteRef = (source: string) => /^\[\^/.test(source);

/** The HTML as it shows, without scripts or event handlers. */
function safeHtml(source: string): string {
  const doc = new DOMParser().parseFromString(`<body>${source}</body>`, "text/html");
  doc.querySelectorAll("script, iframe, object, embed").forEach((el) => el.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const attr of [...el.attributes]) if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
  });
  return doc.body.innerHTML;
}

function inlineView({ node, getPos, editor }) {
  const dom = document.createElement("span");
  dom.contentEditable = "false";
  let source = node.attrs.source;

  const draw = () => {
    dom.removeAttribute("class");
    dom.title = "";
    if (isEntity(source)) {
      dom.innerHTML = safeHtml(source);
    } else if (isFootnoteRef(source) || source.startsWith("<!--") || /^<\//.test(source)) {
      dom.className = "rounded border border-dashed bg-muted/40 px-1 font-mono text-[11px] text-muted-foreground";
      dom.textContent = source;
      dom.title = "Kept as written (double click to edit)";
    } else {
      dom.className = "loopar-raw-inline rounded hover:outline hover:outline-1 hover:outline-dashed hover:outline-border";
      dom.innerHTML = safeHtml(source);
      dom.title = "HTML (double click to edit)";
    }
  };
  draw();

  dom.addEventListener("dblclick", () => {
    if (!editor.isEditable) return;
    const next = window.prompt("HTML", source);
    if (next === null || next === source) return;
    const pos = typeof getPos === "function" ? getPos() : null;
    if (pos == null) return;
    editor.chain().command(({ tr }) => {
      tr.setNodeMarkup(pos, undefined, { source: next });
      return true;
    }).run();
  });

  return {
    dom,
    update(updated) {
      if (updated.type !== node.type) return false;
      source = updated.attrs.source;
      draw();
      return true;
    },
    ignoreMutation: () => true,
  };
}

export const RawHtmlInline = Node.create({
  name: "rawHtmlInline",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  markdownTokenName: "rawInline",
  addAttributes: () => ({ source: { default: "" } }),
  parseHTML: () => [{ tag: "span[data-raw-inline]", getAttrs: (el: HTMLElement) => ({ source: el.getAttribute("data-source") || "" }) }],
  renderHTML: ({ node, HTMLAttributes }) => ["span", mergeAttributes(HTMLAttributes, { "data-raw-inline": "", "data-source": node.attrs.source })],
  markdownTokenizer: {
    name: "rawInline",
    level: "inline",
    start: (src: string) => src.search(/<[A-Za-z!/]|&(?:#\d+|#x[\da-fA-F]+|[A-Za-z][A-Za-z\d]*);|\[\^/),
    tokenize(src) {
      const raw = inlineRawAt(src);
      return raw ? { type: "rawInline", raw, text: raw } : undefined;
    },
  },
  parseMarkdown: (token) => ({ type: "rawHtmlInline", attrs: { source: String(token.raw || "") } }),
  renderMarkdown: (node) => node.attrs?.source || "",
  addNodeView() {
    return inlineView;
  },
});

const ALERT_KINDS = ["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"];
const ALERT_RE = /^ {0,3}> ?\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*\n?((?: {0,3}>[^\n]*(?:\n|$))*)/i;

export const Alert = Node.create({
  name: "alert",
  group: "block",
  content: "block+",
  defining: true,
  addAttributes: () => ({ kind: { default: "NOTE" } }),
  parseHTML: () => [{ tag: "div[data-alert]", getAttrs: (el: HTMLElement) => ({ kind: el.getAttribute("data-alert") || "NOTE" }) }],
  renderHTML: ({ node, HTMLAttributes }) => {
    // The renderer's own markup (markdown-alert, its title above the body),
    // so it takes the same styles and size as on the page.
    const kind = ALERT_KINDS.includes(node.attrs.kind) ? node.attrs.kind : "NOTE";
    return ["div", mergeAttributes(HTMLAttributes, { "data-alert": kind, class: `markdown-alert markdown-alert-${kind.toLowerCase()}` }),
      ["p", { class: "markdown-alert-title", contenteditable: "false" }, kind],
      ["div", 0]];
  },
  markdownTokenizer: {
    name: "alert",
    level: "block",
    start: (src: string) => src.search(/^ {0,3}> ?\[!/m),
    tokenize(src, _tokens, lexer) {
      const match = ALERT_RE.exec(src);
      if (!match) return undefined;
      const body = match[2].split("\n").map((line) => line.replace(/^ {0,3}> ?/, "")).join("\n");
      return { type: "alert", raw: match[0], kind: match[1].toUpperCase(), tokens: lexer.blockTokens(body) };
    },
  },
  parseMarkdown: (token, helpers) => {
    const parse = helpers.parseBlockChildren ?? helpers.parseChildren;
    const content = parse(token.tokens || []);
    return helpers.createNode("alert", { kind: token.kind }, content.length ? content : [{ type: "paragraph" }]);
  },
  renderMarkdown: (node, h) => {
    const body = (node.content || []).map((child, i) => h.renderChild?.(child, i) ?? h.renderChildren([child])).join("\n\n");
    const lines = body.split("\n").map((line) => (line.trim() ? `> ${line}` : ">"));
    return [`> [!${node.attrs?.kind || "NOTE"}]`, ...lines].join("\n");
  },
  addCommands() {
    return {
      setAlert: (kind = "NOTE") => ({ commands }) => commands.wrapIn(this.name, { kind }),
      toggleAlert: (kind = "NOTE") => ({ commands }) => commands.toggleWrap(this.name, { kind }),
    } as any;
  },
});

const joinSoftBreaks = (result: any): any => {
  if (Array.isArray(result)) return result.map(joinSoftBreaks);
  if (!result || typeof result !== "object") return result;
  if (result.type === "text" && typeof result.text === "string" && result.text.includes("\n")) {
    return { ...result, text: result.text.replace(/[ \t]*\n[ \t]*/g, " ") };
  }
  return result.content ? { ...result, content: result.content.map(joinSoftBreaks) } : result;
};

export const SoftBreakParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    return joinSoftBreaks(this.parent?.(token, helpers));
  },
});

// List items read their first line's text without going through Paragraph.
export const SoftBreakListItem = ListItem.extend({
  parseMarkdown(token, helpers) {
    return joinSoftBreaks(this.parent?.(token, helpers));
  },
});

export const SoftBreakTaskItem = TaskItem.extend({
  parseMarkdown(token, helpers) {
    return joinSoftBreaks(this.parent?.(token, helpers));
  },
});
