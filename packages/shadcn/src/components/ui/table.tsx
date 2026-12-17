import { omit } from "solid-js";
import type { ComponentProps } from "@solidjs/web";
import { cn } from "@cn/lib/utils"

const Table = (props: ComponentProps<"table">) => (
  <div class="relative w-full overflow-auto">
    <table class={cn("w-full caption-bottom text-sm", props.class)} {...omit(props, "class")} />
  </div>
)

const TableHeader = (props: ComponentProps<"thead">) => (
  <thead class={cn("[&_tr]:border-b", props.class)} {...omit(props, "class")} />
)

const TableBody = (props: ComponentProps<"tbody">) => (
  <tbody class={cn("[&_tr:last-child]:border-0", props.class)} {...omit(props, "class")} />
)

const TableFooter = (props: ComponentProps<"tfoot">) => (
  <tfoot class={cn("border-t bg-muted/50 font-medium [&>tr]:last:border-b-0", props.class)} {...omit(props, "class")} />
)

const TableRow = (props: ComponentProps<"tr">) => (
  <tr class={cn("border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted", props.class)} {...omit(props, "class")} />
)

const TableHead = (props: ComponentProps<"th">) => (
  <th class={cn("h-12 px-4 text-left align-middle font-medium text-muted-foreground [&:has([role=checkbox])]:pr-0", props.class)} {...omit(props, "class")} />
)

const TableCell = (props: ComponentProps<"td">) => (
  <td class={cn("p-4 align-middle [&:has([role=checkbox])]:pr-0", props.class)} {...omit(props, "class")} />
)

const TableCaption = (props: ComponentProps<"caption">) => (
  <caption class={cn("mt-4 text-sm text-muted-foreground", props.class)} {...omit(props, "class")} />
)

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
