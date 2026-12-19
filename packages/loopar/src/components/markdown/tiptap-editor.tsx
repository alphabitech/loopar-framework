import { useEffect, useRef, useState } from "react";
import { useEditor, useEditorState, EditorContent } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { NodeSelection } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import { TableKit } from "@tiptap/extension-table";
import { TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import "@uiw/react-markdown-preview/esm/styles/markdown.css";
import "./codemirror-theme.css";
import "./tiptap-theme.css";
import { MarkdownSource } from "./markdown-source.tsx";
import { MarkdownView } from "./markdown-view.tsx";
import { RawHtmlInline, Alert, SoftBreakParagraph, SoftBreakListItem, SoftBreakTaskItem } from "./tiptap-extensions.ts";
import { RawHtmlBlock } from "./tiptap-raw-html.tsx";
import { LooparElement, SlashCommand } from "./tiptap-loopar-element.tsx";
import { CodeMirrorBlock } from "./tiptap-code-block.tsx";
import { TableMenu } from "./tiptap-table-menu.tsx";
import { openImageDialog, libraryOf, LooparImage, type ImageLibrary } from "./tiptap-image.tsx";
import { useDocument } from "@loopar/document";
import * as src from "./source-commands.ts";
import {
  Bold, Italic, Underline, Strikethrough, Code, Heading1, Heading2, Heading3, Pilcrow, List, ListOrdered, ListChecks,
  Quote, SquareCode, Info, Link2, ImageIcon, Table, Minus, Undo2, Redo2,
} from "lucide-react";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/**
 * Markdown editor on Tiptap (ProseMirror), used by the `markdown` element
 * and the `markdown_input` field. The value is markdown in and out
 * (@tiptap/markdown); what Tiptap's schema doesn't model — raw HTML, front
 * matter, footnotes, directives — is kept as written (tiptap-raw-html.tsx,
 * tiptap-extensions.ts), and the page renders it the same way
 * (packages/markdown/src/prepare.ts).
 *
 * `value` is read when the editor is created and whenever it changes from
 * outside (a form reset): the editor's own edits come back as `onChange` and
 * are not applied again.
 *
 * Edits reach `onChange` after a short pause (and at once on blur), not on
 * every keystroke: serializing the document to markdown is the costly part,
 * and the form's input drops a change that arrives in the same frame as the
 * previous one.
 */
const EMIT_DELAY = 150;
type Props = { value?: string; onChange?: (markdown: string) => void; placeholder?: string; readOnly?: boolean; className?: string };

// The content's box, the same for the editor and the view shown while it loads.
const CONTENT_CLASS = "min-h-48 px-4 py-3";
const READY_TIMEOUT = 1500;

const MODES = [
  { id: "rich-text", label: "Editor", icon: "✏️" },
  { id: "source", label: "Markdown", icon: "📝" },
];

export function TiptapMarkdownEditor({ value = "", onChange, placeholder, readOnly = false, className }: Props) {
  const [mode, setMode] = useState<"rich-text" | "source">("rich-text");
  // Until the editor has drawn its content, the same markdown shows rendered
  // in its place (on the server too): the switch moves nothing.
  const [ready, setReady] = useState(false);
  const viewRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [source, setSourceText] = useState(value);
  const emitted = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<(() => string) | null>(null);
  // The Markdown view's editor, for the toolbar.
  const sourceView = useRef<any>(null);
  // Images uploaded here go to the library of the app that owns the document.
  const { Document }: Record<string, any> = useDocument() || {};
  const library = useRef<ImageLibrary>(null);
  library.current = libraryOf(Document);

  // Sends the latest edit now (blur, unmount, mode switch).
  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const read = pending.current;
    pending.current = null;
    if (!read) return;
    const markdown = read();
    if (markdown === emitted.current) return;
    emitted.current = markdown;
    onChangeRef.current?.(markdown);
  };
  const schedule = (read: () => string) => {
    pending.current = read;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, EMIT_DELAY);
  };
  useEffect(() => flush, []);

  const editor = useEditor({
    // Rendered after hydration: the server shows the markdown preview.
    immediatelyRender: false,
    editable: !readOnly,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true }, codeBlock: false, paragraph: false, listItem: false }),
      SoftBreakParagraph,
      SoftBreakListItem,
      CodeMirrorBlock,
      Markdown,
      TableKit.configure({ table: { resizable: false } }),
      LooparImage,
      TaskList,
      SoftBreakTaskItem.configure({ nested: true }),
      // Before RawHtmlBlock: an element tag is HTML too.
      LooparElement,
      SlashCommand,
      RawHtmlBlock,
      RawHtmlInline,
      Alert,
      Placeholder.configure({ placeholder: placeholder || __("Start writing… Type / for blocks and Loopar elements") }),
    ],
    content: value,
    contentType: "markdown",
    editorProps: {
      attributes: { class: `loopar-tiptap wmde-markdown wmde-markdown-color lp-markdown ${CONTENT_CLASS} focus:outline-none` },
      // Double click on an image: its dialog (link, alt, title).
      handleDoubleClickOn: (view, pos, node) => {
        if (node.type.name !== "image" || !view.editable) return false;
        view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
        editImage(view, library.current);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => schedule(() => e.getMarkdown()),
    onBlur: () => flush(),
  });

  // Shown once its content is as tall as the rendered view (its node views,
  // Loopar elements included, have drawn), or after a moment at most.
  useEffect(() => {
    if (!editor || ready) return;
    let frame = 0;
    const started = performance.now();
    const check = () => {
      const view = viewRef.current?.offsetHeight || 0;
      const content = contentRef.current?.offsetHeight || 0;
      if ((content && content >= view - 2) || performance.now() - started > READY_TIMEOUT) return setReady(true);
      frame = requestAnimationFrame(check);
    };
    frame = requestAnimationFrame(check);
    return () => cancelAnimationFrame(frame);
  }, [editor, ready]);

  // A value that changed outside the editor (not its own edit): load it.
  useEffect(() => {
    if (!editor || pending.current || value === emitted.current) return;
    emitted.current = value;
    editor.commands.setContent(value || "", { contentType: "markdown", emitUpdate: false });
  }, [editor, value]);

  const setSource = (markdown: string) => {
    setSourceText(markdown);
    schedule(() => markdown);
  };

  const switchMode = (next: "rich-text" | "source") => {
    if (next === mode) return;
    flush();
    // Back to the editor with what was typed in the source.
    if (next === "rich-text" && editor) editor.commands.setContent(emitted.current || "", { contentType: "markdown", emitUpdate: false });
    if (next === "source") setSourceText(emitted.current || "");
    setMode(next);
  };

  return (
    <div className={cn("no-drag rounded-md border bg-card", className)}>
      <div className="flex gap-0 border-b px-2">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => switchMode(m.id as any)}
            className={cn(
              "relative flex items-center gap-1.5 px-4 py-3 text-sm font-medium",
              mode === m.id ? "text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
            )}
          >
            <span>{m.icon}</span>
            <span className="hidden text-[13px] sm:inline">{__(m.label)}</span>
            {mode === m.id && <span className="absolute -bottom-px left-0 right-0 h-0.5 rounded-t-sm bg-primary" />}
          </button>
        ))}
        <span className="ml-auto self-center rounded bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">Tiptap</span>
      </div>

      {mode === "source" ? (
        <>
          {!readOnly && <Toolbar editor={editor} source={sourceView} library={library.current} />}
          <MarkdownSource value={source} onChange={setSource} onBlur={flush} onView={(v) => (sourceView.current = v)} readOnly={readOnly} />
        </>
      ) : (
        <>
          {!readOnly && <Toolbar editor={editor} library={library.current} />}
          {editor && !readOnly && (
            <BubbleMenu editor={editor} shouldShow={textSelected} className="flex gap-0.5 rounded-md border bg-popover p-1 shadow-md">
              <MenuButton editor={editor} icon={Bold} label="Bold" run={(c) => c.toggleBold()} active="bold" />
              <MenuButton editor={editor} icon={Italic} label="Italic" run={(c) => c.toggleItalic()} active="italic" />
              <MenuButton editor={editor} icon={Code} label="Code" run={(c) => c.toggleCode()} active="code" />
              <MenuButton editor={editor} icon={Link2} label="Link" run={(c) => setLink(editor, c)} active="link" />
            </BubbleMenu>
          )}
          {editor && !readOnly && <TableMenu editor={editor} />}
          <div className="relative">
            {!ready && <div ref={viewRef}><MarkdownView source={value} className={CONTENT_CLASS} /></div>}
            <div ref={contentRef} className={cn(!ready && "pointer-events-none invisible absolute inset-x-0 top-0")} aria-hidden={!ready || undefined}>
              <EditorContent editor={editor} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// Only over selected text: not over a selected block (an element, an image).
const textSelected = ({ editor, state }) =>
  !state.selection.empty && !(state.selection instanceof NodeSelection) && !editor.isActive("table");

/**
 * The image dialog: a new image at the cursor or, with an image selected,
 * that image's link, alt and title.
 */
function editImage(view: any, library: ImageLibrary = null) {
  const { selection } = view.state;
  const selected = selection instanceof NodeSelection && selection.node.type.name === "image" ? selection : null;
  const initial = selected ? selected.node.attrs : { alt: view.state.doc.textBetween(selection.from, selection.to, " ") };
  openImageDialog(initial, (image) => {
    const { state } = view;
    const tr = selected
      ? state.tr.setNodeMarkup(selected.from, undefined, { ...selected.node.attrs, ...image })
      : state.tr.replaceSelectionWith(state.schema.nodes.image.create(image));
    view.dispatch(tr.scrollIntoView());
    view.focus();
  }, library);
}

function setLink(editor: any, chain: any) {
  const previous = editor.getAttributes("link").href || "";
  const href = window.prompt(__("Link URL (empty to remove)"), previous);
  if (href === null) return chain;
  return href ? chain.extendMarkRange("link").setLink({ href }) : chain.extendMarkRange("link").unsetLink();
}

/**
 * A toolbar action: `run` on the rich editor, `source` on the Markdown view's
 * text. Without `source` it isn't offered in the Markdown view.
 */
type Tool = { icon: any; label: string; run: (chain: any) => any; source?: (view: any) => void; active?: string; activeAttrs?: Record<string, any> };

function MenuButton({ editor, icon: Icon, label, run, active, activeAttrs }: Record<string, any>) {
  // Only this button renders when its state changes, not the whole editor.
  const isActive = useEditorState({ editor, selector: ({ editor: e }) => (active ? e.isActive(active, activeAttrs) : false) });
  return <ToolButton icon={Icon} label={label} active={isActive} onClick={() => run(editor.chain().focus()).run()} />;
}

function ToolButton({ icon: Icon, label, active, onClick }: Record<string, any>) {
  return (
    <button
      type="button"
      title={__(label)}
      aria-label={__(label)}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn("inline-flex size-8 items-center justify-center rounded hover:bg-accent", active && "bg-accent text-primary")}
    >
      <Icon className="size-4" />
    </button>
  );
}

const Sep = () => <span className="mx-1 h-5 w-px self-center bg-border" />;

const TOOLS = (editor: any, library: ImageLibrary = null): (Tool | "|")[] => [
  { icon: Undo2, label: "Undo", run: (c) => c.undo(), source: src.sourceUndo },
  { icon: Redo2, label: "Redo", run: (c) => c.redo(), source: src.sourceRedo },
  "|",
  { icon: Bold, label: "Bold", run: (c) => c.toggleBold(), active: "bold", source: (v) => src.wrap(v, "**") },
  { icon: Italic, label: "Italic", run: (c) => c.toggleItalic(), active: "italic", source: (v) => src.wrap(v, "*") },
  { icon: Underline, label: "Underline", run: (c) => c.toggleUnderline(), active: "underline", source: (v) => src.wrap(v, "<u>", "</u>") },
  { icon: Strikethrough, label: "Strikethrough", run: (c) => c.toggleStrike(), active: "strike", source: (v) => src.wrap(v, "~~") },
  { icon: Code, label: "Code", run: (c) => c.toggleCode(), active: "code", source: (v) => src.wrap(v, "`", "`", "code") },
  "|",
  { icon: Pilcrow, label: "Paragraph", run: (c) => c.setParagraph(), active: "paragraph", source: (v) => src.setLineMark(v, "") },
  { icon: Heading1, label: "Heading 1", run: (c) => c.toggleHeading({ level: 1 }), active: "heading", activeAttrs: { level: 1 }, source: (v) => src.setLineMark(v, "# ") },
  { icon: Heading2, label: "Heading 2", run: (c) => c.toggleHeading({ level: 2 }), active: "heading", activeAttrs: { level: 2 }, source: (v) => src.setLineMark(v, "## ") },
  { icon: Heading3, label: "Heading 3", run: (c) => c.toggleHeading({ level: 3 }), active: "heading", activeAttrs: { level: 3 }, source: (v) => src.setLineMark(v, "### ") },
  "|",
  { icon: List, label: "Bullet list", run: (c) => c.toggleBulletList(), active: "bulletList", source: (v) => src.setLineMark(v, "- ") },
  { icon: ListOrdered, label: "Numbered list", run: (c) => c.toggleOrderedList(), active: "orderedList", source: (v) => src.setLineMark(v, (i) => `${i + 1}. `) },
  { icon: ListChecks, label: "Task list", run: (c) => c.toggleTaskList(), active: "taskList", source: (v) => src.setLineMark(v, "- [ ] ") },
  { icon: Quote, label: "Quote", run: (c) => c.toggleBlockquote(), active: "blockquote", source: (v) => src.setLineMark(v, "> ") },
  { icon: SquareCode, label: "Code block", run: (c) => c.toggleCodeBlock(), active: "codeBlock", source: (v) => src.insertBlock(v, "```ts\ncode\n```", "code") },
  { icon: Info, label: "Alert", run: (c) => c.toggleAlert("NOTE"), active: "alert", source: (v) => src.insertBlock(v, "> [!NOTE]\n> text", "text") },
  "|",
  { icon: Link2, label: "Link", run: (c) => setLink(editor, c), active: "link", source: (v) => src.link(v) },
  {
    icon: ImageIcon, label: "Image",
    run: (c) => { editImage(editor.view, library); return c; },
    active: "image",
    source: (v) => src.image(v, library),
  },
  { icon: Table, label: "Table", run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }), source: (v) => src.insertBlock(v, src.TABLE, "Column 1") },
  { icon: Minus, label: "Divider", run: (c) => c.setHorizontalRule(), source: (v) => src.insertBlock(v, "---") },
];

/**
 * The same toolbar in both views: on the rich editor (with the active marks
 * lit) or, given `source`, on the Markdown view's text.
 */
function Toolbar({ editor, source, library }: { editor: any; source?: { current: any }; library?: ImageLibrary }) {
  const tools = TOOLS(editor, library);
  return (
    <div className="flex flex-wrap items-center gap-0.5 border-b px-2 py-1">
      {tools.map((tool, i) => tool === "|"
        ? <Sep key={i} />
        : source
          ? tool.source && <ToolButton key={tool.label} icon={tool.icon} label={tool.label} onClick={() => source.current && tool.source!(source.current)} />
          : editor
            ? <MenuButton key={tool.label} editor={editor} {...tool} />
            : <ToolButton key={tool.label} icon={tool.icon} label={tool.label} />)}
    </div>
  );
}

export default TiptapMarkdownEditor;
