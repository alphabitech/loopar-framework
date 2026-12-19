import { cn } from "@cn/lib/utils";
import { useEffect, memo, lazy, Suspense } from 'react';
import { useDesigner } from "@context/designer-context";
import MetaComponent from "@meta-component";
import { splitMarkdownElements } from "@global/markdown-elements";

// The designer's preview has the markdown as written (the server renders it
// to HTML only for the published page): it's rendered in the browser. Loaded
// on demand, so a published page never fetches the renderer.
const MarkdownPreview = lazy(() => import("../markdown/preview.tsx"));

export const Markdown = memo(({ className, content }: Record<string, any>) => {
  const markup = { __html: content };

  useEffect(() => {
    const handleCopyClick = async (event?) => {
      const copyButton = event.target.closest("[data-code]");
      if (copyButton) {
        const code = copyButton.getAttribute("data-code");
        try {
          await navigator.clipboard.writeText(code);
          copyButton.classList.add("active");
          setTimeout(() => copyButton.classList.remove("active"), 2000);
        } catch (err) {
          console.error("❌ Error on copy code:", err);
          copyButton.classList.remove("active");
        }
      }
    };

    document.addEventListener("click", handleCopyClick);
    return () => document.removeEventListener("click", handleCopyClick);
  }, []);

  return (
    <div
      className={cn(className, "lp-markdown")}
      dangerouslySetInnerHTML={markup}
    />
  );
});

// A Loopar element written inside the markdown (global/markdown-elements.ts),
// rendered as the component it is.
const ContentElement = ({ segment }: Record<string, any>) => (
  <div className="not-prose my-4">
    <MetaComponent elements={[{ element: segment.element, node: segment.node, data: { ...segment.data, key: segment.node } }]} />
  </div>
);

export default function PureHTMLBlock({ element, className = "", data, ...props }: Record<string, any>) {
  const { previewing } = useDesigner();

  // The published page gets the segments from the server, markdown already
  // rendered; the designer's preview has the markdown as written.
  const segments = previewing ? splitMarkdownElements(data.value || "") : data.segments;

  return (
    <div
      className="contents w-full prose dark:prose-invert"
      {...props}
    >
      <div className={cn(className)} id={data.id}>
        {segments
          ? segments.map((segment, i) => "element" in segment
            ? <ContentElement key={segment.node || i} segment={segment} />
            : previewing
              ? <Suspense key={i} fallback={null}><MarkdownPreview source={segment.markdown} className="" /></Suspense>
              : <Markdown key={i} content={segment.html} />)
          : <Markdown content={data.value} />}
      </div>
    </div>
  );
}
