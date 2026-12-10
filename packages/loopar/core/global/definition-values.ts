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
 * the structure gives each field. What each field's value is comes from where
 * Loopar itself reads it: the column formats (their `kind`) and the writable
 * elements (their `format` and `value`) in element-definition.ts. Nothing is
 * generated or copied.
 */
import type { CORE_ELEMENTS, CORE_FORMATS, ELEMENT_GROUPS } from "./element-definition.ts";
import type { EntityDefinition, StructureNode } from "./definition-shape.ts";

export type { EntityDefinition, StructureNode };

type Formats = typeof CORE_FORMATS;
type Format = keyof Formats;

/** Other names of a format: its aliases that aren't formats themselves (resolveColumnFormat). */
type AliasOf<F extends Format> = Formats[F] extends { readonly aliases: readonly (infer A extends string)[] } ? Exclude<A, Format> : never;
type FormatAliases = { [A in { [F in Format]: AliasOf<F> }[Format]]: { [F in Format]: A extends AliasOf<F> ? F : never }[Format] };

/** The groups whose elements are fields (ELEMENT_GROUPS[group].writable). */
type WritableGroup = { [G in keyof typeof ELEMENT_GROUPS]: (typeof ELEMENT_GROUPS)[G]["writable"] extends true ? G : never }[keyof typeof ELEMENT_GROUPS];
type WritableDefinition = (typeof CORE_ELEMENTS)[WritableGroup][number];
type WritableElement = WritableDefinition["element"];
type ElementOf<E> = Extract<WritableDefinition, { readonly element: E }>;

/** A number read from the database or a form can still be a string. */
type Numeric = number | string;
/** Checkbox/switch values: 0/1 in the database, booleans or strings from forms. */
type Flag = 0 | 1 | boolean | string;

interface KindValue { string: string; numeric: Numeric; flag: Flag; any: any }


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

/** The format a format name stands for (resolveColumnFormat), or never when none. */
type FormatKey<F extends string> = Lowercase<F> extends Format ? Lowercase<F>
  : Lowercase<F> extends keyof FormatAliases ? FormatAliases[Lowercase<F>]
  : never;

/** The element's own format (resolveColumnFormatKey). */
type ElementFormat<N> = N extends { readonly element: infer E } ? ElementOf<E>["format"] : "data";

/** resolveColumnFormatKey: data.format, else the element's own. */
type FormatOf<N> =
  N extends { readonly data: { readonly format: infer F extends string } }
    ? [FormatKey<F>] extends [never] ? ElementFormat<N> : FormatKey<F>
    : ElementFormat<N>;

/** The element's own reading of its value, when it isn't its format's. */
type ValueRule<N> = N extends { readonly element: infer E } ? ElementOf<E> extends { readonly value: infer V } ? V : never : never;

type Multiple = { readonly data: { readonly multiple: 1 | "1" | true | "true" } };

type RuleValue<N, R> =
  // Child rows: read (a promise of the rows) and written (the rows) differently.
  R extends "rows" ? any
  // A structure: its JSON text or its parsed nodes.
  : R extends "structure" ? any
  : R extends "flag" ? Flag
  : R extends "record" ? string
  : N extends Multiple ? string
  : N extends { readonly data: { readonly options: infer O } } ? OptionValues<O>
  : string;

export type FieldValue<N> = [ValueRule<N>] extends [never]
  ? KindValue[Formats[FormatOf<N>]["kind"]]
  : RuleValue<N, ValueRule<N>>;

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
