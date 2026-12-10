// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type SideMenuItem from "./side-menu-item.ts";

declare global { interface LooparDocuments { "Side Menu Item": SideMenuItem } }

export default defineEntity({
  name: "Side Menu Item",
  module: "developer",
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
  doc_structure: [
    {
      node: "pfjkzudkv",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "282sc6yxp",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "ibaim0wr2",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "gclg4avyn",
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
      node: "row2_el2008755878",
      element: ROW,
      data: {},
      elements: [
        {
          node: "col1_el348989695331",
          element: COL,
          data: {},
          elements: [
            {
              node: "input18_el268709944464",
              element: INPUT,
              data: { name: "label", label: "Label", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "col2_el555144629740",
          element: COL,
          data: {},
          elements: [
            {
              node: "input20_el379680170247",
              element: INPUT,
              data: { name: "link_to", label: "To", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "col3_el103998182393",
          element: COL,
          data: {},
          elements: [
            {
              node: "input22_el65905895036",
              element: INPUT,
              data: { name: "parent", label: "Parent", in_list_view: 1 },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
