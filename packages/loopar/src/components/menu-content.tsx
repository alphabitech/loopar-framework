import { withRoot } from "./base/with-root.tsx";
import MetaComponent from "@meta-component";
import { useDesigner } from "@context/designer-context";
import { createEffect, createSignal, For, onSettled, Show } from "solid-js";
import { Link } from "@link"
import { Droppable } from "./droppable/droppable";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

const sectionId = (element: Record<string, any>) => element.data?.label || element.data?.id || element.node;

function Section(props: { element: Record<string, any>; ref?: (el: HTMLElement) => void }) {
  return (
    <section ref={props.ref} data-section="true" id={sectionId(props.element)} class="w-full">
      <div>
        <MetaComponent elements={[props.element]} />
      </div>
    </section>
  );
}

type SubMenu = { id: string; text: string; level: string };

function SubMenus(props: { section: () => HTMLElement | undefined; visible: boolean; activeSubSection: string | null }) {
  const [subMenus, setSubMenus] = createSignal<SubMenu[]>([], { ownedWrite: true });

  createEffect(
    () => props.section(),
    (section) => {
      if (!section) return;
      const extract = () => {
        const headings = Array.from(section.querySelectorAll<HTMLElement>("h2, h3, h4"));
        if (!headings.length) return;
        setSubMenus(headings.map((h) => ({
          id: h.id || h.textContent.toLowerCase().replace(/\s+/g, "-"),
          text: h.textContent,
          level: h.tagName.toLowerCase(),
        })));
      };
      extract();
      const observer = new MutationObserver((mutations) => {
        if (mutations.some((m) => m.addedNodes.length > 0)) extract();
      });
      observer.observe(section, { childList: true, subtree: true });
      return () => observer.disconnect();
    },
  );

  return (
    <Show when={subMenus().length}>
      <div class={cn("flex flex-col gap-1 overflow-hidden transition-all duration-400 ease-in-out", props.visible ? "max-h-[500px] opacity-100" : "max-h-0 opacity-0")}>
        <For each={subMenus()}>{(menu, index) => (
          <Link
            to={`#${menu.id}`}
            active={props.activeSubSection === menu.id}
            class={cn(
              "m-0 p-0 text-sm transition-all duration-300 ease-in-out",
              menu.level === "h3" && "pl-2",
              menu.level === "h4" && "pl-4",
              props.visible ? "translate-x-0 opacity-100" : "translate-x-[-10px] opacity-0"
            )}
            style={{ "transition-delay": props.visible ? `${index() * 50}ms` : "0ms" }}
            title={menu.text}
          >
            <span class="m-0 truncate p-0">{menu.text}</span>
          </Link>
        )}</For>
      </div>
    </Show>
  );
}

function MenuItem(props: { element: Record<string, any>; section: () => HTMLElement | undefined; index: number; activeSection: string | null; activeSubSection: string | null }) {
  const [visible, setVisible] = createSignal(props.index === 0, { ownedWrite: true });
  const id = () => sectionId(props.element);
  const active = () => props.activeSection === id();

  onSettled(() => {
    const timer = setTimeout(() => setVisible(true), props.index === 0 ? 1 : 1 + props.index * 5);
    return () => clearTimeout(timer);
  });

  return (
    <div class={cn(
      "flex flex-col gap-1 overflow-hidden transition-all duration-400 ease-in-out",
      visible() ? "max-h-[1000px] translate-y-0 opacity-100" : "max-h-0 translate-y-[-10px] opacity-0"
    )}>
      <Link to={`#${id()}`} active={active()} class="font-medium">{props.element.data?.label}</Link>
      <div class="pl-4">
        <SubMenus section={props.section} visible={visible()} activeSubSection={active() ? props.activeSubSection : null} />
      </div>
    </div>
  );
}

/** The section and heading under the top of the viewport, followed while scrolling. */
function useActiveSection() {
  const [active, setActive] = createSignal<{ section: string | null; subSection: string | null }>({ section: null, subSection: null }, { ownedWrite: true });

  onSettled(() => {
    let frame = 0;
    let lastScroll = 0;
    let cached: { id: string; top: number; bottom: number; headings: { id: string; top: number }[] }[] | null = null;
    let current = { section: null, subSection: null };

    const headerHeight = () => {
      const header = document.querySelector<HTMLElement>("header");
      return header ? parseFloat(getComputedStyle(header).height) : 0;
    };
    const absoluteTop = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;

    const cachePositions = () => Array.from(document.querySelectorAll<HTMLElement>('[data-section="true"]')).map((section) => {
      const top = absoluteTop(section);
      return {
        id: section.id,
        top,
        bottom: top + section.offsetHeight,
        headings: Array.from(section.querySelectorAll<HTMLElement>("h2[id], h3[id], h4[id]")).map((h) => ({ id: h.id, top: absoluteTop(h) })),
      };
    });

    const detect = (force = false) => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const scrollY = window.scrollY;
        if (!force && Math.abs(scrollY - lastScroll) < 10) return;
        lastScroll = scrollY;
        cached ??= cachePositions();

        const scroll = scrollY + headerHeight() + 100;
        let section = null;
        let subSection = null;
        for (const s of cached) {
          if (scroll >= s.top && scroll < s.bottom) {
            section = s.id;
            for (let i = s.headings.length - 1; i >= 0; i--) {
              if (scroll >= s.headings[i].top) { subSection = s.headings[i].id; break; }
            }
            break;
          }
        }
        if (current.section !== section || current.subSection !== subSection) {
          current = { section, subSection };
          setActive(current);
        }
      });
    };

    const onResize = () => { cached = null; detect(true); };
    const onScroll = () => detect(false);
    const observer = new MutationObserver(() => { cached = null; });
    observer.observe(document.body, { childList: true, subtree: true });
    detect(true);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });

    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  });

  return active;
}

/**
 * Long content split in sections, with an "On this page" menu that follows
 * the reading position (sections and their headings).
 */
function MenuContentMeta(props?) {
  const designer = useDesigner();
  const elements = () => props.elements || [];
  const [sections, setSections] = createSignal<HTMLElement[]>([], { ownedWrite: true });
  const active = useActiveSection();

  const setSection = (index: number) => (el: HTMLElement) =>
    queueMicrotask(() => setSections((prev) => { const next = [...prev]; next[index] = el; return next; }));

  return (
    <div class="relative flex w-full flex-row">
      <div class="h-full min-w-0 flex-1 space-y-10 px-5 py-2">
        <Show
          when={designer.designerMode}
          fallback={<For each={elements()}>{(element, index) => <Section element={element} ref={setSection(index())} />}</For>}
        >
          <Droppable {...props} />
        </Show>
      </div>

      <Show when={!designer.designing}>
        <aside
          class={cn(
            designer.designerMode ? "w-[250px]" : "hidden w-[300px] lg:block",
            "shrink-0",
            "sticky top-[var(--web-header-height,80px)]",
            "h-fit max-h-[calc(100dvh-var(--web-header-height,80px)-var(--web-footer-height,0px))]",
            "overflow-y-auto overflow-x-hidden"
          )}
        >
          <Show when={!designer.designerMode}><h6 class="px-2 pt-2">{__("ON THIS PAGE")}</h6></Show>
          <div class="flex w-full flex-col gap-2 p-2">
            <For each={elements()}>{(element, index) => (
              <MenuItem
                element={element}
                section={() => sections()[index()]}
                index={index()}
                activeSection={active().section}
                activeSubSection={active().subSection}
              />
            )}</For>
          </div>
        </aside>
      </Show>
    </div>
  );
}

export default withRoot(MenuContentMeta);
