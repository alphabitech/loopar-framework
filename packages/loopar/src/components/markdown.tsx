import { useCallback } from "react";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { useDesigner } from "@context/designer-context";
import { MarkdownView } from "./markdown/markdown-view.tsx";
import { TiptapMarkdownEditor } from "./markdown/tiptap-editor.tsx";

/**
 * Markdown page content, edited with Tiptap (markdown/tiptap-editor.tsx).
 *
 * The value is markdown. Where it isn't being edited (the designer when the
 * element isn't the one being designed) it shows as the page shows it,
 * through the same renderer. The editor renders on the server too: its
 * frame, with that same view in place of its content until it has loaded.
 */
export default function Markdown(props?) {
  const { set, data } = useComponentDefaults(props);
  const { designing, designerMode } = useDesigner();
  const handleChange = useCallback((value?) => {
    set("value", value);
    props.onChange?.(value);
  }, [set, props.onChange]);

  if (designerMode && !designing) return <MarkdownView source={data.value || ""} className="p-2" />;

  return <TiptapMarkdownEditor value={data.value || ""} onChange={handleChange} readOnly={props.readOnly} />;
}
