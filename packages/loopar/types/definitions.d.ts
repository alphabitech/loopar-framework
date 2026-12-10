// Types of entity definitions, global for the server project: models and
// .def.ts files use them without imports (core/global/definition-types.ts).

declare global {
  /** A model's fields, read from its definition: `interface Invoice extends FieldsOf<typeof definition> {}`. */
  type FieldsOf<
    D extends import("../core/global/definition-shape.ts").EntityDefinition,
    Own extends string = never,
  > = import("../core/global/definition-types.ts").FieldsOf<D, Own>;
  /** Fields ContactFormBase declares: a contact form model passes them as `Own`. */
  type ContactFormOwnFields = import("../core/global/definition-types.ts").ContactFormOwnFields;
}

export {};
