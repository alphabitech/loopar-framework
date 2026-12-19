import { useEffect, useRef } from "react";
import { EditorState, Annotation } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { baseExtensions, CM_SCOPE } from "./codemirror-setup.ts";

/**
 * The markdown source in CodeMirror; fenced code is highlighted in its own
 * language. `value` seeds
 * it and later outside changes replace it; typing reports through `onChange`.
 * `onView` hands over the editor so the toolbar can act on the text.
 */

// Marks the changes that came from `value`, so they aren't reported back.
const external = Annotation.define<boolean>();

type Props = {
  value: string;
  onChange?: (value: string) => void;
  onBlur?: () => void;
  onView?: (view: EditorView | null) => void;
  readOnly?: boolean;
};

export function MarkdownSource({ value, onChange, onBlur, onView, readOnly = false }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const handlers = useRef({ onChange, onBlur, onView });
  handlers.current = { onChange, onBlur, onView };

  useEffect(() => {
    if (!host.current) return;
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: value || "",
        extensions: [
          ...baseExtensions(),
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          EditorState.readOnly.of(readOnly),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.some((t) => t.annotation(external))) {
              handlers.current.onChange?.(update.state.doc.toString());
            }
          }),
          EditorView.domEventHandlers({ blur: () => { handlers.current.onBlur?.(); } }),
        ],
      }),
    });
    handlers.current.onView?.(view.current);
    return () => {
      handlers.current.onView?.(null);
      view.current?.destroy();
    };
  }, []);

  // A value changed from outside replaces the text (not reported back).
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const current = v.state.doc.toString();
    if ((value || "") === current) return;
    v.dispatch({ changes: { from: 0, to: current.length, insert: value || "" }, annotations: external.of(true) });
  }, [value]);

  return (
    <div className={CM_SCOPE}>
      <div className="loopar-cm-source" ref={host} />
    </div>
  );
}

export default MarkdownSource;
