// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Role from "./role.ts";

declare global { interface LooparDocuments { "Role": Role } }

export default defineEntity({
  name: "Role",
  module: "auth",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "tabs1_el254373986968",
      element: TABS,
      data: { class: "border-none", animation_duration: 1000 },
      elements: [
        {
          node: "tab_el137132628013",
          element: TAB,
          data: { label: "Role Info", animation_duration: 1000 },
          elements: [
            {
              node: "row_main",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_role_name",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "ti5hy3d3s",
                      element: INPUT,
                      data: {
                        animation_duration: 1000,
                        id: "input5_el150872451135",
                        label: "Name",
                        name: "name",
                        required: 1,
                        unique: 1,
                        in_list_view: 1,
                        searchable: 1,
                        type: "VARCHAR",
                        write_policy: "create_only",
                      },
                    },
                    {
                      node: "select3_el7537923746",
                      element: CONNECTION,
                      data: {
                        animation_duration: 1000,
                        label: "App",
                        name: "app",
                        required: 1,
                        in_list_view: 1,
                        options: "App",
                      },
                    },
                  ],
                },
                {
                  node: "col_flags",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "4jtd7oyhf",
                      element: SWITCH,
                      data: { name: "is_system_role", label: "System Role", description: "System roles cannot be deleted" },
                    },
                    {
                      node: "bvdp6ebzq",
                      element: SWITCH,
                      data: { name: "disabled", label: "Disabled", in_list_view: 1 },
                    },
                  ],
                },
              ],
            },
            {
              node: "row_description",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "col_description",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "zj0plii7b",
                      element: TEXTAREA,
                      data: { name: "description", label: "Description", format: "text" },
                    },
                  ],
                },
                { node: "xzgqss0iu", element: COL, data: {} },
              ],
            },
            {
              node: "row_includes",
              element: ROW,
              data: { layout: "[100]" },
              elements: [
                {
                  node: "col_includes",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "rinc_table",
                      element: FORM_TABLE,
                      data: {
                        name: "includes",
                        label: "Includes roles",
                        options: "Role Include",
                        description: "This role also holds every permission of the roles listed here (and of the roles they include).",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "tab_el567469545406",
          element: TAB,
          data: { label: "Permissions", animation_duration: 1000 },
          elements: [
            {
              node: "slot1_el277318848609",
              element: SLOT,
              data: { label: "Slot1", name: "permissions", animation_duration: 1000 },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
