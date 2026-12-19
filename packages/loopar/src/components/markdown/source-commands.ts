import { openImageDialog, imageMarkdown, type ImageLibrary } from "./tiptap-image.tsx";
import type { EditorView } from "@codemirror/view";
import { EditorSelection } from "@codemirror/state";
import { undo, redo } from "@codemirror/commands";

/**
 * The toolbar's actions on the markdown text (Markdown view), the same ones
 * it runs on the rich editor: wrap the selection in marks, prefix its lines,
 * insert a block on lines of its own.
 */

/** Wraps each selection in `before`/`after`, or unwraps it when already wrapped. */
export function wrap(view: EditorView, before: string, after = before, placeholder = "text") {
  const { state } = view;
  view.dispatch(state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    const outside = state.sliceDoc(range.from - before.length, range.to + after.length);
    if (outside.startsWith(before) && outside.endsWith(after) && outside.length >= before.length + after.length) {
      return {
        changes: [{ from: range.from - before.length, to: range.from }, { from: range.to, to: range.to + after.length }],
        range: EditorSelection.range(range.from - before.length, range.to - before.length),
      };
    }
    const inner = text || placeholder;
    return {
      changes: { from: range.from, to: range.to, insert: before + inner + after },
      range: EditorSelection.range(range.from + before.length, range.from + before.length + inner.length),
    };
  }));
  view.focus();
}

const LINE_MARK = /^(\s*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+|>\s?)?/;

/**
 * Sets the selected lines' block mark (`# `, `- `, `1. `, `> `…): the same
 * mark again removes it; `""` leaves plain paragraphs.
 */
export function setLineMark(view: EditorView, mark: string | ((i: number) => string)) {
  const { state } = view;
  const changes: { from: number; to: number; insert: string }[] = [];
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    for (let n = state.doc.lineAt(range.from).number; n <= state.doc.lineAt(range.to).number; n++) lines.add(n);
  }
  let i = 0;
  const first = (typeof mark === "function" ? mark(0) : mark).trim();
  const allHave = [...lines].every((n) => {
    const current = (LINE_MARK.exec(state.doc.line(n).text)?.[2] || "").trim();
    return first && current.replace(/^\d+/, "1") === first.replace(/^\d+/, "1");
  });
  for (const n of [...lines].sort((a, b) => a - b)) {
    const line = state.doc.line(n);
    const m = LINE_MARK.exec(line.text)!;
    const indent = m[1].length;
    const next = allHave ? "" : (typeof mark === "function" ? mark(i++) : mark);
    changes.push({ from: line.from + indent, to: line.from + indent + (m[2]?.length || 0), insert: next });
  }
  view.dispatch({ changes });
  view.focus();
}

/** Inserts a block after the selection's line, with blank lines around it. */
export function insertBlock(view: EditorView, block: string, selectInside?: string) {
  const { state } = view;
  const line = state.doc.lineAt(state.selection.main.to);
  const before = line.text.trim() ? "\n\n" : "";
  const insert = `${before}${block}\n`;
  const from = line.text.trim() ? line.to : line.from;
  const at = selectInside ? insert.indexOf(selectInside) : -1;
  view.dispatch({
    changes: { from, to: line.text.trim() ? line.to : line.to, insert },
    selection: at >= 0
      ? EditorSelection.range(from + at, from + at + selectInside!.length)
      : EditorSelection.cursor(from + insert.length),
    scrollIntoView: true,
  });
  view.focus();
}

export function link(view: EditorView) {
  const url = window.prompt("Link URL");
  if (!url) return view.focus();
  const { state } = view;
  view.dispatch(state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to) || "link";
    const insert = `[${text}](${url})`;
    return { changes: { from: range.from, to: range.to, insert }, range: EditorSelection.cursor(range.from + insert.length) };
  }));
  view.focus();
}

/** The image dialog; the selected text is its alt. */
export function image(view: EditorView, library: ImageLibrary = null) {
  const { from, to } = view.state.selection.main;
  openImageDialog({ alt: view.state.sliceDoc(from, to) }, (img) => {
    const insert = imageMarkdown(img);
    view.dispatch({ changes: { from, to, insert }, selection: EditorSelection.cursor(from + insert.length), scrollIntoView: true });
    view.focus();
  }, library);
}

export const sourceUndo = (view: EditorView) => { undo(view); view.focus(); };
export const sourceRedo = (view: EditorView) => { redo(view); view.focus(); };

export const TABLE = "| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |";
