import { createSignal, Show } from "solid-js";
import { useTable } from "./table-context";
import { useWorkspace } from "@workspace/workspace-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@cn/components/ui/dropdown-menu";
import { Checkbox } from "@cn/components/ui/checkbox";
import { ChevronDownIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { ImportDialog } from "./ImportDialog";
import { BulkEditDialog } from "./BulkEditDialog";

export function DropdownListGridActions(props?) {
  const table = useTable();
  const workspace = useWorkspace();
  const Document = () => workspace.__META__.Document;
  const entity = () => Document()?.Entity?.name;
  const award = (...args) => workspace.award(...args);
  const [importing, setImporting] = createSignal(false);
  const [editing, setEditing] = createSignal(false);
  const canBulkEdit = () => !!table.exportCsv && !!props.deleteOnServer && !Document()?.Entity?.read_only
    && (!!award(entity(), "update") || (!!Document()?.workflow && !!award(entity(), "transition")));
  // Records of a read-only entity come from the app's flows, not from a file.
  const canImport = () => !!table.exportCsv && !!props.deleteOnServer && !Document()?.Entity?.read_only && !!award(entity(), "import");

  return (
    <>
      <Show when={importing()}><ImportDialog open={importing()} onOpenChange={setImporting} /></Show>
      <Show when={editing()}><BulkEditDialog open={editing()} onOpenChange={setEditing} /></Show>
      <DropdownMenu placement="bottom-start">
        <div class="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 py-2 px-2">
          <Checkbox
            checked={table.selectorAllStatus === true}
            indeterminate={table.selectorAllStatus === "indeterminate"}
            onCheckedChange={table.selectAllVisibleRows}
          />
          <DropdownMenuTrigger as="div" class="flex flex-row pl-2 items-center p-1 cursor-pointer">
            <Show when={table.selectedCount > 0}>
              <p class="flex items-center justify-center">{__("Selected")} {table.selectedCount}</p>
            </Show>
            <ChevronDownIcon class="ml-1" />
          </DropdownMenuTrigger>
        </div>
        <DropdownMenuContent class="w-56">
          <DropdownMenuLabel>{__("Actions")}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <DropdownMenuItem disabled={table.rowsCount === table.selectedCount} onSelect={() => table.selectAllVisibleRows(true)}>
              {__("Select All")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={table.selectedCount <= 0} onSelect={() => table.selectAllVisibleRows(false)}>
              {__("Unselect All")}
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuGroup>
            <Show when={!!table.exportCsv && !!props.deleteOnServer && !!award(entity(), "export")}>
              <DropdownMenuItem onSelect={() => table.exportCsv()}>
                {table.selectedCount > 0 ? __("Export selected (CSV)") : __("Export all (CSV)")}
              </DropdownMenuItem>
            </Show>
            <Show when={canBulkEdit()}>
              <DropdownMenuItem disabled={table.selectedCount <= 0} onSelect={() => setEditing(true)}>
                {__("Edit selected…")}
              </DropdownMenuItem>
            </Show>
            <Show when={canImport()}>
              <DropdownMenuItem onSelect={() => setImporting(true)}>{__("Import CSV…")}</DropdownMenuItem>
            </Show>
            <Show when={!!award(entity(), "bulkDelete")}>
              <DropdownMenuItem disabled={table.selectedCount <= 0} onSelect={() => table.bulkRemove(props.deleteOnServer)}>
                {__("Bulk Remove")}
              </DropdownMenuItem>
            </Show>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
