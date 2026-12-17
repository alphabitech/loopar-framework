import { useDesigner } from "@context/designer-context";

/**
 * The element's `text`. An empty text shows a placeholder while designing
 * only — it is never written into the document (it used to be saved as real
 * content the moment the element mounted). `getText()` reads the current data.
 */
export default function BaseText(props?) {
  const designer = useDesigner();
  const defaultText = () => props.defaultText || "Text here";

  const getText = () => props.data?.text || (designer.designerMode ? defaultText() : "");

  return { getText, get defaultText() { return defaultText(); } };
}
