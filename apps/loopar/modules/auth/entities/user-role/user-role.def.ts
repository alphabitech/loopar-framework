// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type UserRole from "./user-role.ts";

declare global { interface LooparDocuments { "User Role": UserRole } }

export default defineEntity({
  name: "User Role",
  module: "auth",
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
      node: "m37evnolk",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "uld6ev2y8",
          element: INPUT,
          data: {
            hidden: 1,
            animation_duration: 1000,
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
      ],
    },
    {
      node: "row_main",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_user",
          element: COL,
          data: {},
          elements: [
            {
              node: "0m6wdl6cs",
              element: CONNECTION,
              data: {
                animation_duration: 1000,
                label: "User",
                name: "user",
                required: 1,
                in_list_view: 1,
                options: "User",
              },
            },
          ],
        },
        {
          node: "col_role",
          element: COL,
          data: {},
          elements: [
            {
              node: "9spi4qgkl",
              element: CONNECTION,
              data: {
                animation_duration: 1000,
                label: "Role",
                name: "role",
                required: 1,
                in_list_view: 1,
                options: "Role",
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
