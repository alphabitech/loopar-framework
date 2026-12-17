import { createSignal, For, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Link } from "@link";
import { Button } from "@cn/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@cn/components/ui/popover";
import { MoreHorizontalIcon, PencilIcon, EyeIcon, PrinterIcon, Trash2Icon } from "@@tools/icons";
import { canOn } from "@context/permissions";
import { useViewOptions } from "@loopar/document";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

const Entry = (props: { children?: JSX.Element; class?: string }) => (
  <div class={cn("lp-toolbar-menu-item flex empty:hidden [&>*]:w-full [&>*]:justify-start", props.class)}>{props.children}</div>
);

/**
 * `onEdit(row)`: the view opens the record itself (e.g. in a modal) instead of navigating to it.
 * `rowActions` (view option): `{ key: node | () => node }` per row, or a function of the row.
 */
export function RowMenu(props: { row: any; Entity?: any; onDelete?: (row: any) => void; onEdit?: (row: any) => void }) {
  const [open, setOpen] = createSignal(false);
  const options = useViewOptions();
  const Entity = () => props.Entity || {};

  const custom = () => Object.entries((typeof options.rowActions === "function" ? options.rowActions(props.row) : options.rowActions) || {})
    .filter(([, node]) => node);

  const name = () => encodeURIComponent(props.row.name);
  const canEdit = () => !Entity().read_only && canOn(Entity().name, "update", props.row);
  const canPrint = () => !Entity().is_single && !Entity().is_builder && canOn(Entity().name, "print", props.row);
  const canDelete = () => canOn(Entity().name, "delete", props.row);

  return (
    <Popover open={open()} onOpenChange={setOpen} placement="bottom-end">
      <PopoverTrigger
        as={Button}
        variant="ghost"
        class={cn(
          "h-8 w-8 p-0",
          "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100",
          "focus-visible:opacity-100 data-[expanded]:opacity-100",
        )}
        aria-label={__("Row actions")}
        title={__("Actions")}
      >
        <MoreHorizontalIcon />
      </PopoverTrigger>
      <PopoverContent
        class="flex w-auto min-w-44 flex-col items-stretch gap-1 p-1"
        // Close after the action's own handler ran; no focus return (it would dismiss a confirm dialog).
        onClick={(e) => { if ((e.target as HTMLElement).closest?.("button, a")) setOpen(false); }}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <For each={custom()}>{([, node]) => <Entry>{typeof node === "function" ? (node as () => JSX.Element)() : node as JSX.Element}</Entry>}</For>
        <Show when={custom().length > 0}><div role="separator" class="my-1 h-px bg-border" /></Show>

        <Entry>
          <Show
            when={canEdit()}
            fallback={<Link variant="ghost" to={`view?name=${name()}`}><EyeIcon />{__("View")}</Link>}
          >
            <Show when={props.onEdit} fallback={<Link variant="ghost" to={`update?name=${name()}`}><PencilIcon />{__("Edit")}</Link>}>
              <Button variant="ghost" onClick={() => props.onEdit(props.row)}><PencilIcon />{__("Edit")}</Button>
            </Show>
          </Show>
        </Entry>
        <Show when={canPrint()}>
          <Entry>
            <Link variant="ghost" to={`print?name=${name()}`}><PrinterIcon />{__("Print")}</Link>
          </Entry>
        </Show>
        <Show when={canDelete()}>
          <Entry>
            <Button variant="ghost" class="text-red-500 hover:text-red-500" onClick={(e) => { e.preventDefault(); props.onDelete?.(props.row); }}>
              <Trash2Icon />{__("Delete")}
            </Button>
          </Entry>
        </Show>
      </PopoverContent>
    </Popover>
  );
}
