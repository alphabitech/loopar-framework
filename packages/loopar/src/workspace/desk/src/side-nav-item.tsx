import { For, Show } from "solid-js";
import { Link } from "@link";
import { useWorkspace } from "@workspace/workspace-context";
import { useLocation } from "@@tools/router/location";
import { ChevronRightIcon } from "@@tools/icons";
import Icon from "@icon";

export const SideNavItem = (props?) => {
  // A module holding a single document opens it directly (WorkspaceController
  // → `direct`); otherwise its page with the cards of its documents.
  const target = () => props.to || `/desk/${props.path}`;
  const workspace = useWorkspace();
  const location = useLocation();
  // Visibility is decided server-side (WorkspaceController.sidebarData →
  // PermissionManager.canAccessModule): a module is in menu_data only when
  // the user can reach something inside it.

  const active = () => {
    // A page of another app opened from this one: the entry it was opened from stays marked.
    const anchor = typeof props.anchor === "function" ? props.anchor() : props.anchor;
    const at = anchor || location();
    const current = anchor ? anchor.module : workspace.activeModule;
    const moduleName = decodeURIComponent(at?.pathname.split("/")[2] || "");
    const submodules = props.submodules || [];
    // A submodule (its page or any of its documents) keeps the parent active.
    return moduleName === props.path || props.path == current || submodules.includes(moduleName) || submodules.includes(current);
  };

  const icon = (cls: string) => (
    <Show when={props.icon} fallback={<ChevronRightIcon class={cls} />}>
      <Icon data={{ icon: props.icon }} class={cls} />
    </Show>
  );

  return (
    <Show
      when={props.compact}
      fallback={
        <Link
          award={false}
          class={`flex w-full items-center justify-start rounded py-1 text-left align-middle ${props.class || ""}`}
          {...(props.path ? props.external || {} : {})}
          to={target()}
          active={active()}
        >
          {/* shrink-0: a long title would squeeze the icon to 0px in the flex row */}
          {icon("mr-2 h-6 w-6 shrink-0")}
          <span class="min-w-0 flex-1 whitespace-normal break-words leading-snug" title={props.title}>{props.title}</span>
        </Link>
      }
    >
      <Link
        award={false}
        to={target()}
        class={`transition-duration-100 h-18 flex w-full flex-col justify-start space-y-0 rounded-full text-left align-middle transition-all h-auto ${props.class || ""}`}
        active={active()}
      >
        {icon("h-6 w-8 shrink-0")}
        <For each={props.title ? props.title.replace(" ", "-").split("-") : []}>
          {(word) => <small class="w-full truncate text-center h-auto">{word}</small>}
        </For>
      </Link>
    </Show>
  );
};
