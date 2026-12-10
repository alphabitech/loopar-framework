// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type EntityDirectory from "./entity-directory.ts";

declare global { interface LooparDocuments { "Entity Directory": EntityDirectory } }

export default defineEntity({
  name: "Entity Directory",
  module: "developer",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 1,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "edir_name",
      element: INPUT,
      data: { name: "name", label: "Name", in_list_view: 1, searchable: 1, write_policy: "display_only" },
    },
    {
      node: "edir_label",
      element: INPUT,
      data: { name: "label", label: "Label", in_list_view: 1, write_policy: "display_only" },
    },
    {
      node: "edir_type",
      element: INPUT,
      data: { name: "type", label: "Type", in_list_view: 1, write_policy: "display_only" },
    },
    {
      node: "edir_app",
      element: INPUT,
      data: { name: "app", label: "App", in_list_view: 1, write_policy: "display_only" },
    },
  ],
  search_fields: "name",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
