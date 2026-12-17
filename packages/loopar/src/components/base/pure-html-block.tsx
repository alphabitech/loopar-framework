import { onSettled, omit } from "solid-js";
import { cn } from "@cn/lib/utils";

// One delegated listener for the copy buttons of every code block on the page.
let copyListeners = 0;
const handleCopyClick = async (event?) => {
  const copyButton = event.target.closest("[data-code]");
  if (!copyButton) return;
  const code = copyButton.getAttribute("data-code");
  try {
    await navigator.clipboard.writeText(code);
    copyButton.classList.add("active");
    setTimeout(() => copyButton.classList.remove("active"), 2000);
  } catch (err) {
    console.error("❌ Error on copy code:", err);
    copyButton.classList.remove("active");
  }
};

/** Rendered markdown (HTML from the server's renderer) with copy buttons on its code blocks. */
export const Markdown = (props: { class?: string; content?: string }) => {
  onSettled(() => {
    if (copyListeners++ === 0) document.addEventListener("click", handleCopyClick);
    return () => { if (--copyListeners === 0) document.removeEventListener("click", handleCopyClick); };
  });

  return <div class={cn(props.class, "lp-markdown")} innerHTML={props.content} />;
};

export default function PureHTMLBlock(props: Record<string, any>) {
  return (
    <div class="contents w-full prose dark:prose-invert" {...omit(props, "element", "class", "data", "children")}>
      <div class={cn(props.class)} id={props.data.id}>
        <Markdown content={props.data.value} />
      </div>
    </div>
  );
}
