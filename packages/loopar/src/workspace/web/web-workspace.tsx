import { createMemo, createSignal, Show } from "solid-js";
import type { JSX } from "@solidjs/web";
import { useHead } from "@solidjs/web";
import { currentLanguage } from "@global/i18n";
import BaseWorkspace from "@workspace/base/base-workspace";
import { SideNav } from './src/side-nav';
import { TopNav } from "./src/top-nav";
import { useWorkspace } from "@workspace/workspace-context";
import { Markdown } from "@pure-html-block";
import TrafficTracker from "./src/traffic-tracker";
import { ANNOUNCEMENT_HEIGHT } from "./src/announcement-bar";

/** og:locale wants "es_ES"-style tags; a bare language gets its common region. */
const OG_REGION = { en: "US", es: "ES", pt: "BR", fr: "FR", de: "DE", it: "IT", nl: "NL", ca: "ES", ja: "JP", zh: "CN", ko: "KR" };
const ogLocale = (code = "en") => {
  const [lang, region] = code.split("-");
  return `${lang}_${(region || OG_REGION[lang] || lang).toUpperCase()}`;
};

/** The site's head tags: canonical, robots, Open Graph locale, language alternates, generator. */
function useSiteHead() {
  const workspace = useWorkspace();
  useHead(() => {
    const __META__ = workspace.__META__ || {};
    const language = currentLanguage();
    const alternates = __META__.site_languages?.alternates || [];
    const seo: Record<string, any> = __META__.seo || {};
    const tags: any[] = [];
    if (seo.canonical) {
      tags.push({ tag: "link", props: { rel: "canonical", href: seo.canonical }, key: "canonical" });
      tags.push({ tag: "meta", props: { property: "og:url", content: seo.canonical } });
    }
    if (seo.noindex) tags.push({ tag: "meta", props: { name: "robots", content: "noindex, nofollow" } });
    tags.push({ tag: "meta", props: { property: "og:locale", content: ogLocale(language) } });
    for (const a of alternates) {
      if (a.language !== "x-default" && a.language !== language) {
        tags.push({ tag: "meta", props: { property: "og:locale:alternate", content: ogLocale(a.language) }, key: `og-${a.language}` });
      }
      tags.push({ tag: "link", props: { rel: "alternate", hreflang: a.language, href: a.href }, key: `alt-${a.language}` });
    }
    tags.push(
      { tag: "meta", props: { property: "og:type", content: "website" } },
      { tag: "meta", props: { name: "generator", content: "Loopar" } },
      { tag: "meta", props: { name: "framework", content: "Loopar" } },
      { tag: "meta", props: { name: "cms", content: "Loopar CMS" } },
    );
    return tags;
  });
}

function buildMenuTree(menu: any[] = []) {
  const menuMap: Record<string, any> = {};
  menu.forEach(item => { menuMap[item.link] = { ...item, items: [] }; });

  const menuTree = [];
  menu.forEach(item => {
    if (item.parent_menu && menuMap[item.parent_menu]) {
      menuMap[item.parent_menu].items.push(menuMap[item.link]);
    } else {
      menuTree.push(menuMap[item.link]);
    }
  });
  return menuTree;
}

const Layout = (props: { children?: JSX.Element }) => {
  const workspace = useWorkspace();
  const webApp = () => workspace.webApp;
  // The site's announcement bar (above the navigation) until the visitor closes it.
  const [announcement, setAnnouncement] = createSignal(workspace.__META__.announcement || null);

  const menuItemsTree = createMemo(() => buildMenuTree(webApp().menu_items));
  const childMenu = () => menuItemsTree().find(item => item.page === workspace.activeParentMenu)?.items || [];

  const containerClass = () => childMenu().length > 0
    ? 'lg:grid-cols-[var(--container-2xs)_minmax(0,1fr)] xl:grid-cols-[var(--container-2xs)_minmax(0,1fr)]'
    : 'grid-cols-1 w-full';

  return (
    <div
      class="vaul-drawer-wrapper flex flex-col min-h-screen"
      style={{ "--web-announcement-height": announcement() ? ANNOUNCEMENT_HEIGHT : "0px" }}
    >
      <div class="contents" data-print-hide>
        <TopNav menuActions={webApp().menu_actions} announcement={announcement()} onCloseAnnouncement={() => setAnnouncement(null)} />
      </div>
      <main class="flex-grow flex">
        {/* Room for the fixed header: the navigation plus the announcement bar, if any.
            On paper the site chrome is hidden (data-print-hide), so its reserved space goes too. */}
        <section class={`grid min-h-dvh w-full grid-rows-[1fr_auto] pt-[calc(var(--spacing-web-header-height)+var(--web-announcement-height))] print:min-h-0 print:pt-0 ${containerClass()}`}>
          <SideNav sideMenuItems={menuItemsTree()} childMenu={childMenu()} />
          <div class={` relative row-start-1 grid ${childMenu().length > 0 ? 'grid-cols-subgrid lg:col-start-2' : 'col-span-12'}`}>
            <div class="grid grid-cols-1 min-h-[calc(100vh-var(--spacing-web-header-height))] print:min-h-0">
              {props.children}
            </div>
          </div>
          <footer data-print-hide class="row-start-2 col-start-1 col-span-full py-6 border-t w-full bg-gradient-to-t to-transparent from-secondary">
            <div class="flex flex-col w-full gap-0">
              <Show when={webApp().has_footer}>
                <div class="w-full"><Markdown content={webApp().footer} /></div>
              </Show>
              <Show when={webApp().has_copyright}>
                <div class="w-full"><Markdown content={webApp().copyright} /></div>
              </Show>
            </div>
          </footer>
        </section>
      </main>
    </div>
  );
};

/**
 * The website's shell: header (menu, actions, language, theme, user),
 * side menu of the active section, the page and the footer, and the site's
 * head tags (canonical, alternates, Open Graph).
 */
export default function WebWorkspace() {
  const workspace = useWorkspace();
  useSiteHead();
  const activePage = () => workspace.__META__.Document.Entity.name;

  return (
    <BaseWorkspace activePage={activePage()} webApp={workspace.__META__.web_app || {}}>
      <TrafficTracker page={activePage()} />
      <Layout>
        <workspace.ActiveView />
      </Layout>
    </BaseWorkspace>
  );
}
