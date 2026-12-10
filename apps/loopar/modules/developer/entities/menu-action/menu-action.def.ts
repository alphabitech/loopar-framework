// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type MenuAction from "./menu-action.ts";

declare global { interface LooparDocuments { "Menu Action": MenuAction } }

export default defineEntity({
  name: "Menu Action",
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
      node: "gzc5az4fd",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "wj56qfc8x",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "yx51pde23",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "o6grgzgxq",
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
      node: "row1_el100178803653",
      element: ROW,
      data: {},
      elements: [
        {
          node: "col1_el53286929095",
          element: COL,
          data: {},
          elements: [
            {
              node: "icon_input1_el394980504043",
              element: ICON_INPUT,
              data: { label: "Icon", name: "icon", in_list_view: 1, searchable: 1, required: 1 },
            },
          ],
        },
        {
          node: "col3_el660482372712",
          element: COL,
          data: {},
          elements: [
            {
              node: "input28_el919563649838",
              element: INPUT,
              data: { label: "Action", name: "action", required: 1, in_list_view: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "yst9h2op0",
          element: COL,
          data: {},
          elements: [
            {
              node: "rohf14svz",
              element: INPUT,
              data: {
                label: "Button Text",
                name: "label",
                in_list_view: 1,
                description: "Optional. Shows the action as a button with this text (the icon is used on small screens).",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
