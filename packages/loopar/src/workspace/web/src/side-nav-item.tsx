import { createEffect, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { Dynamic } from "@solidjs/web";
import { Link } from "@link";
import { ChevronDown as ChevronDownIcon, ChevronRight as ChevronRightIcon, Dot as DotFilledIcon } from "@@tools/icons";
import { usePersist } from "@services/persist-state";
import { cn } from "@cn/lib/utils";

export const SideNavItem = (props: {
  children?: JSX.Element;
  Icon?: any;
  path?: string;
  title?: string;
  active?: boolean;
  hasChildren?: boolean;
  isChild?: boolean;
  solid?: boolean;
  class?: string;
}) => {
  const [open, setOpen] = usePersist(() => props.path, props.active, { scope: "workspace" });

  const handleToggleCollapse = (e?) => {
    e.preventDefault();
    e.stopPropagation();

    if (!props.active && props.path) {
      window.location.href = props.path;
    } else {
      setOpen(!open());
    }
  };

  // The branch of the active page opens by itself.
  createEffect(() => props.active, (active) => { if (!open() && active) setOpen(true); }, { defer: true });

  return (
    <>
      <div class="flex items-center w-full">
        <Link
          class={cn(
            'grow whitespace-nowrap leading-6 flex items-center',
            props.isChild && 'border-l-2 rounded-l-none bg-transparent',
            !props.solid && 'focus:bg-transparent hover:bg-transparent bg-transparent',
            props.hasChildren && 'rounded-r-none'
          )}
          to={`${props.path}`}
          active={props.active}
        >
          <span class="flex items-center flex-1">
            <Show when={props.Icon}><Dynamic component={props.Icon} class="mr-2" /></Show>
            <Show when={props.isChild && props.active && !props.hasChildren}>
              <DotFilledIcon class="p-0 m-0 w-7 h-7 inline-block -ml-6 pl-[2px] -mr-1" />
            </Show>
            {props.title}
          </span>
        </Link>
        <Show when={props.hasChildren}>
          <button
            class={cn(
              "px-2 py-1 flex items-center justify-center shrink-0",
              !props.solid && 'hover:bg-transparent',
              props.active && 'text-primary'
            )}
            onClick={handleToggleCollapse}
            type="button"
          >
            <Show when={open()} fallback={<ChevronRightIcon class="transition-transform" />}>
              <ChevronDownIcon class="transition-transform" />
            </Show>
          </button>
        </Show>
      </div>
      <Show when={open()}>{props.children}</Show>
    </>
  );
};
