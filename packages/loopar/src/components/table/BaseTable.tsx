import { useTable } from "./table-context";
import { Pagination } from "./pagination.tsx";

import {SimpleTable} from "./SimpleTable.tsx";
function BaseTable(props?) {
  const {rows} = useTable();

  return (
    <div className="flex flex-col gap-2">
      <div className="border">
        <SimpleTable
          rows={rows}
          columns={props.columns}
          footer={props.footer}
          totals={props.totals}
          rowTemplate={props.rowTemplate}
          onResize={props.onResize}
          onReorder={props.onReorder}
        />
      </div>
      <div className="">
        {props.hasPagination && <Pagination />}
        {props.footer}
      </div>
    </div>
  );
}

export default BaseTable;