import { Match, Show, Switch, For } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { BrushIcon, EyeIcon, XIcon, SaveIcon, Undo2, Redo2, Plus, ListTree, SlidersHorizontal, Maximize2 } from "@@tools/icons";
import { cn } from "@cn/lib/utils";
import { Navigator } from "./navigator";
import { useDesigner } from "@context/designer-context";
import { Button as BaseButton } from "@cn/components/ui/button";
import { DesignerForm } from "./designer-form";
import { ElementEditor } from "./element-editor";
import { Separator } from "@cn/components/ui/separator";
import { useDocument, useReserveSidePanel } from "@loopar/document";
import { getNodeKey } from "@global/prune-doc-structure";
import { __ } from "@global/i18n";

const Button = (props: Record<string, any>) => <BaseButton {...props} class={cn("h-10 w-14", props.class)} />;

/** The designer's side panel: undo/redo, preview, save, and the palette, the navigator or the selected element's properties. */
export function Sidebar() {
  const document = useDocument();
  const designer = useDesigner();
  // Fixed on the right: the desk layout keeps room for it and hides the record panel.
  useReserveSidePanel();

  const preferred = () => designer.sidebarView ?? (designer.designerModeType === "editor" ? "properties" : "elements");
  const view = () => (preferred() === "properties" && !designer.updatingElement ? "elements" : preferred());

  // Fixed entries (the buttons keep their DOM); what changes is read where it is shown.
  const VIEWS = [
    { name: "elements", label: () => __("Elements"), Icon: Plus, disabled: () => false },
    { name: "navigator", label: () => __("Navigator"), Icon: ListTree, disabled: () => false },
    { name: "properties", label: () => __("Properties"), Icon: SlidersHorizontal, disabled: () => !designer.updatingElement },
  ];

  const stop = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div
      class="w-sidebar-width mt-header-height pb-header-height border-l border-border bg-background dark:border-border-dark dark:bg-background-dark"
      style={{ position: "fixed", top: "0", right: "0", "z-index": 30, width: "300px", height: "100vh" }}
    >
      <div class="flex h-full w-full flex-col p-1">
        <div class="flex items-center gap-1 pb-1">
          <Button size="icon" variant="secondary" title={__("Undo (Ctrl+Z)")} disabled={!designer.canUndo} onClick={designer.undo}>
            <Undo2 class="h-5 w-5" />
          </Button>
          <Button size="icon" variant="secondary" title={__("Redo (Ctrl+Shift+Z)")} disabled={!designer.canRedo} onClick={designer.redo}>
            <Redo2 class="h-5 w-5" />
          </Button>
          <Button size="icon" variant="secondary" title={designer.previewInline ? __("Design") : __("Preview")}
            onClick={(e) => { stop(e); designer.handleChangeMode(); }}>
            <Show when={designer.previewInline} fallback={<EyeIcon class="h-5 w-5" />}><BrushIcon class="h-5 w-5" /></Show>
          </Button>
          <Button size="icon" variant="secondary" title={__("Save")} onClick={(e) => { stop(e); document.docRef.save(); }}>
            <SaveIcon class="h-5 w-5" />
          </Button>
          <Button size="icon" variant="secondary" class="ml-auto" title={__("Close")} onClick={(e) => { stop(e); document.handleSetSidebarOpen(false); }}>
            <XIcon class="h-5 w-5" />
          </Button>
        </div>
        <Separator />
        <Show when={!designer.previewInline}>
          <div role="tablist" class="grid grid-cols-3 gap-1 py-1">
            <For each={VIEWS}>{(v) => (
              <button
                type="button"
                role="tab"
                aria-selected={view() === v.name ? "true" : "false"}
                disabled={v.disabled()}
                title={v.label()}
                class={cn(
                  "flex min-w-0 items-center justify-center gap-1 rounded-md px-1 py-1.5 text-xs font-medium transition-colors",
                  view() === v.name ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  v.disabled() && "pointer-events-none opacity-40",
                )}
                onClick={() => designer.setSidebarView(v.name)}
              >
                <Dynamic component={v.Icon} class="h-3.5 w-3.5 shrink-0" />
                <span class="truncate">{v.label()}</span>
              </button>
            )}</For>
          </div>
        </Show>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <Switch fallback={<DesignerForm />}>
            <Match when={designer.previewInline}>
              {/* The palette needs the drag-and-drop canvas, which the preview
                  doesn't mount (it renders what gets published). */}
              <div class="flex flex-col items-center gap-3 p-6 text-center text-sm text-muted-foreground">
                <EyeIcon class="h-6 w-6" />
                <p>{__("Preview renders the page as it will be published, in the designer's own width.")}</p>
                <div class="flex flex-wrap justify-center gap-2">
                  <BaseButton variant="secondary" onClick={() => designer.handleChangeMode()}>
                    <BrushIcon class="mr-2 h-4 w-4" />
                    {__("Back to design")}
                  </BaseButton>
                  <BaseButton variant="secondary" onClick={designer.openPreview}>
                    <Maximize2 class="mr-2 h-4 w-4" />
                    {__("Full screen")}
                  </BaseButton>
                </div>
              </div>
            </Match>
            <Match when={view() === "navigator"}><Navigator /></Match>
            <Match when={view() === "properties"}>
              {/* A new selection mounts a new editor. */}
              <For each={[getNodeKey(designer.updatingElement)]}>{() => <ElementEditor />}</For>
            </Match>
          </Switch>
        </div>
      </div>
    </div>
  );
}
