import { withRoot } from "./base/with-root.tsx";
import { createEffect, createMemo, createSignal, onCleanup, onSettled, Show } from "solid-js";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { Code, Copy, Check } from "@@tools/icons";
import loopar from "loopar";
import { useDesigner, DesignerContext } from "@context/designer-context";
import { FormWrapper } from "@form-provider";

import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { json } from '@codemirror/lang-json';
import { bracketMatching, foldGutter, foldKeymap } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { keymap } from '@codemirror/view';
import { markdownToHtml } from "markdown/html";
import "markdown/markdown.css";
import MetaComponent from "@meta-component";
import { __ } from "@global/i18n";

function CodeMirrorEditor(props: { value: string; onChange: (value: string) => void }) {
  let host!: HTMLDivElement;
  let view: EditorView | null = null;
  let internal = false;

  onSettled(() => {
    const updateListener = EditorView.updateListener.of((update) => {
      if (update.docChanged && !internal) props.onChange?.(update.state.doc.toString());
    });

    view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: props.value || "",
        extensions: [
          lineNumbers(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          history(),
          foldGutter(),
          bracketMatching(),
          closeBrackets(),
          json(),
          keymap.of([...defaultKeymap, ...historyKeymap, ...closeBracketsKeymap, ...foldKeymap]),
          updateListener,
          EditorView.lineWrapping,
          EditorView.theme({
            "&": { height: "100%", fontSize: "13px" },
            ".cm-scroller": {
              overflow: "auto",
              fontFamily: "ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Monaco, Consolas, monospace",
            },
            ".cm-content": { padding: "16px 0" },
            ".cm-line": { padding: "0 16px" },
          }),
        ],
      }),
    });

    return () => view?.destroy();
  });

  // A value set from outside replaces the editor's text.
  createEffect(
    () => props.value,
    (value) => {
      if (!view) return;
      const current = view.state.doc.toString();
      if (value === current) return;
      internal = true;
      view.dispatch({ changes: { from: 0, to: current.length, insert: value || "" } });
      internal = false;
    },
  );

  return <div ref={host} class="h-full w-full overflow-hidden" />;
}

/** Highlighted, numbered JSON (the markdown pipeline's code highlighting). */
function CodePreview(props: { code: string }) {
  const html = createMemo(() => markdownToHtml("```json showLineNumbers\n" + (props.code || "") + "\n```"));
  return <div class="wmde-markdown h-full overflow-auto bg-transparent text-sm [&_pre]:m-0 [&_pre]:h-full [&_pre]:bg-transparent" innerHTML={html()} />;
}

const formatJSON = (jsonString?: string) => {
  try {
    const parsed = loopar.utils.JSONparse(jsonString, null);
    if (parsed) return JSON.stringify(parsed, null, 2);
  } catch {}
  return jsonString || "";
};

/** A model's JSON next to what it renders: edited live in the designer. */
function ExampleViewer(props?) {
  const defaults = useComponentDefaults(props);
  const designer = useDesigner();
  const data = (): Record<string, any> => defaults.data;
  const [copied, setCopied] = createSignal(false, { ownedWrite: true });
  const [liveValue, setLiveValue] = createSignal(data().value || "", { ownedWrite: true });
  let debounce: ReturnType<typeof setTimeout> | undefined;

  createEffect(() => data().value, (value) => { setLiveValue(value || ""); });
  onCleanup(() => clearTimeout(debounce));

  const formatted = createMemo(() => formatJSON(liveValue()));

  const copy = async () => {
    await navigator.clipboard.writeText(formatted());
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const change = (value: string) => {
    setLiveValue(value);
    clearTimeout(debounce);
    debounce = setTimeout(() => {
      if (data().value !== value) defaults.set("value", value);
    }, 500);
  };

  const previewElements = createMemo(() => loopar.utils.JSONparse(data().original_value || liveValue(), []));

  return (
    <div class="my-6 overflow-hidden rounded-lg border bg-card">
      <div class="flex items-center justify-between border-b bg-muted/50 px-4 py-2">
        <div class="flex items-center gap-4">
          <Show
            when={data().title}
            fallback={
              <div class="flex items-center gap-2 text-sm text-muted-foreground">
                <Code class="h-4 w-4" />
                <span>{__("Model JSON")}</span>
              </div>
            }
          >
            <h3 class="text-sm font-semibold">{data().title}</h3>
          </Show>
        </div>

        <button
          type="button"
          onClick={copy}
          class="flex items-center gap-1.5 rounded px-2 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Show
            when={copied()}
            fallback={<><Copy class="h-3.5 w-3.5" /><span>{__("Copy")}</span></>}
          >
            <Check class="h-3.5 w-3.5 text-green-500" />
            <span class="text-green-500">{__("Copied!")}</span>
          </Show>
        </button>
      </div>

      <div class="grid h-[500px] grid-cols-1 lg:grid-cols-2">
        <div class="overflow-hidden border-b bg-muted/40 lg:border-b-0 lg:border-r">
          <Show when={designer.designing} fallback={<CodePreview code={formatted()} />}>
            <CodeMirrorEditor value={formatted()} onChange={change} />
          </Show>
        </div>

        <div class="overflow-y-auto bg-background p-4">
          <DesignerContext value={{ designerMode: false }}>
            <FormWrapper __DATA__={{}} formRef={null}>
              <MetaComponent elements={previewElements()} />
            </FormWrapper>
          </DesignerContext>
        </div>
      </div>

      <Show when={data().description}>
        <div class="border-t bg-muted/30 px-4 py-3">
          <p class="text-sm leading-relaxed text-muted-foreground">{data().description}</p>
        </div>
      </Show>
    </div>
  );
}

ExampleViewer.dontHaveMetaElements = ["label", "text"];

ExampleViewer.metaFields = () => {
  return [
    [
      {
        group: "form",
        elements: {
          title: { element: INPUT },
          description: { element: TEXTAREA },
        }
      }
    ]
  ];
};

export default withRoot(ExampleViewer);
