import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeIgnore from "rehype-ignore";
import rehypeAttrs from "rehype-attr";
import rehypePrism from "rehype-prism-plus";
import rehypeStringify from "rehype-stringify";
import { remarkAlert } from "remark-github-blockquote-alert";
import { visit, SKIP } from "unist-util-visit";
import remarkMdxHtml from "./remark-mdx-html.ts";

/**
 * Markdown → HTML, the same pipeline the old React preview used (GitHub
 * alerts, HTML/JSX blocks, GFM, heading anchors, `<!--rehype:…-->` attributes,
 * code highlighting with a copy button), as a string: the server renders it
 * into the page and the client preview sets it as innerHTML.
 */

const octicon = (cls: string, d: string) => ({
  type: "element",
  tagName: "svg",
  properties: { className: cls, ariaHidden: "true", viewBox: "0 0 16 16", fill: "currentColor", height: 12, width: 12 },
  children: [{ type: "element", tagName: "path", properties: { fillRule: "evenodd", d }, children: [] }],
});

const linkIcon = octicon("octicon octicon-link", "M7.775 3.275a.75.75 0 001.06 1.06l1.25-1.25a2 2 0 112.83 2.83l-2.5 2.5a2 2 0 01-2.83 0 .75.75 0 00-1.06 1.06 3.5 3.5 0 004.95 0l2.5-2.5a3.5 3.5 0 00-4.95-4.95l-1.25 1.25zm-4.69 9.64a2 2 0 010-2.83l2.5-2.5a2 2 0 012.83 0 .75.75 0 001.06-1.06 3.5 3.5 0 00-4.95 0l-2.5 2.5a3.5 3.5 0 004.95 4.95l1.25-1.25a.75.75 0 00-1.06-1.06l-1.25 1.25a2 2 0 01-2.83 0z");

const copyIcon = octicon("octicon-copy", "M0 6.75C0 5.784.784 5 1.75 5h1.5a.75.75 0 010 1.5h-1.5a.25.25 0 00-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 00.25-.25v-1.5a.75.75 0 011.5 0v1.5A1.75 1.75 0 019.25 16h-7.5A1.75 1.75 0 010 14.25v-7.5zM5 1.75C5 .784 5.784 0 6.75 0h7.5C15.216 0 16 .784 16 1.75v7.5A1.75 1.75 0 0114.25 11h-7.5A1.75 1.75 0 015 9.25v-7.5zm1.75-.25a.25.25 0 00-.25.25v7.5c0 .138.112.25.25.25h7.5a.25.25 0 00.25-.25v-7.5a.25.25 0 00-.25-.25h-7.5z");
const checkIcon = octicon("octicon-check", "M13.78 4.22a.75.75 0 010 1.06l-7.25 7.25a.75.75 0 01-1.06 0L2.22 9.28a.75.75 0 011.06-1.06L6 10.94l6.72-6.72a.75.75 0 011.06 0z");

const textOf = (nodes: any[] = []): string =>
  nodes.map((n) => (n.type === "text" ? n.value : textOf(n.children))).join("");

/** `code` meta (```js title="x"```) survives rehype-raw as data-meta. */
function reservedMeta() {
  return (tree: any) => visit(tree, "element", (node: any) => {
    if (node.tagName === "code" && node.data?.meta) node.properties = { ...node.properties, "data-meta": String(node.data.meta) };
  });
}

function retrieveMeta() {
  return (tree: any) => visit(tree, "element", (node: any) => {
    const meta = node.properties?.dataMeta;
    if (node.tagName !== "code" || !meta) return;
    node.data = { ...node.data, meta: String(meta) };
    delete node.properties.dataMeta;
  });
}

/** Heading anchors get the link icon; code blocks a copy button. */
function rewrite() {
  return (tree: any) => visit(tree, "element", (node: any, _i, parent: any) => {
    if (parent?.type === "root" && /^h[1-6]$/.test(node.tagName)) {
      const anchor = node.children?.[0];
      if (anchor?.properties?.ariaHidden === "true") {
        anchor.properties = { class: "anchor", ...anchor.properties };
        anchor.children = [linkIcon];
      }
    }
    if (node.tagName === "pre") {
      node.children.push({
        type: "element",
        tagName: "div",
        properties: { class: "copied", "data-code": textOf(node.children) },
        children: [copyIcon, checkIcon],
      });
    }
  });
}

/** Only plain tag names (no `x:y` or odd JSX names) reach the page. */
function plainTags() {
  return (tree: any) => visit(tree, "element", (node: any, index, parent: any) => {
    if (/^[A-Za-z0-9]+$/.test(node.tagName) || !parent || index == null) return;
    parent.children.splice(index, 1, ...(node.children || []));
    return [SKIP, index];
  });
}

// The plugins come from several unified majors: their chained types do not line up.
const processor = (unified() as any)
  .use(remarkParse)
  .use(remarkAlert)
  .use(remarkMdxHtml)
  .use(remarkGfm)
  .use(remarkRehype, { allowDangerousHtml: true })
  .use(reservedMeta)
  .use(rehypeRaw)
  .use(retrieveMeta)
  .use(rehypeSlug)
  .use(rehypeAutolinkHeadings)
  .use(rehypeIgnore)
  .use(rewrite)
  .use(rehypeAttrs as any, { properties: "attr" })
  .use(rehypePrism, { ignoreMissing: true })
  .use(plainTags)
  .use(rehypeStringify);

export const MARKDOWN_CLASS = "wmde-markdown wmde-markdown-color";

/** The markdown's HTML (without the wrapper). Throws on a parse error. */
export function markdownToHtml(markdown?: string | null): string {
  const source = String(markdown ?? "").replace(/\r\n/g, "\n");
  if (!source.trim()) return "";
  return String(processor.processSync(source));
}

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Wrapped, ready to put in a page; on a parse error the source is shown as text. */
export function renderMarkdown(markdown?: string | null): string {
  if (!markdown || !String(markdown).trim()) return "";
  try {
    return `<div class="${MARKDOWN_CLASS}">${markdownToHtml(markdown)}</div>`;
  } catch (error: any) {
    console.error("[markdown] parse error:", error?.message);
    return `<div class="${MARKDOWN_CLASS}"><pre style="white-space: pre-wrap">${escape(String(markdown))}</pre></div>`;
  }
}
