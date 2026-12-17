import { createEffect, createMemo, createSignal, type Accessor } from "solid-js";
import loopar from "loopar";
import { compileFormula, computeFormulas, fetchIfEmptyFields, formulaFields, formulaRefs, formulasToApply, refKey, sameComputedValue, tableRows } from "@global/formula";

/**
 * Live computed fields (`data.formula`). The server recomputes them on save
 * (and virtual ones on every read); these hooks only mirror the result while
 * the user types. A field is written only when its value actually changes,
 * so the watch → set loop settles. Inputs are accessors.
 *
 * References to linked records (`link.field`) are asked to the server
 * (`{Entity}/formulaRefs`, only the fields the entity's formulas name) when
 * the connection changes. A formula waits for its references: until they
 * arrive it keeps the value the server sent.
 *
 * `fetch_if_empty` fields are editable: the formula fills them only while
 * they are empty, and only when what it reads changed since it last filled
 * them — a user who clears the field on purpose is not overwritten while
 * typing (the server fills it again on save if it is still empty).
 */

const set = (form?, name?, value?) => form.setValue(name, value, { shouldDirty: false, shouldValidate: false });
const filled = (v?) => v !== null && v !== undefined && v !== "";

/* One request per (entity, table, link, value), shared by every form on the page. */
const pending = new Map<any, any>();
function fetchRefs(entity?, table?, link?, value?) {
  const key = JSON.stringify([entity, table || null, link, String(value)]);
  if (!pending.has(key)) {
    if (pending.size > 300) pending.clear();
    const request = loopar.call(entity, "formulaRefs", { body: { link, value, ...(table ? { table } : {}) }, freeze: false })
      .then((data) => data?.values || {})
      .catch(() => { pending.delete(key); return null; });
    pending.set(key, request);
  }
  return pending.get(key);
}

/** The links each formula reads: `{ field: [link, …] }`. */
function linksByFormula(formulas?) {
  return Object.fromEntries(Object.entries(formulas).map(([name, formula]) => {
    const compiled = compileFormula(formula);
    return [name, compiled.error ? [] : [...new Set(compiled.refs.map((r) => r.link))]];
  }));
}

/**
 * Values of the links in `scopes` (one per row, or the form alone):
 * `{ "link|value": { "link.field": v } }`, filled as the answers arrive.
 */
function useLinkedValues(entity: Accessor<any>, table: Accessor<any>, links: Accessor<string[]>, scopes: Accessor<any[]>) {
  const [known, setKnown] = createSignal<Record<string, any>>({});
  const wanted = createMemo(() => {
    const out = new Map<any, any>();
    for (const scope of scopes()) {
      for (const link of links()) {
        const value = scope?.[link];
        if (filled(value)) out.set(`${link}|${value}`, [link, value]);
      }
    }
    return out;
  });

  createEffect(
    () => ({ entity: entity(), table: table(), wanted: wanted(), known: known() }),
    ({ entity, table, wanted, known }) => {
      if (!entity || !wanted.size) return;
      let alive = true;
      for (const [key, [link, value]] of wanted) {
        if (key in known) continue;
        fetchRefs(entity, table, link, value).then((values) => {
          if (alive && values) setKnown((k) => (key in k ? k : { ...k, [key]: values }));
        });
      }
      return () => { alive = false; };
    },
  );

  return known;
}

/**
 * The formulas ready to compute over `scope` (their references known) and the
 * scope with those references in it.
 */
function readyScope(formulas?, needs?, refs?, known?, scope?) {
  const extra: Record<string, any> = {};
  const ready: Record<string, any> = {};
  for (const [name, formula] of Object.entries(formulas)) {
    let ok = true;
    for (const link of needs[name] || []) {
      const value = scope?.[link];
      if (!filled(value)) {
        for (const field of refs[link] || []) extra[refKey(link, field)] = null;
      } else {
        const values = known[`${link}|${value}`];
        if (!values) { ok = false; break; }
        Object.assign(extra, values);
      }
    }
    if (ok) ready[name] = formula;
  }
  return { ready, scope: { ...scope, ...extra } };
}

