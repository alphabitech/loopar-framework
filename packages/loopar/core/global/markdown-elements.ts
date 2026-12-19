/**
 * Loopar elements inside markdown content.
 *
 * An element sits on a line of its own, as a self-closing tag whose
 * attributes are the element's data:
 *
 *   <loopar-element element="button" node="md_btn_1" label="Get started" href="/start" />
 *
 * It stays readable markdown (and plain HTML to any other renderer). The
 * Tiptap editor shows it as the real component; on a page the content is
 * split into segments — markdown, element, markdown… — so each element
 * renders as a Loopar component (interactive, hydrated) and not as static
 * HTML. A tag inside a fenced code block is code, not an element.
 *
 * Shared by the server (renders the segments) and the client (editor,
 * designer preview).
 */

export const ELEMENT_TAG = "loopar-element";

export type MarkdownElement = { element: string; node: string; data: Record<string, any> };
export type MarkdownSegment = { markdown: string } | MarkdownElement;

const LINE_RE = new RegExp(`^ {0,3}<${ELEMENT_TAG}\\b([^>]*?)/?>\\s*(?:</${ELEMENT_TAG}>)?\\s*$`);
const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;

const unescape = (v: string) => v
  .replace(/&#10;/g, "\n").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const escape = (v: string) => v
  .replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "&#10;");

/** The element on this line, if the line is an element tag. */
export function parseElementLine(line: string): MarkdownElement | null {
  const match = LINE_RE.exec(line);
  if (!match) return null;
  const data: Record<string, any> = {};
  let element = "";
  let node = "";
  for (const [, name, raw] of match[1].matchAll(ATTR_RE)) {
    const value = unescape(raw);
    if (name === "element") element = value;
    else if (name === "node") node = value;
    else data[name] = value;
  }
  return element ? { element, node, data } : null;
}

/** The tag for an element; empty data values are left out. */
export function serializeElement({ element, node, data }: MarkdownElement): string {
  const attrs = [`element="${escape(element)}"`];
  if (node) attrs.push(`node="${escape(node)}"`);
  for (const [name, value] of Object.entries(data || {})) {
    if (value == null || value === "" || !/^[A-Za-z_:][\w:.-]*$/.test(name) || name === "element" || name === "node") continue;
    attrs.push(`${name}="${escape(typeof value === "string" ? value : JSON.stringify(value))}"`);
  }
  return `<${ELEMENT_TAG} ${attrs.join(" ")} />`;
}

/** Whether the markdown has any element (outside code). */
export function hasMarkdownElements(markdown: string): boolean {
  if (!markdown || !markdown.includes(`<${ELEMENT_TAG}`)) return false;
  return splitMarkdownElements(markdown).some((s) => "element" in s);
}

/** The content as markdown and element segments, in order. */
export function splitMarkdownElements(markdown: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  let buffer: string[] = [];
  let fence: string | null = null;
  const flush = () => {
    const text = buffer.join("\n");
    if (text.trim()) segments.push({ markdown: text });
    buffer = [];
  };

  for (const line of String(markdown || "").replace(/\r\n/g, "\n").split("\n")) {
    const f = FENCE_RE.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      buffer.push(line);
      continue;
    }
    if (f) {
      fence = f[1];
      buffer.push(line);
      continue;
    }
    const el = parseElementLine(line);
    if (el) {
      flush();
      segments.push(el);
    } else {
      buffer.push(line);
    }
  }
  flush();
  return segments;
}
