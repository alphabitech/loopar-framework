// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type SideMenu from "./side-menu.ts";

declare global { interface LooparDocuments { "Side Menu": SideMenu } }

export default defineEntity({
  name: "Side Menu",
  module: "developer",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "ss5a1ng7d",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "integer", hidden: 1 },
    },
    {
      node: "qco7vd6yh",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Document", type: "text", hidden: 1 },
    },
    {
      node: "whia6n1qv",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "2br73ymk1",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            type: "VARCHAR",
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "form_table1_el42152357939",
      element: FORM_TABLE,
      data: { name: "form_table1_el42152357939", label: "Form_table1", options: "Side Menu Item" },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
