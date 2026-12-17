import type { JSX } from "@solidjs/web";

export default function FileContainer(props: { children?: JSX.Element }) {
  return (
    <div class="h-full w-full overflow-auto bg-background p-4">
      <div class="relative">
        <div class="flex flex-wrap justify-center gap-6">{props.children}</div>
      </div>
    </div>
  );
}
