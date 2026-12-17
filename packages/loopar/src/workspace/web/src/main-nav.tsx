import { createMemo, For } from "solid-js";
import { Dynamic } from "@solidjs/web";
import { Logo } from './logo';
import { Menu as HamburgerMenuIcon, X as Cross1Icon } from "@@tools/icons";
import { useWorkspace } from "@workspace/workspace-context";
import { Link } from "@link";
import { __ } from "@global/i18n";

/**
 * URL segment of a menu link: "About Us" → "about-us". The router matches
 * links ignoring case, spaces, dashes and underscores, so labels can be
 * written for people and still give clean addresses.
 */
export const menuPath = (link?) => encodeURIComponent(String(link ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-"));

export function MainNav() {
  const workspace = useWorkspace();

  const handleSetOpenNav = (e?) => {
    e.preventDefault();
    e.stopPropagation();
    workspace.setOpenNav(!workspace.openNav);
  };

  return (
    <div class="flex min-w-[180px] items-center">
      <button onClick={handleSetOpenNav} aria-label={__("Menu")}>
        <Dynamic component={workspace.openNav ? Cross1Icon : HamburgerMenuIcon} class="h-11 w-11 text-primary" />
      </button>
      <Logo variant="mobile" />
    </div>
  );
}

const ROUNDED = { sm: "rounded-sm", md: "rounded-md", lg: "rounded-lg", full: "rounded-full" };

export function MenuItems(props: { half?: "first" | "second" | null; class?: string }) {
  const workspace = useWorkspace();
  const webApp = () => workspace.webApp;
  const menuItems = createMemo(() => (webApp().menu_items || []).filter(item => !item.parent_menu && !item.router_only));
  const rounded = () => ROUNDED[webApp().rounded] || "rounded-md";

  const items = () => {
    const all = menuItems();
    if (props.half === "first") return all.slice(0, Math.ceil(all.length / 2));
    if (props.half === "second") return all.slice(Math.ceil(all.length / 2));
    return all;
  };

  return (
    <nav class={`flex flex-row items-center text-sm gap-2 ${props.class || ""}`}>
      <For each={items()}>
        {(item) => (
          <Link
            class={`transition-colors px-6 py-1 ${rounded()} ${!webApp().solid ? 'focus:bg-transparent hover:bg-transparent bg-transparent' : ''}`}
            active={workspace.activeParentMenu === item.page}
            to={`/${menuPath(item.link)}`}
          >
            {__(item.link)}
          </Link>
        )}
      </For>
    </nav>
  );
}
