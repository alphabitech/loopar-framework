import { createSignal, For, onCleanup, onSettled, Show } from "solid-js";
import { useComponentDefaults } from "./base/ComponentDefaults";
import { Preview } from "./markdown/preview.tsx";
import { useDesigner } from "@context/designer-context";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

export { Preview };

type ViewMode = "rich-text" | "source";

const VIEW_MODES: { id: ViewMode; label: string; icon: string }[] = [
  { id: "rich-text", label: "Editor", icon: "✏️" },
  { id: "source", label: "Markdown", icon: "📝" },
];

function EditorTabs(props: { current: ViewMode; onChange: (mode: ViewMode) => void; showIcons?: boolean; showLabels?: boolean }) {
  return (
    <div class="flex gap-0 rounded-t-md border-b border-border bg-card px-2">
      <For each={VIEW_MODES}>{(mode) => (
        <button
          type="button"
          onClick={() => props.onChange(mode.id)}
          class={cn(
            "relative flex cursor-pointer items-center gap-1.5 border-none bg-transparent px-4 py-3 text-sm font-medium transition-all duration-150",
            props.current === mode.id ? "text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
          )}
        >
          <Show when={props.showIcons !== false}><span class="text-sm">{mode.icon}</span></Show>
          <Show when={props.showLabels !== false}><span class="hidden text-[13px] sm:inline">{__(mode.label)}</span></Show>
          <Show when={props.current === mode.id}>
            <span class="absolute bottom-[-1px] left-0 right-0 h-0.5 rounded-t-sm bg-primary" />
          </Show>
        </button>
      )}</For>
    </div>
  );
}

/**
 * Milkdown (Crepe) rich-text editor on a host element. Loaded on demand: the
 * editor, ProseMirror and CodeMirror stay out of pages that only show markdown.
 */
function RichText(props: { value: string; readOnly?: boolean; placeholder?: string; onChange: (value: string) => void }) {
  let host!: HTMLDivElement;
  let crepe: any = null;
  let disposed = false;

  onSettled(() => {
    (async () => {
      const [{ Crepe }] = await Promise.all([
        import("@milkdown/crepe"),
        import("@milkdown/crepe/theme/common/style.css"),
        import("@milkdown/crepe/theme/frame.css"),
      ]);
      if (disposed) return;
      crepe = new Crepe({
        root: host,
        defaultValue: props.value || "",
        features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false },
        featureConfigs: {
          [Crepe.Feature.Placeholder]: { text: props.placeholder || __("Start writing...") },
          [Crepe.Feature.ImageBlock]: { onUpload: async (file: File) => URL.createObjectURL(file) },
        },
      });
      crepe.on((listener) => {
        // Milkdown rewrites the text it was given (whitespace, list markers…)
        // when it loads: that is not an edit, so it never reaches the form.
        listener.markdownUpdated((_ctx, markdown: string, prev: string) => {
          if (prev != null && markdown !== prev) props.onChange(markdown);
        });
      });
      await crepe.create();
      if (disposed) return void crepe.destroy();
      crepe.setReadonly(!!props.readOnly);
    })();
  });

  onCleanup(() => {
    disposed = true;
    crepe?.destroy();
  });

  return <div ref={host} class="lp-milkdown min-h-[200px]" />;
}

/**
 * Markdown editor: rich text (Milkdown) or the raw source. The mode is kept
 * per element in localStorage. Out of the editing surface (a page shown in
 * the designer, the server render) it shows the rendered markdown.
 */
export default function MarkdownEditor(props?) {
  const defaults = useComponentDefaults(props);
  const designer = useDesigner();
  const storageKey = `markdown_viewmode_${props.node}`;
  const [mounted, setMounted] = createSignal(false, { ownedWrite: true });
  const [mode, setMode] = createSignal<ViewMode>("rich-text", { ownedWrite: true });
  // The text as last written here: switching modes starts from it.
  let current = defaults.data.value || "";

  onSettled(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved === "source" || saved === "rich-text") setMode(saved);
    } catch {}
    setMounted(true);
  });

  const write = (value: string) => {
    current = value;
    defaults.set("value", value);
    setTimeout(() => props.onChange?.(value));
  };

  const changeMode = (next: ViewMode) => {
    try { localStorage.setItem(storageKey, next); } catch {}
    setMode(next);
  };

  return (
    <Show when={mounted() && !(designer.designerMode && !designer.designing)} fallback={<Preview source={defaults.data.value || ""} />}>
      <div class={cn("no-drag", designer.designerMode && "overflow-x-auto")}>
        <div class={cn("overflow-hidden rounded-md border border-border", designer.designerMode && "min-w-[400px]")}>
          <EditorTabs current={mode()} onChange={changeMode} showIcons={props.showTabIcons} showLabels={props.showTabLabels} />
          <Show
            when={mode() === "rich-text"}
            fallback={
              <textarea
                class="block min-h-[260px] w-full resize-y bg-background p-3 font-mono text-sm outline-none"
                value={current}
                readonly={props.readOnly}
                spellcheck={false}
                onInput={(e) => write(e.currentTarget.value)}
              />
            }
          >
            <RichText value={current} readOnly={props.readOnly} placeholder={props.placeholder} onChange={write} />
          </Show>
        </div>
      </div>
    </Show>
  );
}

export { EditorTabs, VIEW_MODES };
