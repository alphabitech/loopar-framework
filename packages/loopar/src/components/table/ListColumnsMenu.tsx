import { createMemo, For, Show } from "solid-js";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { Columns3Icon } from "@@tools/icons";
import { listColumnChoices, resolveListColumns } from "@global/list-settings";
import { __ } from "@global/i18n";
import { useTable } from "./table-context";
import { titleFieldsOf } from "./list-columns.ts";

/**
 * Which columns the user sees in this list: the entity's list columns can be
 * hidden, any other plain field can be added. Saved per user
 * (global/list-settings.ts).
 */
export function ListColumnsMenu() {
  const table = useTable();

  const state = createMemo(() => {
    const fields = table.baseColumns();
    // Title fields live in the title column, which is always shown.
    const titleFields = titleFieldsOf(table.Document?.Entity);
    return {
      choices: listColumnChoices(fields).filter((c) => !titleFields.includes(c.field.data.name)),
      visible: new Set(resolveListColumns(fields, table.listSettings).map((col) => col.data.name)),
    };
  });

  const without = (list?, name?) => list.filter((n) => n !== name);

  const toggle = ({ field, isDefault }: Record<string, any>, checked?) => {
    const name = field.data.name;
    const settings = table.listSettings;
    if (isDefault) {
      const hidden = without(settings.hidden, name);
      return table.saveListSettings({ hidden: checked ? hidden : [...hidden, name] });
    }
    const shown = without(settings.shown, name);
    // A column added by the user needs its values: fetch the list again.
    return table.saveListSettings({ shown: checked ? [...shown, name] : shown }, { reload: checked });
  };

  const customized = () => {
    const s = table.listSettings;
    return s.order.length > 0 || s.hidden.length > 0 || s.shown.length > 0 || Object.keys(s.widths).length > 0;
  };

  return (
    <Show when={table.saveListSettings && state().choices.length > 0}>
      <DropdownMenu placement="bottom-end">
        <DropdownMenuTrigger
          as="button"
          type="button"
          title={__("Columns")}
          aria-label={__("Columns")}
          class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-input bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Columns3Icon class="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent class="max-h-96 w-56 overflow-y-auto">
          <DropdownMenuLabel>{__("Columns")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <For each={state().choices}>
            {(choice) => {
              const name = choice.field.data.name;
              return (
                <DropdownMenuCheckboxItem
                  checked={state().visible.has(name)}
                  onChange={(checked) => toggle(choice, !!checked)}
                  // Keep the menu open: several columns are usually changed at once.
                  closeOnSelect={false}
                >
                  <span class="truncate">{__(choice.field.data.label || name)}</span>
                </DropdownMenuCheckboxItem>
              );
            }}
          </For>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={!customized()}
            onSelect={() => table.saveListSettings({ order: [], hidden: [], shown: [], widths: {} })}
          >
            {__("Reset columns")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </Show>
  );
}
