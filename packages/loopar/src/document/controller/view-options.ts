import { scrollMemory } from "@@tools/router/scroll-memory";

/**
 * Options vocabulary shared by `export const config`, entry defaults and
 * layout props.
 *
 * VIEW options — presentation, kept as React state (base/view-options.jsx):
 *   slots · actions · rowActions · customViews · handlers · columns · gridTemplate · summary · status · flow · headerTabs ·
 *   canUpdate · readOnly · hasSidebar · hasHeader · hasBreadcrumb · hasHistory ·
 *   hasSearchForm · hasListFilters · hasSelectAll · hasSelectRow · hasListSettings · hiddenSearchFields · gridMinWidth · sectionCards · onlyList · onlyGrid
 *
 * CONTROLLER options — applied once to the controller instance:
 *   controller · notRequireChanges · restoreScroll · overrides (raw methods)
 */
export const VIEW_OPTION_KEYS = [
  "slots", "actions", "rowActions", "customViews", "handlers", "columns", "gridTemplate",
  "summary", "status", "flow", "headerTabs",
  "canUpdate", "readOnly", "hasSidebar", "hasHeader", "hasBreadcrumb", "hasHistory",
  "hasSearchForm", "hasListFilters", "hasSelectAll", "hasSelectRow", "hasListSettings", "hiddenSearchFields", "gridMinWidth", "sectionCards",
  "onlyList", "onlyGrid",
  // false: rows are not records to open (no link to the form, no row menu).
  "openRecords",
  // The field a record is titled by, when its name says nothing; false: the header doesn't offer to print it.
  "titleField", "hasPrint",
];

/** Keyed options merge by key instead of replacing the whole map. */
const KEYED = new Set(["slots", "actions", "handlers"]);

// Views that always open at the top, even after back/forward or a reload.
const NO_SCROLL_RESTORE = {
  initScroll() { if (!this.props.inModal) scrollMemory.settle({ top: true }); },
};

export function pickViewOptions(source: Record<string, any> = {}) {
  const out: Record<string, any> = {};
  for (const key of VIEW_OPTION_KEYS) {
    if (source[key] !== undefined) out[key] = source[key];
  }
  return out;
}

/** Later layers win. */
export function mergeViewOptions(...layers) {
  const out: Record<string, any> = {};
  for (const layer of layers) {
    if (!layer) continue;
    for (const [key, value] of Object.entries(layer)) {
      if (value === undefined) continue;
      out[key] = KEYED.has(key) && out[key] && value ? { ...out[key], ...value } : value;
    }
  }
  return out;
}

export function pickControllerOverrides({ controller, notRequireChanges, restoreScroll, overrides }: Record<string, any> = {}) {
  return {
    ...(restoreScroll === false && NO_SCROLL_RESTORE),
    ...(controller !== undefined && { controller }),
    ...(notRequireChanges !== undefined && { notRequireChanges }),
    ...overrides,
  };
}
