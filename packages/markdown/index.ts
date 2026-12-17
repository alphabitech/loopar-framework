import { renderMarkdown } from "./src/markdown-html.ts";

/** Server-side markdown rendering (documents' markdown fields, SSR). */
export const markdownRenderer = (markdown) => renderMarkdown(markdown);
