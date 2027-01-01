'use strict';

/**
 * What a document is for whoever uses the desk — a dashboard, records, a
 * settings form, a page — whatever builder it was made with. The desk menu
 * and the module pages sort documents by it.
 */
import { loopar } from '../loopar.ts';
import { fileManage } from '../file-manage.ts';
import { elementsDict } from '../global/element-definition.ts';
import type { EntityRef } from '../types.ts';

/** Builders whose documents are not desk destinations (controllers, print formats). */
const NON_DESK_BUILDERS = new Set(['Controller Builder', 'Print Format Builder']);
const DESK_VIEW_TYPES = new Set(['Dashboard', 'Report', 'View']);
/** Home every app without one of its own opens (`?app=<name>`): not a destination by itself. */
const APP_HOME_PAGE = 'App Home';

/**
 * How a document opens in the desk: 'page' | 'single' | 'list', or null when
 * it isn't a desk destination. Page Builder pages are the website's in apps
 * that have one (`websiteApps`, lowercased names); in the others (Backups,
 * App Manager…) they are desk pages.
 */
export function deskKind(ref, websiteApps: Set<string> = new Set()) {
  if (!ref?.__NAME__ || ref.__NAME__ === APP_HOME_PAGE || ref.is_child || ref.is_storage || NON_DESK_BUILDERS.has(ref.__ENTITY__) || ref.__TYPE__ === 'Controller') return null;
  if (ref.__ENTITY__ === 'Page Builder') return websiteApps.has(String(ref.__APP__).toLowerCase()) ? null : 'page';
  if (ref.__ENTITY__ === 'Dashboard Builder' || DESK_VIEW_TYPES.has(ref.__TYPE__)) return 'page';
  return ref.is_single ? 'single' : 'list';
}

const relevanceCache = new WeakMap();

/**
 * Entity centrality per app, from the schema: +1 per connection field pointing
 * at the entity, +1 per connection it holds (child tables included); 0 if unconnected.
 * → { [entity name, lowercased]: score }, cached per refs build.
 */
export function entityRelevance(refs: Record<string, EntityRef>): Record<string, number> {
  const cached = relevanceCache.get(refs);
  if (cached) return cached;

  const key = (name: unknown) => String(name ?? '').toLowerCase();
  const connections = (ref: EntityRef | undefined) => Object.values(ref?.__FIELD_META__ || {})
    .filter(m => m.element === 'connection' && m.options && key(m.options) !== key(ref.__NAME__));

  const byName = Object.fromEntries(Object.values(refs).map(ref => [key(ref.__NAME__), ref]));
  const score: Record<string, number> = {};
  const add = (name: string, n = 1) => { score[name] = (score[name] || 0) + n; };

  for (const ref of Object.values(refs)) {
    for (const m of connections(ref)) add(key(m.options));
    if (ref.is_child) continue;
    add(key(ref.__NAME__), connections(ref).length);
    for (const m of Object.values(ref.__FIELD_META__ || {})) {
      if (m.element === 'form_table' && m.options) add(key(ref.__NAME__), connections(byName[key(m.options)]).length);
    }
  }

  relevanceCache.set(refs, score);
  return score;
}

/** Sections of a module page, in order. The `aside` ones are short: they go beside the records. */
export const MODULE_SECTIONS = [
  { value: "dashboards", title: "Dashboards", icon: "LayoutDashboard", aside: true },
  { value: "records", title: "Records", icon: "Database" },
  { value: "settings", title: "Settings", icon: "SlidersHorizontal", aside: true },
  { value: "pages", title: "Pages and reports", icon: "FileText", aside: true },
  // What the app is built with, not what it is used for.
  { value: "development", title: "Development", icon: "Code", collapsed: true },
];

/** Whether it shows the system's data: one with only content (a help text) reads as a page. */
function showsDeskData(ref: EntityRef): boolean {
  const walk = (nodes) => (nodes || []).some((node) => elementsDict[node?.element]?.def?.group === "desk" || walk(node?.elements));
  const page: Record<string, any> = fileManage.getConfigFile(ref.__NAME__, ref.__ROOT__) || {};
  return walk(loopar.utils.JSONparse(page.doc_structure, []));
}

/** The section of its module page a document belongs to (see MODULE_SECTIONS). */
export function moduleSection(ref: EntityRef): string {
  // Builders make documents: developer material, though they list records too.
  const kind = ref.is_builder ? null : deskKind(ref);
  if (!kind) return "development";
  if (kind === "list") return "records";
  if (kind === "single") return "settings";
  return ref.__TYPE__ === "Dashboard" && showsDeskData(ref) ? "dashboards" : "pages";
}
