import { For, onSettled, Show } from "solid-js";
import { SideNavItem } from "./side-nav-item";
import { menuPath } from "./main-nav";
import { useWorkspace } from "@workspace/workspace-context";
import { cn } from "@cn/lib/utils";
import { X as Cross1Icon } from "@@tools/icons";
import { __ } from "@global/i18n";

const getActive = (item?, activePage?) => {
  if (item.page == activePage) return true;
  for (const i of item.items) {
    if (getActive(i, activePage)) return true;
  }
  return false;
};

const MenuItemTree = (props: { item: any; isChild?: boolean }) => {
  const workspace = useWorkspace();

  const getParentLink = (parentLink?) => {
    const parent = (workspace.webApp.menu_items || []).find(item => item.link == parentLink);
    if (parent && parent.parent_menu) return getParentLink(parent.parent_menu);
    return parent?.link;
  };

  const getLink = (item?) => {
    const parentLink = getParentLink(item.parent_menu);
    return parentLink ? `/${menuPath(parentLink)}/${menuPath(item.link)}` : `/${menuPath(item.link)}`;
  };

  const treeIsActive = () => getActive(props.item, workspace.activePage);

  return (
    <SideNavItem
      path={getLink(props.item)}
      title={__(props.item.link)}
      class="rounded-md pl-0 pt-0"
      active={treeIsActive()}
      hasChildren={props.item.items.length > 0}
      isChild={props.isChild ?? false}
      solid={workspace.webApp.solid}
    >
      <div class={cn("pl-3", !treeIsActive() && "hidden")}>
        <For each={props.item.items.filter(item => item.router_only != 1).sort((a, b) => a.id - b.id)}>
          {(subItem) => <MenuItemTree item={subItem} isChild={true} />}
        </For>
      </div>
    </SideNavItem>
  );
};

const SideNavRender = (props: { menu: any[] }) => (
  <div class="w-full">
    <For each={props.menu.filter(item => item.router_only != 1)}>
      {(item) => <MenuItemTree item={item} />}
    </For>
  </div>
);

export function SideNav(props: { sideMenuItems: any[]; childMenu?: any[] }) {
  const workspace = useWorkspace();
  const baseClassName = () => `inset-0 z-50 overflow-y-auto bg-popover/90 border-r ${workspace.openNav ? 'w-web-sidebar-width px-2' : 'w-0'}`;

  onSettled(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === "k") workspace.toogleSidebarNav();
      if (e.key === "Escape") workspace.setOpenNav(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const childMenuItems = () => props.sideMenuItems.find(item => item.page === workspace.activeParentMenu)?.items || [];

  return (
    <>
      <div class={cn("fixed", baseClassName(), "lg:hidden")}>
        <Show when={workspace.openNav}>
          <div class="fixed inset-0 backdrop-blur-sm" onClick={() => workspace.setOpenNav(false)} />
          <button
            type="button"
            class="absolute right-5 top-1 z-10 flex h-8 w-8 items-center justify-center text-slate-500 hover:text-slate-600 dark:text-slate-400 dark:hover:text-slate-300"
            tabindex="0"
            onClick={() => workspace.setOpenNav(false)}
          >
            <span class="sr-only">{__("Close navigation")}</span>
            <Cross1Icon />
          </button>
        </Show>
        <div class="relative lg:text-sm lg:leading-6 pt-10 w-full">
          <SideNavRender menu={props.sideMenuItems} />
        </div>
      </div>
      <div class={cn("relative col-start-1 row-start-1 max-lg:hidden", childMenuItems().length === 0 && "hidden")}>
        <div class="absolute inset-0">
          <div class="sticky top-web-header-height bottom-web-header-height left-0 max-h-[calc(100dvh-(var(--spacing)*14.25))] w-2xs overflow-y-auto p-2">
            <SideNavRender menu={childMenuItems()} />
          </div>
        </div>
      </div>
    </>
  );
}
