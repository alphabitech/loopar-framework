/**
 * The source files Loopar writes for a document (entity, page, form…), all
 * from here: its model and its controller when it is saved
 * (fileManage.makeClass), its form or its page when someone starts one in the
 * designer's "Code" tab (core/document/entity-code.ts).
 *
 * `stem`: the document's folder and file name (`cash-shift`).
 */

const lines = (...parts: (string | false | null | undefined | (string | false)[])[]) =>
  `${parts.flat().filter((line) => line !== false && line != null).join("\n")}\n`;

const pascal = (stem: string) => stem.split("-").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("");

/** The definition's import: `folder` is where the definition is, seen from the file. */
const definitionImport = (stem: string, folder: string) => `import type definition from '${folder}/${stem}.def.ts';`;

export interface ClassTemplate {
  name: string;
  /** Name → module it comes from. */
  imports?: Record<string, string>;
  /** `import X from` instead of `import { X } from`. */
  defaultImports?: boolean;
  extend?: string | null;
  /**
   * The entity's stem: the class takes its fields from its definition, and
   * registers in LooparDocuments under the entity's name (read from the
   * definition too: the line is the same in every model).
   */
  fieldsOf?: string | null;
}

/** A model, a controller, an installer. */
export const classTemplate = ({ name, imports = {}, defaultImports = false, extend = null, fieldsOf = null }: ClassTemplate) => lines(
  Object.entries(imports).map(([ref, file]) => `import ${defaultImports ? ref : `{ ${ref} }`} from '${file}';`),
  fieldsOf && definitionImport(fieldsOf, "."),
  "",
  !!fieldsOf && [
    `export default interface ${name} extends FieldsOf<typeof definition> {}`,
    `declare global { interface LooparDocuments extends Record<(typeof definition)["name"], ${name}> {} }`,
    "",
  ],
  `export default class ${name}${extend ? ` extends ${extend}` : ""} {`,
  "  constructor(props) {",
  `    ${extend ? "super(props);" : "Object.assign(this, props);"}`,
  "  }",
  "}",
);

/** An entity's form: `client/<stem>-form.tsx`. */
export const formTemplate = (stem: string) => lines(
  "import { useForm, FormLayout } from '@loopar/form';",
  definitionImport(stem, ".."),
  "",
  `export default function ${pascal(stem)}Form() {`,
  "  const { getValue } = useForm<typeof definition>();",
  "",
  "  return <FormLayout />;",
  "}",
);

/** A page: `client/<stem>-page.tsx`. */
export const pageTemplate = (stem: string) => lines(
  "import { PageLayout } from '@loopar/page';",
  "",
  `export default function ${pascal(stem)}Page() {`,
  "  return <PageLayout />;",
  "}",
);
