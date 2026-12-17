import { createMemo, createSignal, Match, omit, onSettled, Show, Switch } from "solid-js";
import type { JSX } from "@solidjs/web";
import { cn } from "@cn/lib/utils";
import { buttonVariants } from "@cn/components/ui/button";
import { useWorkspace } from "@workspace/workspace-context";
import { activeLink } from "@workspace/defaults";
import { useDesigner } from "@context/designer-context";
import { VARIANTS } from "./base/ComponentDefaults";
import { RouteParsing, setDefaultParams, buildUrl } from "@global/router-utils";
import { isExternalTarget, safeTarget } from "@global/link-target";
import { EntryModal } from "@loopar/entry-modal-host";
import { currentLanguage, localizePath } from "@global/i18n";
import { DynamicIcon } from "@icon";
import { domProps } from "@@tools/dom-props";

const HEADER_OFFSET = 15;

/** Pointer resting this long on a link counts as intent (a pass over it doesn't). */
const PREFETCH_HOVER_MS = 80;

/** A plain left click (no modifier): the one a link handles itself. */
const isPlainClick = (e: MouseEvent) =>
  !e.defaultPrevented && e.button === 0 && !(e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

/**
 * Handlers that request the link's page before the click: after a short
 * hover or focus, or right away on press (mouse/touch/pen down comes ~100 ms
 * before the click). Focus waits like hover: menu items take focus as the
 * pointer crosses them, so sweeping a menu must not request every page on
 * the way. A click that arrives while the request is in flight waits for it
 * instead of asking again.
 */
const usePrefetchHandlers = (url: () => string, enabled: () => boolean) => {
  const workspace = useWorkspace();
  let timer: any = null;
  onSettled(() => () => clearTimeout(timer));

  const now = () => { if (enabled() && workspace.prefetch && url()) workspace.prefetch(url()); };
  const later = () => { clearTimeout(timer); timer = setTimeout(now, PREFETCH_HOVER_MS); };
  const cancel = () => clearTimeout(timer);
  return {
    onMouseEnter: later,
    onMouseLeave: cancel,
    onFocus: later,
    onBlur: cancel,
    onPointerDown: () => { cancel(); now(); },
  };
};

const parseParams = (pathname?, workspaceName = 'desk') =>
  RouteParsing.parseParams(pathname, workspaceName);

/** The link's URL from an authored href (relative to the current page; localized on websites). */
export const useMakeUrl = (href: () => string) => {
  const workspace = useWorkspace();

  return createMemo(() => {
    const url = buildUrl(href(), workspace.pathname);
    const site = workspace.__META__?.site_languages;
    // Website links stay in the visitor's language (/es/pricing).
    return workspace.workspace === "web" && site ? localizePath(url, currentLanguage(), site) : url;
  });
};

export const makeUrl = (href?) => {
  if (!href || href.startsWith("http") || href.startsWith("/")) return href;
  const currentURL = global.url || (typeof window !== 'undefined' ? window.location.pathname : '');
  return buildUrl(href, currentURL);
};

const headerHeight = () => {
  const header = document.querySelector<HTMLElement>('header');
  return header ? parseFloat(getComputedStyle(header).height) : 0;
};

const scrollToSection = (to: string) => {
  if (!to.startsWith("#")) return;
  const target = document.getElementById(to.substring(1));
  if (!target) return;
  const offsetTop = target.getBoundingClientRect().top + window.scrollY - headerHeight();
  window.scrollTo({ top: offsetTop - HEADER_OFFSET, behavior: 'smooth' });
};

/**
 * A link of Loopar: a page of the current workspace (SPA navigation), an
 * external target, a section of the page (#id), or a document opened in a
 * modal (`inModal`). On the desk, a link to a document the user may not
 * open is not rendered (or rendered disabled with `renderOnRestrict`).
 */
export function Link(props: Record<string, any>) {
  const workspace = useWorkspace();
  const designer = useDesigner();
  const [modalOpen, setModalOpen] = createSignal(false);

  // The target is authored in a designer: only navigable schemes are followed.
  // In the portal, desk routes are served by the portal itself (a Web user
  // never enters the desk): the shared document chrome keeps working there,
  // and those links are checked against the user's grants like on the desk.
  const safe = () => safeTarget(props.to ?? "");
  const deskInPortal = () => workspace.workspace === "portal" && /^\/desk(\/|$)/.test(safe());
  const to = () => (deskInPortal() ? safe().replace(/^\/desk/, "/portal") : safe());
  const url = useMakeUrl(to);

  const isAbsolute = () => isExternalTarget(to());
  const isHashLink = () => to().startsWith("#");

  const params = createMemo(() => {
    if (!url()) return { document: '', action: 'view' };
    return setDefaultParams(parseParams(url(), workspace.workspace), workspace.workspace);
  });

  const canRender = createMemo(() => {
    if (props.award === false || isAbsolute()) return true;
    if (workspace.workspace !== "desk" && !deskInPortal()) return true;
    const doc = params().document?.toLowerCase().replaceAll(" ", "") ?? '';
    return workspace.award(doc, params().action ?? 'view', false);
  });

  const handleClick = (e?) => {
    if (isHashLink()) {
      e.preventDefault();
      scrollToSection(to());
      return;
    }
    props.onClick?.(e);
    if (workspace.workspace === "web") workspace.setOpenNav(false);
  };

  const opensBlank = () => (props.target || props._target) === "_blank";
  const prefetchHandlers = usePrefetchHandlers(
    url,
    () => props.prefetch !== false && !designer.designing && canRender() && !isAbsolute() && !isHashLink() && !props.notControlled && !props.inModal && !opensBlank() && !props.disabled && !props.onClick,
  );

  const isActive = () => !!props.active || (workspace.currentPage && workspace.currentPage === to());
  const marksActive = () => canRender() && !props.renderOnRestrict;

  // `bare` opts out of the button styling — useful when the Link wraps
  // custom content (cards, image tiles, sections) and the caller wants full
  // control of the visual.
  const className = () => props.bare
    ? cn(marksActive() && activeLink(isActive(), props.activeClassName), props.class)
    : cn(
        "justify-normal cursor-pointer p-2",
        marksActive() && activeLink(isActive(), props.activeClassName),
        // Drop only the bare `text-primary` token (the "link" variant's color),
        // not `text-primary-foreground`.
        buttonVariants({ variant: props.variant ?? "link", size: props.size }).replace(/(^|\s)text-primary(?=\s|$)/g, "$1"),
        "justify-start",
        props.class,
      );

  const own = ["to", "inModal", "onSaved", "closeOnSave", "variant", "size", "children", "notControlled", "activeClassName",
    "onClick", "bare", "award", "active", "renderOnRestrict", "target", "_target", "prefetch", "class", "disabled"];

  const common = () => ({
    ...domProps(omit(props, ...own)),
    class: className(),
    // Lets a list find its active entry (to scroll it into view) without knowing how it is styled.
    ...(marksActive() && isActive() ? { "data-active": "" } : {}),
    ...(designer.designing ? { draggable: "false" as const } : {}),
  });

  const externalTarget = () => {
    // An external page cannot open in a desk modal: it opens normally.
    const chosen = props.target || props._target;
    return chosen === "_modal" ? undefined : chosen;
  };

  return (
    <Show when={canRender() || props.renderOnRestrict}>
      <Switch
        fallback={
          // A page of this workspace: navigated in place on a plain click.
          <a
            {...common()}
            {...prefetchHandlers}
            href={url()}
            target={opensBlank() ? "_blank" : undefined}
            onClick={(e) => {
              handleClick(e);
              if (!opensBlank() && isPlainClick(e)) {
                e.preventDefault();
                workspace.navigate(url());
              }
            }}
          >
            {props.children}
          </a>
        }
      >
        <Match when={props.disabled || props.onClick}>
          <button {...common()} onClick={handleClick} disabled={props.disabled}>{props.children}</button>
        </Match>
        <Match when={isAbsolute() || props.notControlled}>
          <a
            {...common()}
            href={to()}
            target={externalTarget()}
            rel={externalTarget() === "_blank" ? "noopener noreferrer" : undefined}
          >
            {props.children}
          </a>
        </Match>
        <Match when={!canRender() && props.renderOnRestrict}>
          <div {...common()} aria-disabled="true">{props.children}</div>
        </Match>
        <Match when={props.inModal}>
          {/* This link OPENS its target in a modal (a mini-workspace booted from
              the URL). Plain left-click opens; modified clicks fall through. */}
          <a
            {...common()}
            href={url()}
            onClick={(e) => {
              if (isPlainClick(e)) {
                e.preventDefault();
                setModalOpen(true);
              }
              handleClick(e);
            }}
          >
            {props.children}
          </a>
          <Show when={modalOpen()}>
            <EntryModal
              initialPath={url()}
              onClose={() => setModalOpen(false)}
              // The link owns the modal: by default a saved form is done, so it
              // closes (a create form left open would insert again on the next save).
              onSaved={(...args) => { if (props.closeOnSave !== false) setModalOpen(false); props.onSaved?.(...args); }}
            />
          </Show>
        </Match>
        <Match when={workspace.isModal}>
          {/* Inside a modal: navigate the modal's in-memory path on a plain
              left-click; modified clicks (new tab, middle-click) use the <a>. */}
          <a
            {...common()}
            href={url()}
            onClick={(e) => {
              if (isPlainClick(e)) {
                e.preventDefault();
                workspace.navigate(url());
              }
              handleClick(e);
            }}
          >
            {props.children}
          </a>
        </Match>
      </Switch>
    </Show>
  );
}

export const BUTTON_SIZES = [
  { value: "default", label: "Default" },
  { value: "sm", label: "Small" },
  { value: "lg", label: "Large" },
];

/** Label with an optional icon before/after it (links and buttons). */
export function IconLabel(props: { icon?: string; position?: "start" | "end"; children?: JSX.Element }) {
  const glyph = () => <DynamicIcon icon={{ value: props.icon }} class="size-4 shrink-0" />;
  return (
    <Show when={props.icon} fallback={props.children}>
      <span class="inline-flex items-center gap-2">
        <Show when={props.position !== "end"}>{glyph()}</Show>
        {props.children}
        <Show when={props.position === "end"}>{glyph()}</Show>
      </span>
    </Show>
  );
}

export const iconMetaFields = () => ({
  icon: { element: ICON_INPUT, data: { label: "Icon" } },
  icon_position: {
    element: SELECT,
    data: {
      label: "Icon Position",
      options: [{ value: "start", label: "Before text" }, { value: "end", label: "After text" }],
    },
  },
  size: { element: SELECT, data: { label: "Size", options: BUTTON_SIZES } },
});

export default function MetaLink(props: Record<string, any>) {
  const data = (): Record<string, any> => props.data || {};
  // Permission display is the framework's call, never the structure's:
  // `award` / `renderOnRestrict` cannot be set from designer data.
  const restData = () => {
    const { class: _c, icon: _i, icon_position: _p, size: _s, award: _a, renderOnRestrict: _r, ...rest } = data();
    return rest;
  };

  return (
    <Link
      {...props}
      {...restData()}
      inModal={data()._target === "_modal" || props.inModal}
      size={BUTTON_SIZES.some(s => s.value === data().size) ? data().size : undefined}
      class={cn(props.class, data().class)}
      variant={VARIANTS[data().variant] || VARIANTS.default}
    >
      <IconLabel icon={data().icon} position={data().icon_position}>{data().label || props.children}</IconLabel>
    </Link>
  );
}

MetaLink.metaFields = () => [{
  group: "form",
  elements: {
    to: { element: INPUT },
    _target: {
      element: SELECT,
      data: {
        options: [
          { value: "_self",  label: "Same page" },
          { value: "_blank", label: "New tab" },
          { value: "_modal", label: "Modal (desk)" },
        ],
      },
    },
    variant: {
      element: SELECT,
      data: {
        options: Object.keys(VARIANTS).map(k => ({ value: VARIANTS[k], label: k })),
      },
    },
    ...iconMetaFields(),
  },
}];