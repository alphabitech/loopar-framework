'use strict'

import { BaseController, loopar, PermissionManager, Op, MODULE_SECTIONS, moduleSection, entityRelevance } from 'loopar';

/** Records in an entity's own table, or null when it has none (single, virtual, pages, views…). */
const countRecords = async (ref) => {
  if (!ref || ref.is_single || ref.is_virtual) return null;
  try {
    return await loopar.db.count(ref.__NAME__, {});
  } catch {
    return null;
  }
};

/**
 * Whether the user sees a document's card in a module page: one it may view
 * or list. What only makes sense while building the app (child entities,
 * controllers, print formats…) is the Administrator's, while the app source
 * can be edited (not under the production lock). A record without a
 * definition on disk opens nothing: no card.
 */
const showsCard = (ref, section, user) => {
  if (!ref) return false;
  // Editing an entity is refused to everyone under the lock (source-lock.js).
  if (section === "development" && !ref.is_builder) return user === 'Administrator' && PermissionManager.can("Entity", "update", user);
  return PermissionManager.can(ref.__NAME__, "view", user) || PermissionManager.can(ref.__NAME__, "list", user);
};

/** Upper bound of documents of each type a module page lists (it isn't paginated). */
const PAGE_SIZE = 500;

export default class ModuleController extends BaseController {
  /**
   * The module page: every document the user reaches in it, of any type, as
   * cards in sections by what they are for (dashboards, records, settings,
   * pages; development last), and one more section per submodule.
   */
  async actionView() {
    this.entry = "list";
    // The module comes from the route (`/desk/<Module>`); the search, from
    // the URL: `?name=user` (document/list-state.js).
    const moduleName = this.name || "core";

    // The column arrives with the app update: until then there are none.
    const submodules = await loopar.db.qx().schema.hasColumn("Module", "parent_module")
      ? await loopar.db.getAll("Module", ["name", "description", "icon"], { parent_module: moduleName })
      : [];
    const filters = { module: { [Op.in]: [moduleName, ...submodules.map(m => m.name)] } };

    await loopar.getDocument("Module", moduleName);

    const user = loopar.auth.user();
    const { name: search }: Record<string, string> = loopar.getQ(this.document);
    const q = () => (search ? { name: search } : {});
    const relevance = entityRelevance(loopar.getRefs() || {});
    const order = MODULE_SECTIONS.map(s => s.value);

    // The Entity list gives the page its columns and search; every other type only adds rows.
    const list = await loopar.getList("Entity", { q: q(), filters, page: 1, pageSize: PAGE_SIZE });
    const rows = [];

    for (const type of Object.keys(loopar.getTypes())) {
      const found = type === "Entity" ? list.rows : (await loopar.getList(type, { q: q(), filters, page: 1, pageSize: PAGE_SIZE, rowsOnly: true })).rows;
      const modules = Object.fromEntries((await loopar.db.getAll(type, ["name", "module"], filters)).map(r => [r.name, r.module]));

      for (const row of found) {
        const ref = loopar.getRef(row.name);
        const section = ref && moduleSection(ref);
        // The name may belong to a document of another type: this row is a leftover.
        if (ref?.__ENTITY__ !== type || !showsCard(ref, section, user)) continue;

        const module = modules[row.name] ?? row.module;
        const inSubmodule = section !== "development" && submodules.some(m => m.name === module);
        rows.push({
          name: row.name,
          module,
          is_single: ref.is_single || 0,
          is_child: ref.is_child || 0,
          is_storage: ref.is_storage || 0,
          is_virtual: ref.is_virtual || 0,
          type,
          // Card subtitle; child rows only make sense inside their parent.
          __records__: ref.is_child || ref.is_storage ? null : await countRecords(ref),
          __section__: inSubmodule ? `module:${module}` : section,
          __order__: order.indexOf(section),
        });
      }
    }

    // The dashboards created in this site are records: they join the apps' own.
    if (PermissionManager.can("Dashboard", "view", user) && await loopar.db.qx().schema.hasColumn("Dashboard", "module")) {
      const { rows: dashboards } = await loopar.getList("Dashboard", { q: q(), filters, page: 1, pageSize: PAGE_SIZE, rowsOnly: true });
      for (const { name, module, description } of dashboards) {
        const inSubmodule = submodules.some(m => m.name === module);
        rows.push({
          name, module, type: "Dashboard", description,
          __section__: inSubmodule ? `module:${module}` : "dashboards",
          __order__: order.indexOf("dashboards"),
        });
      }
    }

    // The most connected entities first, as in the desk menu.
    const rank = (row) => relevance[row.name.toLowerCase()] || 0;
    rows.sort((a, b) => a.__order__ - b.__order__ || rank(b) - rank(a) || a.name.localeCompare(b.name));

    const groups = [
      ...MODULE_SECTIONS.filter(s => s.value !== "development"),
      ...submodules.map(m => ({ value: `module:${m.name}`, title: m.description || m.name, icon: m.icon || null })),
      ...MODULE_SECTIONS.filter(s => s.value === "development"),
    ].filter(g => rows.some(row => row.__section__ === g.value));

    list.rows = rows;
    list.pagination = { ...list.pagination, page: 1, totalPages: 1, totalRecords: rows.length };
    list.Entity.name = "Module"

    // The module being shown, for the AppBar title (Entity is always "Module").
    // getAll, not getRow: getRow resets the shared pagination state.
    const [moduleRow = null] = await loopar.db.getAll("Module", ["name", "description", "icon", "app_name"], { name: moduleName });

    return this.render(list, {
      __MODULE__: moduleRow || null,
      // A single section needs no title, nor anything to unfold.
      __GROUPS__: {
        field: "__section__",
        groups: groups.length > 1 ? groups.map(g => (search ? { ...g, collapsed: false } : g)) : groups.map(g => ({ value: g.value, title: "" })),
      },
      title: moduleRow?.description || moduleRow?.name || list.title,
      key: `${list.Entity.name}:${list.Entity.id}`}
    );
  }
}
