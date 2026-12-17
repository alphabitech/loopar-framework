import { createMemo } from "solid-js";
import { renderMarkdown } from "markdown/html";
import "markdown/markdown.css";

/** Click on a code block's copy button: copies its code, shows the check for 2 s. */
const onCopy = (e: MouseEvent) => {
  const button = (e.target as HTMLElement)?.closest<HTMLElement>(".copied[data-code]");
  if (!button) return;
  navigator.clipboard?.writeText(button.dataset.code || "").then(() => {
    button.classList.add("active");
    setTimeout(() => button.classList.remove("active"), 2000);
  });
};

/**
 * Read-only markdown, rendered to HTML by the same pipeline as the server.
 * Kept apart from markdown.tsx on purpose: the editor (Milkdown, ProseMirror,
 * CodeMirror) must never ride along with code that only DISPLAYS markdown.
 */
export function Preview(props: { source?: string | null; class?: string }) {
  const html = createMemo(() => renderMarkdown(props.source));
  return <div class={props.class ?? "lp-markdown p-2"} onClick={onCopy} innerHTML={html()} />;
}

export default Preview;
