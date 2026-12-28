/**
 * A new record of the site's business (a customer, a task) with what the
 * person said of it. It is saved as if they had typed it in its form.
 */
import { loopar, PermissionManager, __ } from "loopar";
import { importRecords } from "loopar/core/document/list-import";
import { findByText, onlyOne, OPEN, openOf } from "loopar/core/document/assistant-actions";
import type { ActionCard, AssistantAction, CardField, Choices, OpenRecord } from "loopar/core/document/assistant-actions";
import { cut } from "./chat-loop.ts";
import { calledAs, codeOf, fieldOf, writable, writableNames, writableRef } from "./writable-entities.ts";
import type { Writable } from "./writable-entities.ts";

interface Asked { entity: string; values: Record<string, string> }
const MAX_SHOWN = 16;

async function check(args: any, _before: unknown, _files: unknown, open: OpenRecord | null) {
  const choices: Choices = {};
  const problems: string[] = [];
  const ref = writableRef(args?.entity);
  if (!ref) return { data: { entity: "", values: {} }, problems: [`"${cut(args?.entity, 60)}" can't be made from here: it doesn't exist, the user can't create it, or it is made in its own form or with another tool. These can: ${writableNames().join(", ") || "none"}.`] };
  const w = await writable(ref.__NAME__);
  const values: Record<string, string> = {};
  for (const [k, v] of Object.entries(args?.values && typeof args.values === "object" ? args.values : {})) {
    const f = fieldOf(w, k);
    if (!f) problems.push(`${w.entity} has no field "${cut(k, 60)}" to fill. It has: ${w.fields.map((x) => x.name).join(", ")}.`);
    else if (v === OPEN) {
      const name = f.link && await openOf(f.link, open);
      if (!name) problems.push(`"${OPEN}" isn't a value for ${f.name}: what is open on the screen is another thing.`);
      else { values[f.name] = OPEN; choices[f.name] = name; }
    } else if (v !== null && v !== undefined && String(v).trim()) values[f.name] = cut(String(v).trim(), 5000);
  }
  if (!Object.keys(values).length && !problems.length) problems.push("It says nothing of the record: ask the user.");
  return { data: { entity: w.entity, values }, problems, choices };
}

async function resolve({ entity, values }: Asked, choices: Choices) {
  if (!writableRef(entity)) loopar.throw({ code: 403, message: __("You can't do that here any more.") });
  const w = await writable(entity);
  const missing: string[] = [];
  const record: Record<string, string> = {};
  const given = (f: string) => choices[f] ?? values[f];
  const shown = w.fields.filter((f) => given(f.name) !== undefined || f.required || f.name === w.title);
  for (const f of w.fields) if (shown.length < MAX_SHOWN && f.main && !shown.includes(f)) shown.push(f);

  const fields: CardField[] = [];
  for (const f of w.fields.filter((x) => shown.includes(x))) {
    let value = given(f.name) ?? f.default;
    if (f.name === "name" && given("name") === undefined) value = codeOf(given(w.title ?? ""));
    let options: CardField["options"];
    if (f.link) {
      const said = values[f.name] === OPEN ? "" : values[f.name] ?? "";
      const title = await writable(f.link).then((x) => x.title).catch(() => null);
      const found = await findByText(f.link, said ? [said] : [], { fields: title ? [title] : [], fill: 100 });
      // One that isn't among the first ones is still the one chosen.
      const chosen = choices[f.name];
      if (chosen && !found.some((x) => x.row.name === chosen)) found.push(...(await findByText(f.link, [chosen], { fields: title ? [title] : [] })).filter((x) => x.row.name === chosen));
      options = found.map(({ row }) => ({ value: row.name, label: title && row[title] ? String(row[title]) : row.name }));
      value = choices[f.name] ?? onlyOne(found)?.name ?? "";
      if (said && !value) missing.push(found.some((x) => x.near) ? __("Choose {0}.", [f.label]) : __("There is no \"{0}\" for {1}.", [said, f.label]));
      if (!said && !value && !f.required) continue;
      if (!f.required) options.push({ value: "", label: __("None") });
    } else if (f.options) {
      const at = [...f.options].find(([v, t]) => [v, t].some((x) => x.toLowerCase() === String(value).toLowerCase()));
      if (value && !at) missing.push(__("\"{0}\" is not one of the choices of {1}.", [value, f.label]));
      value = at?.[0] ?? "";
      options = [...f.options].map(([v, label]) => ({ value: v, label }));
    } else if (f.kind === "bool") {
      value = /^(1|true|yes|si|sí|x)$/i.test(String(value)) ? "1" : "0";
      options = [{ value: "1", label: __("Yes") }, { value: "0", label: __("No") }];
    }
    record[f.name] = String(value ?? "");
    fields.push({ key: f.name, label: f.required ? `${f.label} *` : f.label, kind: options ? "choice" : f.kind === "number" ? "number" : /area|markdown|editor/.test(f.element) ? "long" : "text", value: record[f.name]!, ...(options ? { options } : {}) });
  }
  return { w, record, missing, fields };
}

/** The same record may be there: it isn't stopped, only said. */
async function alike(w: Writable, record: Record<string, string>) {
  const title = w.title && record[w.title];
  if (!title) return [];
  return (await findByText(w.entity, [title], { fields: [w.title!] })).some((f) => f.exact) ? [__("There is already one called {0}.", [title])] : [];
}

export const recordAction: AssistantAction<Asked> = {
  name: "record",
  title: () => __("Add records"),
  available: () => writableNames().length > 0,
  example: () => __("Add a new record"),
  working: () => __("Preparing the record"),
  description: "Prepares one new record (a customer, a product, a task…) that the user reviews and saves.",
  guide: `- To add one record: read_data of its entity, then propose_record with only what the user said, by field name. A choice goes by its value; a link, by the words the user used for it; dates, YYYY-MM-DD. Use a tool made for it (like the one of quotes) when there is one.
- From a photo or a PDF (a business card, a form), take what is written there; what can't be read, leave out and say so.`,
  properties: { entity: { type: "string", description: "What it is, by the name of its entity" }, values: { type: "object", description: "{\"field\": \"value\"}: only what the user said or is in the file they gave" } },
  required: ["entity", "values"],
  check,
  carry: ({ data: was, choices }, now) => (was.entity === now.entity ? Object.fromEntries(Object.entries(choices).filter(([k]) => was.values[k] === now.values[k])) : {}),
  view: async (data, choices): Promise<ActionCard> => {
    const { w, record, missing, fields } = await resolve(data, choices);
    if (!missing.length) {
      const { issues } = await importRecords(w.entity, { records: [record], dryRun: true });
      missing.push(...issues.map((i) => i.message));
    }
    return { title: __("New {0}", [calledAs(w.entity)]), fields, rows: [], totals: [], missing, notes: await alike(w, record), buttons: [{ step: null, label: __("Save"), primary: true }] };
  },
  save: async (data, choices) => {
    const { w, record, missing } = await resolve(data, choices);
    if (missing.length || !PermissionManager.can(w.entity, "create")) loopar.throw({ code: 400, message: missing.join("\n") || __("You can't do that here any more.") });
    let name = "";
    const { issues } = await importRecords(w.entity, { records: [record], onSaved: (doc) => { name = doc.name; } });
    if (issues.length) loopar.throw({ code: 400, message: issues.map((i) => i.message).join("\n") });
    return { document: w.entity, name, title: `${calledAs(w.entity)} ${(w.title && record[w.title]) || name}` };
  },
};
