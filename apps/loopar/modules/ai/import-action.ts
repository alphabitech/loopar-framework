/**
 * The rows of a spreadsheet as records. The model only says which column goes
 * in which field, by their names: Loopar reads the rows, tries them all and
 * writes them when the person says so.
 */
import { loopar, __ } from "loopar";
import { importRecords } from "loopar/core/document/list-import";
import { MAX_IMPORT_ROWS } from "loopar/core/global/list-import";
import type { ActionCard, AssistantAction, Choices } from "loopar/core/document/assistant-actions";
import { sheetOf } from "./attachments.ts";
import type { Attached } from "./attachments.ts";
import { cut } from "./chat-loop.ts";
import { calledAs, codeOf, fieldOf, writable, writableNames, writableRef } from "./writable-entities.ts";

interface Asked { entity: string; file: Attached; columns: Record<string, string> }
/** Tried before showing it; the rest, when it is imported. */
const TRIED = 500;
const NONE = "";
const fold = (v: unknown) => String(v ?? "").trim().toLowerCase();

async function check(args: any, _before: unknown, files: any[]) {
  const sheets = files.filter((f) => f.kind === "sheet") as Attached[];
  const file = sheets.find((f) => fold(f.name) === fold(args?.file)) ?? sheets[0];
  const problems: string[] = [];
  const ref = writableRef(args?.entity, "import");
  if (!file) problems.push("There is no spreadsheet in this conversation: ask the user to attach it (XLSX or CSV).");
  if (!ref) problems.push(`"${cut(args?.entity, 60)}" can't be imported here. These can: ${writableNames("import").join(", ") || "none"}.`);
  if (problems.length) return { data: null as unknown as Asked, problems };
  const w = await writable(ref.__NAME__);
  const columns: Record<string, string> = {};
  for (const c of Array.isArray(args?.columns) ? args.columns : []) {
    const column = file!.columns!.find((x) => fold(x) === fold(c?.column));
    const field = fieldOf(w, c?.field);
    if (!column) problems.push(`The file has no column "${cut(c?.column, 60)}": it has ${JSON.stringify(file!.columns)}.`);
    else if (!field) problems.push(`${w.entity} has no field "${cut(c?.field, 60)}" to fill. It has: ${w.fields.map((f) => f.name).join(", ")}.`);
    else if (Object.values(columns).includes(field.name)) problems.push(`Two columns go to "${field.name}".`);
    else columns[column] = field.name;
  }
  if (!Object.keys(columns).length && !problems.length) problems.push("No column goes anywhere.");
  return { data: { entity: w.entity, file: file!, columns }, problems };
}

async function resolve({ entity, file, columns }: Asked, choices: Choices) {
  if (!writableRef(entity, "import")) loopar.throw({ code: 403, message: __("You can't do that here any more.") });
  const w = await writable(entity);
  const { header, rows } = sheetOf(file);
  const missing: string[] = [];
  const to = header.map((h, i) => choices[`c${i}`] ?? columns[h] ?? NONE);
  const twice = to.find((f, i) => f && to.indexOf(f) !== i);
  if (twice) missing.push(__("Two columns go to {0}.", [w.fields.find((f) => f.name === twice)?.label ?? twice]));
  for (const f of w.fields) if (f.required && f.name !== "name" && !f.default && !to.includes(f.name)) missing.push(__("No column gives {0}, which is required.", [f.label]));
  if (rows.length > MAX_IMPORT_ROWS) missing.push(__("An import takes up to {0} rows; this file has {1}.", [MAX_IMPORT_ROWS, rows.length]));

  const records = rows.map((r) => Object.fromEntries(to.flatMap((f, i) => (f ? [[f, String(r[i] ?? "")]] : []))) as Record<string, string>);
  // Its code is typed in the form and the file has none: made from its title.
  const coded = w.typed && !to.includes("name") && !!w.title && to.includes(w.title);
  const there = new Set<string>();
  if (coded) {
    for (const r of await loopar.db.getAll(entity, ["name"])) there.add(String(r.name));
    for (const r of records) {
      const code = codeOf(r[w.title!]);
      let name = code;
      for (let n = 2; code && there.has(name); n++) name = `${code}-${n}`;
      if (name) { r.name = name; there.add(name); }
    }
  } else if (w.typed && !to.includes("name")) missing.push(__("No column gives {0}, which is required.", [w.fields.find((f) => f.name === "name")?.label ?? "name"]));

  // Imported twice, or already there: by what they are called.
  const key = to.includes("name") ? "name" : w.title && to.includes(w.title) ? w.title : null;
  const known = new Set(key ? (await loopar.db.getAll(entity, [...new Set(["name", key])])).map((r: any) => fold(r[key])) : []);
  const fresh = records.map((r) => !key || !known.has(fold(r[key])));
  const repeated = fresh.filter((f) => !f).length;
  // With the same code they can't be added again.
  const skip = key === "name" || choices.repeated !== "add";
  const chosen = records.map((record, i) => ({ record, row: i + 2 })).filter((_, i) => !skip || fresh[i]);
  return { w, header, rows, to, missing, repeated, coded, canAdd: key !== "name", skip, chosen };
}

