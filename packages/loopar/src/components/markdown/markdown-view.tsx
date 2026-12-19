import MetaComponent from "@meta-component";
import { DesignerContext } from "@context/designer-context";
import { splitMarkdownElements } from "@global/markdown-elements";
import { cn } from "@cn/lib/utils";
import { Preview } from "./preview.tsx";

/**
 * Markdown shown as the page shows it, Loopar elements included
 * (`<loopar-element …/>` lines rendered as their components): what the
 * editor shows, rendered on the server too. The markdown element shows it
 * where it isn't being edited, and the editor while it loads, so the switch
 * to the editor doesn't move anything.
 */

// The elements render as published, not as designer nodes.
const PUBLISHED = { designerMode: false, designing: false, designerModeType: "preview", previewing: true };

export function MarkdownView({ source, className = "" }: { source: string; className?: string }) {
  const segments = splitMarkdownElements(source || "");
  return (
    // Only the markdown takes the markdown styles (Preview): the elements look
    // as on the page, where they sit beside it, not inside it.
    <div className={cn(className)}>
      {segments.map((segment: any, i: number) => "element" in segment
        ? (
          // The editor's frame of an element (markdown/tiptap-loopar-element.tsx):
          // same box, and the same text settings around it (tiptap-theme.css).
          <div key={segment.node || i} className="wmde-markdown wmde-markdown-color loopar-md-component not-prose my-4 rounded-md border border-transparent">
            <DesignerContext.Provider value={PUBLISHED as any}>
              <MetaComponent elements={[{ element: segment.element, node: segment.node, data: { ...segment.data, key: segment.node } }]} />
            </DesignerContext.Provider>
          </div>
        )
        : <Preview key={i} source={segment.markdown} className="" />)}
    </div>
  );
}

export default MarkdownView;
