// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type DeskPin from "./desk-pin.ts";

declare global { interface LooparDocuments { "Desk Pin": DeskPin } }

export default defineEntity({
  name: "Desk Pin",
  module: "core",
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
  search_fields: "",
  title_fields: "",
  doc_structure: [
    {
      node: "row_desk_pin",
      element: ROW,
      data: { name: "row_desk_pin_name" },
      elements: [
        {
          node: "input_desk_pin_name",
          element: INPUT,
          data: {
            label: "Name",
            name: "name",
            required: 1,
            unique: 1,
            type: "VARCHAR",
            in_list_view: 0,
            searchable: 0,
            write_policy: "create_only",
            set_only_time: 1,
          },
        },
      ],
    },
    {
      node: "row_desk_pin_main",
      element: ROW,
      data: { name: "row_desk_pin_main" },
      elements: [
        {
          node: "col_desk_pin_main",
          element: COL,
          data: { name: "col_desk_pin_main" },
          elements: [
            {
              node: "connection_desk_pin_user",
              element: CONNECTION,
              data: {
                label: "User",
                name: "owner_user",
                options: "User",
                required: 1,
                in_list_view: 1,
                list_order: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
            {
              node: "textarea_desk_pin_json",
              element: TEXTAREA,
              data: {
                label: "Pins",
                name: "pins_json",
                rows: 8,
                description: "Pages pinned to the user's shortcuts menu (link, label, icon), as JSON. Written by the menu itself.",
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
