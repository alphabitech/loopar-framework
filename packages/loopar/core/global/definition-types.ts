/**
 * A model's fields, read from its definition (`<entity>.def.ts`): their
 * values (definition-values.ts) and the getter each field gets
 * (`getCompanyName`). Server-only: the getters are server documents.
 *
 *   import type definition from "./company.def.ts";
 *   export default interface Company extends FieldsOf<typeof definition> {}
 */
import type DynamicField from "../document/dynamic-field.ts";
import type { BaseFields, ContactFormOwnFields, EntityDefinition, FieldNode, FieldValue, NameOf } from "./definition-values.ts";

export { ELEMENT_FORMAT, FORMAT_ALIAS, FORMAT_KIND } from "./definition-values.ts";
export type { ContactFormOwnFields, EntityDefinition, FieldName, FieldValues, StructureNode } from "./definition-values.ts";

/** "tax_id_label" → "TaxIdLabel" (the getter a field gets: getTaxIdLabel). */
type Pascal<S extends string> = S extends `${infer H}_${infer T}` ? `${Capitalize<H>}${Pascal<T>}` : Capitalize<S>;

/**
 * The fields a definition declares, with their getters (`getCompanyName`).
 * `Own`: fields the model's base class already declares (ContactFormOwnFields).
 */
export type FieldsOf<D extends EntityDefinition, Own extends string = never> = {
  -readonly [N in FieldNode<D> as Exclude<NameOf<N>, BaseFields | Own>]: FieldValue<N>;
} & {
  readonly [N in FieldNode<D> as NameOf<N> extends BaseFields | Own ? never : `get${Pascal<NameOf<N>>}`]: DynamicField;
};