/** What a formula read (its fields and references) — to tell when its inputs changed. */
function inputsOf(formula?, scope?) {
  const compiled = compileFormula(formula);
  if (compiled.error) return "";
  return JSON.stringify([
    compiled.fields.map((f) => scope?.[f] ?? null),
    compiled.refs.map((r) => scope?.[refKey(r.link, r.field)] ?? null),
  ]);
}

/**
 * Writes the computed values of one form (or row): `prefix` is "" or
 * "rows.<i>.". A `fetch_if_empty` field (here always empty: filled ones are
 * left out by formulasToApply) is written once per change of its inputs.
 */
function writeComputed(form, computed, current, { formulas, ifEmpty, scope, filledFor, prefix = "", track = prefix }: Record<string, any>) {
  for (const [name, value] of Object.entries(computed)) {
    if (ifEmpty.has(name)) {
      const key = `${track}${name}`;
      const inputs = inputsOf(formulas[name], scope);
      if (filledFor.current[key] === inputs) continue;
      filledFor.current[key] = inputs;
    }
    if (!sameComputedValue(current?.[name], value)) set(form, `${prefix}${name}`, value);
  }
}

/** The formulas of a structure and what they read. */
function useFormulaPlan(structure: Accessor<any>) {
  const formulas = createMemo(() => formulaFields(structure()));
  const refs = createMemo(() => formulaRefs(formulas()));
  const needs = createMemo(() => linksByFormula(formulas()));
  const links = createMemo(() => Object.keys(refs()));
  const ifEmptyList = createMemo(() => fetchIfEmptyFields(structure()));
  const ifEmpty = createMemo(() => new Set(ifEmptyList()));
  return { formulas, refs, needs, links, ifEmptyList, ifEmpty };
}

type Scope = { entity?: Accessor<any>; table?: Accessor<any> };
const none = () => null;

/**
 * Formula fields of a flat form, computed over its live values (`values`: an
 * accessor). `entity`: the form's entity — for one row of a child table
 * edited on its own (the row form), the parent entity and `table`, its child
 * table field.
 */
export function useFormulas(form: any, structure: Accessor<any>, values: Accessor<any>, { entity = none, table = none }: Scope = {}) {
  const plan = useFormulaPlan(structure);
  const filledFor = { current: {} as Record<string, any> };
  const scopes = createMemo(() => [values() || {}]);
  const known = useLinkedValues(entity, table, plan.links, scopes);

  createEffect(
    () => ({ values: values(), formulas: plan.formulas(), known: known() }),
    ({ values, formulas, known }) => {
      if (!form || !values || !Object.keys(formulas).length) return;
      const applying = formulasToApply(formulas, plan.ifEmptyList(), values);
      const { ready, scope } = readyScope(applying, plan.needs(), plan.refs(), known, values);
      writeComputed(form, computeFormulas(ready, scope), values, { formulas, ifEmpty: plan.ifEmpty(), scope, filledFor });
    },
  );
}

/**
 * Formula fields of a child table, computed per row (`<path>.<index>.<field>`).
 * `entity` / `table`: the parent entity and its child table field, to resolve
 * references of the rows.
 */
export function useRowFormulas(form: any, structure: Accessor<any>, rows: Accessor<any>, path = "rows", { entity = none, table = none }: Scope = {}) {
  const plan = useFormulaPlan(structure);
  const filledFor = { current: {} as Record<string, any> };
  const scopes = createMemo(() => tableRows(rows()));
  const known = useLinkedValues(() => (table() ? entity() : null), table, plan.links, scopes);

  createEffect(
    () => ({ scopes: scopes(), formulas: plan.formulas(), known: known() }),
    ({ scopes, formulas, known }) => {
      if (!form || !Object.keys(formulas).length) return;
      scopes.forEach((row, index) => {
        if (!row) return;
        const applying = formulasToApply(formulas, plan.ifEmptyList(), row);
        const { ready, scope } = readyScope(applying, plan.needs(), plan.refs(), known, row);
        // A row is tracked by its id when it has one: rows can move.
        const prefix = `${path}.${index}.`;
        const track = row.id ? `${path}#${row.id}.` : prefix;
        writeComputed(form, computeFormulas(ready, scope), row, { formulas, ifEmpty: plan.ifEmpty(), scope, filledFor, prefix, track });
      });
    },
  );
}
