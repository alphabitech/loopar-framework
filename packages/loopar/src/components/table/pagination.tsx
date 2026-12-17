import { For } from "solid-js";
import { Button } from "@cn/components/ui/button";
import { ChevronLeftIcon, ChevronRightIcon } from "@@tools/icons";
import { useTable } from "./table-context";
import { __ } from "@global/i18n";

export function Pagination() {
  const table = useTable();
  const p = () => table.pagination || {};

  const pages = () => {
    const { page, totalPages } = p();
    const maxPagesToShow = 5;
    if (totalPages <= maxPagesToShow) return new Array(totalPages || 0).fill(undefined).map((_, i) => i + 1);

    const out = [];
    const half = Math.floor(maxPagesToShow / 2);
    let startPage = page - half;
    let endPage = page + half;

    if (startPage <= 0) {
      endPage = maxPagesToShow;
      startPage = 1;
    } else if (endPage > totalPages) {
      endPage = totalPages;
      startPage = totalPages - maxPagesToShow + 1;
    }

    if (startPage > 1) {
      out.push(1);
      startPage > 2 && out.push("...");
    }
    for (let i = startPage; i <= endPage; i++) out.push(i);
    if (endPage < totalPages) {
      endPage < totalPages - 1 && out.push("...");
      out.push(totalPages);
    }
    return out;
  };

  const initial = () => (p().page - 1) * p().pageSize + 1;
  const final = () => (p().page * p().pageSize > p().totalRecords ? p().totalRecords : p().page * p().pageSize);

  return (
    <div class="flex-col-2 justify-content flex flex-row border bg-slate-100/80 py-2 pr-2 dark:bg-slate-900/60">
      <div class="w-full p-3 pt-4">
        {__("Showing {0} to {1} of {2} entries", [initial(), final(), p().totalRecords])}
      </div>
      <div class="w-full">
        <ul class="flex flex-row justify-end gap-1">
          <li class={p().totalPages <= 1 || p().page === 1 ? "disabled" : ""}>
            <Button variant="ghost" onClick={() => table.setPage(p().page - 1)}><ChevronLeftIcon /></Button>
          </li>
          <For each={pages()}>
            {(page) => (
              <Button onClick={() => page !== "..." && table.setPage(page)} variant={page === p().page ? "destructive" : "ghost"}>
                {page}
              </Button>
            )}
          </For>
          <li class={p().page >= p().totalPages || p().totalPages <= 1 ? "disabled" : ""}>
            <Button variant="ghost" onClick={() => table.setPage(p().page + 1)}><ChevronRightIcon /></Button>
          </li>
        </ul>
      </div>
    </div>
  );
}
