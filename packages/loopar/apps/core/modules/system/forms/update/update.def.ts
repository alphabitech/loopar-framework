// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Update from "./update.ts";

declare global { interface LooparDocuments { "Update": Update } }

export default defineEntity({ name: "Update", __APP__: "core", __ENTITY__: "Form Builder", doc_structure: [] });
