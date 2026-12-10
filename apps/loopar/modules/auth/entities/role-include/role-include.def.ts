// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type RoleInclude from "./role-include.ts";

declare global { interface LooparDocuments { "Role Include": RoleInclude } }

export default defineEntity({
  name: "Role Include",
  module: "auth",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 1,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "",
  title_fields: "role",
  naming_series: "",
  doc_structure: [
    {
      node: "rinc_1",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "rinc_2",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "rinc_3",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        hidden: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "rinc_4",
      element: CONNECTION,
      data: { name: "role", label: "Role", options: "Role", required: 1, in_list_view: 1 },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
