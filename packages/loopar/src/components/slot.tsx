import { Show } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { useViewOptions } from "@loopar/document";
import { useDesigner } from "@context/designer-context";
import { Plug } from "@@tools/icons";
import { __ } from "@global/i18n";

/** A hole the view fills at runtime with one of its `slots` (useViewOptions). */
export default function MetaSlot(props?) {
  const viewOptions = useViewOptions();
  const designer = useDesigner();
  const ref = () => props.data?.name;

  return (
    <Show
      when={!designer.designerMode}
      fallback={
        <div class="box-border flex w-full items-center gap-2 rounded-md border-[1.5px] border-dashed border-border bg-secondary px-3 py-1.5">
          <Plug size={14} class="shrink-0 text-muted-foreground" />
          <span class="font-mono text-xs text-muted-foreground">
            {__("slot:")} <strong class="font-medium text-foreground">{ref()}</strong>
          </span>
          <span class="ml-auto whitespace-nowrap text-[11px] text-muted-foreground/70">{__("runtime only")}</span>
        </div>
      }
    >
      <Dynamic component={viewOptions.slots?.[ref()]} {...props} />
    </Show>
  );
}

MetaSlot.metaFields = () => [{
  group: "form",
  elements: {
    name: { element: INPUT, data: { label: "Slot name", description: "Key of the component the view provides for this slot (useViewOptions slots)." } },
    writable: { element: SWITCH, data: { label: "Stores a value", description: "Creates a column so the slot's component can save a value with the record." } },
  },
}];
