/**
 * The shape of an entity definition (`<entity>.def.ts`). Kept apart from
 * definition-types.ts, which reads server documents: the global
 * `defineEntity` (types/globals.d.ts) is seen by the client project too.
 */

/** A node of a definition's structure (layout or field). */
export interface StructureNode {
  readonly element: string;
  readonly node?: string;
  readonly data?: { readonly [key: string]: unknown };
  readonly elements?: readonly StructureNode[];
}

/** What `defineEntity` takes: the entity's settings and its structure. */
export interface EntityDefinition {
  readonly name: string;
  readonly doc_structure?: readonly StructureNode[];
  readonly [key: string]: unknown;
}
