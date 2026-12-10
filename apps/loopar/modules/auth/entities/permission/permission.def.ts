// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Permission from "./permission.ts";

declare global { interface LooparDocuments { "Permission": Permission } }

export default defineEntity({
  name: "Permission",
  module: "auth",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  read_only: 0,
  include_in_installer: 0,
  installer_insert_only: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  is_submittable: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "henq86j4x",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "ccesztxxg",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            type: "VARCHAR",
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            id: "input5_el58578246872",
            write_policy: "create_only",
            set_only_time: 1,
          },
        },
        { node: "henq86j4x_c1", element: COL, data: {} },
      ],
    },
    {
      node: "row1_el54333192042",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "75ts1goje",
          element: COL,
          data: {},
          elements: [
            {
              node: "select9_el226640358216",
              element: SELECT,
              data: {
                animation_duration: 1000,
                label: "Relation",
                name: "relation",
                in_list_view: 1,
                searchable: 1,
                options: `User
Role`,
              },
            },
          ],
        },
        {
          node: "99pnupsem",
          element: COL,
          data: {},
          elements: [
            {
              node: "input14_el631676402605",
              element: INPUT,
              data: {
                animation_duration: 1000,
                label: "Relation Name",
                name: "relation_name",
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "guy9hoa58",
          element: COL,
          data: {},
          elements: [
            {
              node: "zdb0bsczx",
              element: CONNECTION,
              data: { animation_duration: 1000, label: "App", name: "app", in_list_view: 1, options: "App" },
            },
          ],
        },
      ],
    },
    {
      node: "row_main",
      element: ROW,
      data: { layout: "[30,30,20,20]" },
      elements: [
        {
          node: "col_document",
          element: COL,
          data: {},
          elements: [
            {
              node: "lqx03r3nd",
              element: INPUT,
              data: {
                animation_duration: 1000,
                label: "Document",
                name: "document",
                description: "Ref name: Invoice, Auth, LooparHome, etc.",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                format: "text",
              },
            },
          ],
        },
        {
          node: "col_action",
          element: COL,
          data: {},
          elements: [
            {
              node: "35mzivfnx",
              element: INPUT,
              data: {
                animation_duration: 1000,
                label: "Action",
                name: "action",
                description: "Action name from controller actionsEnabled",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                format: "text",
              },
            },
          ],
        },
        {
          node: "col_scope",
          element: COL,
          data: {},
          elements: [
            {
              node: "select_scope",
              element: SELECT,
              data: {
                animation_duration: 1000,
                label: "Scope",
                name: "scope",
                description: "all = any record · own = only records the user created (or the entity's ownerField) · portal = only records of the subjects (e.g. customers) the portal user belongs to",
                options: `all
own
portal`,
                default_value: "all",
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "col_app",
          element: COL,
          data: {},
          elements: [
            {
              node: "switch8_el129082356546",
              element: SWITCH,
              data: { animation_duration: 1000, label: "Deny", name: "deny", in_list_view: 1, searchable: 1 },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "",
  title_fields: "",
  naming_series: "",
  resources: [],
  __version__: 53,
  __ENTITY__: "Entity",
});
