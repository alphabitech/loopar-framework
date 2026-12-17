import type { JSX } from "@solidjs/web";
import { AlertTriangleIcon } from "@@tools/icons";

export function EmptyTable(props: { children?: JSX.Element }) {
  return (
    <div class="flex flex-col bg-background w-full p-3 items-center">
      <AlertTriangleIcon class="w-10 h-10" />
      <div class="text-lg">{props.children || "No rows to Show"}</div>
    </div>
  );
}
