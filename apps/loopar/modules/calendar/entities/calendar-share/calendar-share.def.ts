// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type CalendarShare from "./calendar-share.ts";

declare global { interface LooparDocuments { "Calendar Share": CalendarShare } }

export default defineEntity({
  name: "Calendar Share",
  module: "calendar",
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
  search_fields: "name,role",
  title_fields: "role",
  doc_structure: [
    {
      node: "csh_pi",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "csh_pd",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "csh_n",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "csh_r",
      element: CONNECTION,
      data: { name: "role", label: "Role", options: "Role", required: 1, in_list_view: 1 },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