const said = (issues: { row: number; message: string }[], rowOf: (row: number) => number, max: number) => issues.slice(0, max).map((i) => __("Row {0}: {1}", [rowOf(i.row), i.message]));

async function view(data: Asked, choices: Choices): Promise<ActionCard> {
  const r = await resolve(data, choices);
  const tried = r.chosen.slice(0, TRIED);
  const notes: string[] = [];
  let failed = 0;
  if (!r.missing.length && tried.length) {
    const result = await importRecords(data.entity, { records: tried.map((c) => c.record), dryRun: true });
    failed = result.failed;
    if (failed) notes.push(__("{0} rows can't be imported and will be left out:", [failed]), ...said(result.issues, (n) => tried[n - 2]!.row, 5));
    if (r.chosen.length > tried.length) notes.push(__("The first {0} rows were tried; the rest are when it is imported.", [TRIED]));
  }
  if (r.coded) notes.push(__("The file has no code: it is made from the name of each one."));
  const good = r.chosen.length - failed;
  if (!r.missing.length && good <= 0) r.missing.push(r.repeated ? __("All of them are already there.") : __("No row can be imported."));
  const options = [{ value: NONE, label: __("Not imported") }, ...r.w.fields.map((f) => ({ value: f.name, label: f.required ? `${f.label} *` : f.label }))];
  return {
    title: __("Import {0}", [calledAs(data.entity)]),
    fields: [
      { key: "file", label: __("File"), kind: "shown", value: __("{0}: {1} rows", [data.file.name, r.rows.length]) },
      ...(r.repeated ? [{ key: "repeated", label: __("{0} are already there", [r.repeated]), kind: "choice" as const, value: r.skip ? "skip" : "add", options: [{ value: "skip", label: __("Leave them as they are") }, ...(r.canAdd ? [{ value: "add", label: __("Add them again") }] : [])] }] : []),
      ...r.header.map((h, i) => ({ key: `c${i}`, label: h, kind: "choice" as const, value: r.to[i]!, options })),
    ],
    rows: [], totals: [{ label: __("To import"), value: String(Math.max(0, good)), strong: true }],
    missing: r.missing, notes,
    buttons: [{ step: null, label: __("Import {0}", [Math.max(0, good)]), primary: true }],
  };
}

async function save(data: Asked, choices: Choices) {
  const r = await resolve(data, choices);
  if (r.missing.length) loopar.throw({ code: 400, message: r.missing.join("\n") });
  const result = await importRecords(data.entity, { records: r.chosen.map((c) => c.record) });
  if (!result.created) loopar.throw({ code: 400, message: [__("No row can be imported."), ...said(result.issues, (n) => r.chosen[n - 2]!.row, 5)].join("\n") });
  return {
    document: data.entity, name: data.file.name, link: `/desk/${data.entity}/list`,
    title: result.failed ? __("{0}: {1} imported, {2} left out", [calledAs(data.entity), result.created, result.failed]) : __("{0}: {1} imported", [calledAs(data.entity), result.created]),
  };
}

export const importAction: AssistantAction<Asked> = {
  name: "import",
  title: () => __("Import lists from Excel or CSV"),
  available: () => writableNames("import").length > 0,
  example: () => __("Import a list from Excel"),
  working: () => __("Preparing the import"),
  description: "Prepares the import of a spreadsheet the user attached: which column goes in which field. The user reviews it and imports.",
  guide: `- A spreadsheet with a list (customers, products, suppliers): read_data of the entity it belongs to, then propose_import with the columns that have a field for them; leave out the others and say which. You don't see the rows, and can't add them up or say what is in them: for that, once imported you can make a report.`,
  properties: {
    entity: { type: "string", description: "What each row is, by the name of its entity" }, file: { type: "string", description: "The name of the file, if there are several" },
    columns: { type: "array", items: { type: "object", properties: { column: { type: "string", description: "As the file calls it" }, field: { type: "string", description: "The name of the field" } }, required: ["column", "field"] } },
  },
  required: ["entity", "columns"],
  check,
  carry: ({ data: was, choices }, now) => (was.file.id === now.file.id && was.entity === now.entity && JSON.stringify(was.columns) === JSON.stringify(now.columns) ? choices : {}),
  view, save,
};
