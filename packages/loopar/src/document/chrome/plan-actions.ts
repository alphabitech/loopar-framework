/*
 * Header actions as data, without the UI: the "@loopar/document" barrel
 * exports these to every entry (web pages included), while the Toolbar
 * components live in toolbar.tsx and load with the kinds that paint them.
 */
/**
 * Header actions are data. A view passes `actions` as `{ key: action }`, where
 * an action is a descriptor — or a function returning one (read at render
 * time), or null/false to skip it:
 *
 *   label     text (required unless `render`)
 *   icon      lucide component
 *   onClick   handler, receives the event (menus pass a stub with preventDefault)
 *   to        URL: the action navigates instead of calling onClick
 *   inModal   with `to`: opens it in a desk modal (onSaved runs when its form saves)
 *   primary   the record's main action: the only filled button. Several → the
 *             first wins, the rest show as visible secondaries. On an editable
 *             form Save keeps the primary slot and these show first in the row.
 *   fallback  a primary that steps aside when another primary exists (default New)
 *   pin       always visible in the row
 *   group     menu section (actions sharing a group sit together in "Actions")
 *   danger    destructive: red, always last in "Actions"
 *   disabled, title, visible (false hides it)
 *   render    a custom control (selects, menus…): sits in the row, in "⋯" on phones
 *
 * The row shows up to MAX_VISIBLE secondaries; the rest go to "Actions ▾".
 */
export const MAX_VISIBLE = 2;

/** `{ key: action }` → list of descriptors, in order, without the skipped ones. */
export function normalizeActions(actions: Record<string, any> = {}) {
  return Object.entries(actions || {})
    .map(([key, a]) => {
      const d = typeof a === "function" ? a() : a;
      return d && typeof d === "object" ? { key, ...d } : null;
    })
    .filter((a) => a && a.visible !== false && (a.render || a.label));
}

/**
 * Splits the actions into the primary one, the row, the "Actions" menu and the
 * custom controls. `keepPrimary`: the default primary (Save) keeps its slot.
 */
export function planActions(list?, { keepPrimary = false }: Record<string, any> = {}) {
  const custom = list.filter((a) => a.render);
  let rest = list.filter((a) => !a.render);

  const primaries = rest.filter((a) => a.primary);
  const real = primaries.filter((a) => !a.fallback);
  // A fallback primary only stands when nothing else claims the slot.
  rest = rest.filter((a) => !(a.fallback && (real.length || keepPrimary)));

  let primary = null;
  if (!keepPrimary) {
    primary = real[0] || primaries.find((a) => rest.includes(a)) || null;
    rest = rest.filter((a) => a !== primary);
  }

  const visible = new Set(rest.filter((a) => a.primary || a.pin));
  for (const a of rest) {
    if (visible.size >= MAX_VISIBLE) break;
    if (!a.group && !a.danger) visible.add(a);
  }
  let menu = rest.filter((a) => !visible.has(a));
  // A menu of one is just a hidden button.
  if (menu.length === 1 && !menu[0].danger) {
    visible.add(menu[0]);
    menu = [];
  }

  return { primary, visible: rest.filter((a) => visible.has(a)), menu, custom };
}
