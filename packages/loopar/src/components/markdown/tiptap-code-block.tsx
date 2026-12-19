import { useEffect, useRef } from "react";
import CodeBlock from "@tiptap/extension-code-block";
import { NodeViewWrapper, NodeViewContent, ReactNodeViewRenderer } from "@tiptap/react";
import { EditorState, Annotation, Compartment } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { indentWithTab } from "@codemirror/commands";
import { Trash2 } from "lucide-react";
import { baseExtensions, codeBlockLanguages, loadLanguage, CM_SCOPE } from "./codemirror-setup.ts";
import { __ } from "@global/i18n";

/**
 * Code blocks edited in CodeMirror: highlighted in
 * their language, a language picker and a delete button. The block is still
 * Tiptap's code block, so it reads and writes the same fenced markdown
 * (```ts … ```); CodeMirror holds the text while it's edited and writes it
 * back into the block.
 */

// Changes that came from the document, so they aren't written back.
const fromDocument = Annotation.define<boolean>();

function CodeBlockView({ node, editor, getPos, updateAttributes, deleteNode }: Record<string, any>) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const language = useRef(new Compartment());
  const editable = useRef(new Compartment());
  const lang = node.attrs.language || "";

  // The text typed in CodeMirror replaces the block's text.
  const writeBack = (text: string) => {
    const pos = typeof getPos === "function" ? getPos() : null;
    if (pos == null) return;
    const current = editor.state.doc.nodeAt(pos);
    if (!current || current.textContent === text) return;
    const { tr, schema } = editor.state;
    tr.replaceWith(pos + 1, pos + current.nodeSize - 1, text ? schema.text(text) : []);
    editor.view.dispatch(tr);
  };
  const writeBackRef = useRef(writeBack);
  writeBackRef.current = writeBack;

  useEffect(() => {
    if (!host.current) return;
    view.current = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: node.textContent,
        extensions: [
          ...baseExtensions(),
          keymap.of([indentWithTab]),
          language.current.of([]),
          editable.current.of(EditorView.editable.of(editor.isEditable)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged && !update.transactions.some((t) => t.annotation(fromDocument))) {
              writeBackRef.current(update.state.doc.toString());
            }
          }),
        ],
      }),
    });
    // A block just inserted (empty) takes the cursor.
    if (!node.textContent && editor.isEditable) view.current.focus();
    return () => view.current?.destroy();
  }, []);

  // The language's highlighting, loaded when it changes.
  useEffect(() => {
    let live = true;
    loadLanguage(lang).then((ext) => {
      if (live) view.current?.dispatch({ effects: language.current.reconfigure(ext) });
    });
    return () => { live = false; };
  }, [lang]);

  // Text changed in the document (undo, the Markdown view): shown here.
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const text = node.textContent;
    const current = v.state.doc.toString();
    if (text === current) return;
    v.dispatch({ changes: { from: 0, to: current.length, insert: text }, annotations: fromDocument.of(true) });
  }, [node]);

  const known = lang in codeBlockLanguages;

  return (
    <NodeViewWrapper className={`${CM_SCOPE} loopar-code-block not-prose relative my-4`} contentEditable={false}>
      <div className="relative overflow-hidden rounded-md border border-[var(--cmLine)] p-3">
        {editor.isEditable && (
          <div className="absolute right-0 top-0 z-10 flex items-center gap-1 rounded-bl-md bg-[var(--cmBase)] p-1">
            <select
              className="h-7 rounded border border-[var(--cmLine)] bg-transparent px-2 text-xs"
              value={lang}
              title={__("Language")}
              onChange={(e) => updateAttributes({ language: e.target.value || null })}
            >
              {!known && <option value={lang}>{lang}</option>}
              {Object.entries(codeBlockLanguages).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <button type="button" className="rounded p-1 hover:bg-[var(--cmHover)]" title={__("Delete code block")} onClick={() => deleteNode()}>
              <Trash2 className="size-4" />
            </button>
          </div>
        )}
        <div ref={host} />
      </div>
      {/* The block's own text, kept by ProseMirror; CodeMirror shows it. */}
      <NodeViewContent className="hidden" />
    </NodeViewWrapper>
  );
}

export const CodeMirrorBlock = CodeBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView, {
      // Keys, clicks and selection inside belong to CodeMirror.
      stopEvent: () => true,
      ignoreMutation: () => true,
    });
  },
});
