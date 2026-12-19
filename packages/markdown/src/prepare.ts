/**
 * Markdown as Loopar writes it (the Tiptap editor) → what the renderer parses.
 *
 * The renderer is plain CommonMark + GFM with raw HTML (rehype-raw), so the
 * few things the editor keeps that CommonMark reads differently are settled
 * here, the same way the editor reads them:
 *
 * - Front matter (`---` … `---` at the very start) is data, not content: dropped.
 * - `:::name … :::` directives become `<div class="admonition admonition-name">`
 *   with their content still markdown.
 * - A block-level HTML element runs to its closing tag, as the editor's raw
 *   HTML blocks do: its lines are un-indented, so an indented `<li>` is not
 *   read as an indented code block, and markdown inside it is parsed as
 *   markdown, even right after its opening tag (see prepareHtml).
 *
 * Fenced code is never touched. Shared by the server renderer and the
 * browser preview, so both read the same thing.
 */

// CommonMark's block-level HTML tags (type 6).
const BLOCK_TAGS = new Set(("address article aside base basefont blockquote body caption center col colgroup dd details dialog dir div dl dt " +
  "fieldset figcaption figure footer form frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li link main menu menuitem " +
  "nav noframes ol optgroup option p param search section summary table tbody td tfoot th thead title tr track ul video picture audio").split(" "));

const TAG_RE = /<(\/?)([A-Za-z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*?(\/?)>/g;

/** The HTML block that opens at the start of `src`, up to its matching close tag (and the rest of that line). */
export function balancedHtmlBlock(src: string): string | null {
  const open = /^ {0,3}<([A-Za-z][\w-]*)/.exec(src);
  if (!open) return null;
  const name = open[1].toLowerCase();
  if (!BLOCK_TAGS.has(name)) return null;
  const re = new RegExp(TAG_RE.source, "g");
  let depth = 0;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    if (m[2].toLowerCase() !== name) continue;
    if (m[3]) {
      if (depth === 0) break; // self-closing at the top: a one-line tag
      continue;
    }
    depth += m[1] ? -1 : 1;
    if (depth === 0) {
      const lineEnd = src.indexOf("\n", m.index + m[0].length);
      return src.slice(0, lineEnd === -1 ? src.length : lineEnd + 1);
    }
  }
  return null;
}

const FRONT_MATTER_RE = /^---[ \t]*\n[\s\S]*?\n---[ \t]*(?:\n|$)/;
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})/;
const DIRECTIVE_OPEN_RE = /^ {0,3}(:{3,})([A-Za-z][\w-]*)[^\n]*$/;

/** A line that is only a block-level tag, opening or closing (`<div class="x">`, `</div>`). */
const BLOCK_TAG_LINE_RE = /^<\/?([A-Za-z][\w-]*)\b(?:[^>"']|"[^"]*"|'[^']*')*>$/;
const isBlockTagLine = (line: string) => {
  const m = BLOCK_TAG_LINE_RE.exec(line.trim());
  return !!m && BLOCK_TAGS.has(m[1].toLowerCase());
};

/**
 * An HTML block as Loopar reads it: its lines without their indentation, and
 * the markdown inside its elements parsed as markdown. CommonMark only parses
 * markdown that a blank line separates from the tags (`<div>` then `### Title`
 * on the next line is read as HTML text), while the content written for the
 * old MDX editor relies on it being markdown: a blank line goes between a tag
 * line and markdown next to it. Not inside <pre>, <textarea>, <script> or
 * <style>, whose content is verbatim.
 */
function prepareHtml(block: string): string {
  if (/<(pre|textarea|script|style)\b/i.test(block)) return block;
  const lines = block.replace(/^[ \t]+/gm, "").split("\n");
  const out: string[] = [];
  lines.forEach((line, i) => {
    const prev = out[out.length - 1];
    const markdownLine = (l?: string) => l !== undefined && l.trim() !== "" && !l.trim().startsWith("<");
    if (isBlockTagLine(line) && markdownLine(prev)) out.push("");
    out.push(line);
    if (isBlockTagLine(line) && markdownLine(lines[i + 1])) out.push("");
  });
  return out.join("\n");
}

export function prepareMarkdown(markdown: string): string {
  let source = String(markdown ?? "").replace(/\r\n/g, "\n");
  const fm = FRONT_MATTER_RE.exec(source);
  if (fm) source = source.slice(fm[0].length);
  return prepareBody(source);
}

function prepareBody(source: string): string {
  const lines = source.split("\n");
  const out: string[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const f = FENCE_RE.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null;
      out.push(line);
      continue;
    }
    if (f) {
      fence = f[1];
      out.push(line);
      continue;
    }

    const directive = DIRECTIVE_OPEN_RE.exec(line);
    if (directive) {
      const marker = directive[1];
      const close = lines.findIndex((l, j) => j > i && new RegExp(`^ {0,3}${marker}[ \\t]*$`).test(l));
      if (close !== -1) {
        const name = directive[2].toLowerCase();
        const inner = prepareBody(lines.slice(i + 1, close).join("\n"));
        out.push(`<div class="admonition admonition-${name}" data-directive="${name}">`, "", inner, "", "</div>");
        i = close;
        continue;
      }
    }

    if (/^ {0,3}<[A-Za-z]/.test(line)) {
      const block = balancedHtmlBlock(lines.slice(i).join("\n"));
      if (block) {
        const count = block.replace(/\n$/, "").split("\n").length;
        out.push(prepareHtml(lines.slice(i, i + count).join("\n")));
        i += count - 1;
        continue;
      }
    }

    out.push(line);
  }
  return out.join("\n");
}
