/**
 * The values of an entity's fields, read from its definition
 * (`<entity>.def.ts`): each field's name and value type. Client-safe — the
 * server's models add their getters on top (definition-types.ts), the
 * client's form hooks use it as is:
 *
 *   import type definition from "../invoice.def.ts";
 *   const { getValue } = useForm<typeof definition>();
 *   getValue("status");   // "Draft" | "Sent" | …
 *
 * The element constants (INPUT, SELECT…) keep their literal names, so walking
 * the structure gives each field. Nothing is generated. The two tables below
 * are what TypeScript can't derive from the element definitions at runtime
 * (they are built in code, not literals); the unit test definition-file.test
 * keeps them in step with element-definition.ts.
 */
import type { EntityDefinition, StructureNode } from "./definition-shape.ts";

export type { EntityDefinition, StructureNode };

/** How each column format's value reads in code. */
export const FORMAT_KIND = {
  data: "string", email: "string", phone: "string", url: "string", password: "string",
  text: "string", mediumtext: "string", longtext: "string", uuid: "string",
  date: "string", datetime: "string", time: "string",
  percent: "numeric", int: "numeric", long_int: "numeric", float: "numeric",
  double: "numeric", decimal: "numeric", currency: "numeric", increments: "numeric",
  boolean: "flag",
  json: "any", jsonb: "any", blob: "any",
} as const;

/** The column format each writable element stores when its field sets none (resolveColumnFormatKey). */
export const ELEMENT_FORMAT = {
  input: "data", password: "text", date: "date", date_time: "datetime", time: "time",
  select: "text", connection: "data", textarea: "longtext", checkbox: "int", switch: "int",
  form_table: "data", markdown_input: "text", file_input: "longtext", image_input: "longtext",
  color_picker: "text", icon_input: "text", radio_group: "text", range: "decimal", rating: "int",
  id: "increments", tailwind: "longtext", designer: "longtext", slot: "data", metadata: "json",
  form_field: "text",
} as const;

/** Other names of a format (COLUMN_FORMATS aliases that aren't formats themselves). */
export const FORMAT_ALIAS = { integer: "int", bigint: "long_int", read_only: "data" } as const;

/** A number read from the database or a form can still be a string. */
type Numeric = number | string;
/** Checkbox/switch values: 0/1 in the database, booleans or strings from forms. */
type Flag = 0 | 1 | boolean | string;

interface KindValue { string: string; numeric: Numeric; flag: Flag; any: any }

type Format = keyof typeof FORMAT_KIND;
type WritableElement = keyof typeof ELEMENT_FORMAT;

/** Every node of a structure, nested ones included. */
type Nodes<L> = L extends readonly (infer N)[]
  ? N extends StructureNode
    ? N | (N extends { readonly elements: infer E } ? Nodes<E> : never)
    : never
  : never;

/** The nodes that are fields: a writable element with a name. */
export type FieldNode<D extends EntityDefinition> = Extract<
  Nodes<NonNullable<D["doc_structure"]>>,
  { readonly element: WritableElement; readonly data: { readonly name: string } }
>;

export type NameOf<N> = N extends { readonly data: { readonly name: infer K extends string } } ? K : never;

/** Lines of an options string. */
type Lines<S extends string, Acc extends string[] = []> =
  S extends `${infer L}\n${infer R}` ? Lines<R, [...Acc, L]> : [...Acc, S];
type Thirty = [unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown,
  unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown,
  unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown, unknown];
/** "AF:Afghanistan" → "AF". */
type OptionKey<L extends string> = L extends `${infer K}:${string}` ? K : L;
/**
 * A static select's options as a union of its values. Long lists (countries,
 * time zones) stay `string`: a union of hundreds helps no one in the editor.
 */
type OptionValues<O> = O extends string
  ? O extends "" | `[${string}` | `{${string}`
    ? string
    : Lines<O> extends infer T extends string[]
      ? T extends readonly [...Thirty, unknown, ...unknown[]] ? string : OptionKey<T[number]>
      : string
  : string;

/** The format a format/type name stands for (resolveColumnFormat), or never when none. */
type FormatKey<F extends string> = Lowercase<F> extends Format ? Lowercase<F>
  : Lowercase<F> extends keyof typeof FORMAT_ALIAS ? (typeof FORMAT_ALIAS)[Lowercase<F>]
  : never;

type ElementDefault<N> = N extends { readonly element: infer E extends WritableElement } ? (typeof ELEMENT_FORMAT)[E] : "data";

/** resolveColumnFormatKey: data.format, else data.type, else the element's own. */
type FormatOf<N> =
  N extends { readonly data: { readonly format: infer F extends string } }
    ? [FormatKey<F>] extends [never] ? ElementDefault<N> : FormatKey<F>
  : N extends { readonly data: { readonly type: infer T extends string } }
    ? [FormatKey<T>] extends [never] ? ElementDefault<N> : FormatKey<T>
  : ElementDefault<N>;

type Multiple = { readonly data: { readonly multiple: 1 | "1" | true | "true" } };

export type FieldValue<N> =
  // Child rows: read (a promise of the rows) and written (the rows) differently.
  N extends { readonly element: "form_table" } ? any
  // A structure: its JSON text or its parsed nodes.
  : N extends { readonly element: "designer" } ? any
  : N extends { readonly element: "checkbox" | "switch" } ? Flag
  : N extends { readonly element: "connection" } ? string
  : N extends { readonly element: "select" | "radio_group" } & Multiple ? string
  : N extends { readonly element: "select" | "radio_group"; readonly data: { readonly options: infer O } } ? OptionValues<O>
  // `type: "number"` is the input's type, not a column format: the column is
  // text (the element's own), the values numbers.
  : N extends { readonly data: { readonly format: string } } ? KindValue[(typeof FORMAT_KIND)[FormatOf<N>]]
  : N extends { readonly data: { readonly type: "number" } } ? Numeric
  : KindValue[(typeof FORMAT_KIND)[FormatOf<N>]];

/** Fields CoreDocument itself declares: a model never redeclares them. */
export type BaseFields = "id" | "name";

/** Fields ContactFormBase declares for every contact form entity. */
export type ContactFormOwnFields = "app" | "status" | "submitted_at" | "ip_address" | "normalized_email" | "spam_score" | "spam_reasons";

/**
 * The values of the fields a definition declares (`id` and `name` included:
 * a form has them too). `Own`: fields to leave out.
 */
export type FieldValues<D extends EntityDefinition, Own extends string = never> = {
  -readonly [N in FieldNode<D> as Exclude<NameOf<N>, Own>]: FieldValue<N>;
};

/** The names of the fields a definition declares. */
export type FieldName<D extends EntityDefinition> = keyof FieldValues<D> & string;
