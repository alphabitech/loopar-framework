import { canOn } from "@context/permissions";

/** Records that are something to look at: opening one shows it, and its form is behind "Edit". */
export const isShown = (entity?) => ["Dashboard", "Data Report"].includes(entity);

/**
 * Where a list row opens:
 *   - in the portal, the record's print format when the user may print it:
 *     the customer-facing version (the one emailed and approved), not the form;
 *   - the form (`update`) for who may edit the record;
 *   - its own page for a dashboard or a report (isShown);
 *   - else the read-only `view` (entities whose records only the app's flows
 *     write — Entity `read_only` — or a user who may only read them).
 */
export const recordAction = (Entity?, row = null, { portal = false }: Record<string, any> = {}) => {
  const name = Entity?.name;
  if (portal && name && !Entity.is_single && !Entity.is_builder && canOn(name, "print", row)) return "print";
  return Entity?.read_only || isShown(name) || (name && !canOn(name, "update", row)) ? "view" : "update";
};

export const recordLink = (Entity?, name?, row = null, opts?) =>
  `${recordAction(Entity, row, opts)}?name=${encodeURIComponent(name)}`;

/** May the user duplicate records of this entity? (a new record, filled with the values of one) */
export const canDuplicate = (Entity: Record<string, any> = {}) =>
  !!Entity.name && !Entity.read_only && !Entity.is_single && canOn(Entity.name, "create");

/** The new form of `Entity` filled with the values of the record `name`. */
export const duplicateLink = (Entity?, name?) =>
  `/desk/${Entity.name}/create?duplicate=${encodeURIComponent(name)}`;

/**
 * Where the entity itself is edited, or null: in development only (in
 * production the source lock denies `update` on entities and builders to everyone).
 */
export const definitionLink = (Entity: Record<string, any> = {}) =>
  Entity.name && Entity.built_with && canOn(Entity.built_with, "update")
    ? `/desk/${Entity.built_with}/update?name=${encodeURIComponent(Entity.name)}`
    : null;
