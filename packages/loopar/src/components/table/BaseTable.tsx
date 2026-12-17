import { Show } from "solid-js";
import { useTable } from "./table-context";
import { Pagination } from "./pagination.tsx";
import { SimpleTable } from "./SimpleTable.tsx";

function BaseTable(props?) {
  const table = useTable();

  return (
    <div class="flex flex-col gap-2">
      <div class="border">
        <SimpleTable
          rows={table.rows}
          columns={props.columns}
          footer={props.footer}
          totals={props.totals}
          rowTemplate={props.rowTemplate}
          onResize={props.onResize}
          onReorder={props.onReorder}
        />
      </div>
      <div>
        <Show when={props.hasPagination}><Pagination /></Show>
        {props.footer}
      </div>
    </div>
  );
}

export default BaseTable;
