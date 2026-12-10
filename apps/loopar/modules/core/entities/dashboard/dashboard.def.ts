// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Dashboard from "./dashboard.ts";

declare global { interface LooparDocuments { "Dashboard": Dashboard } }

export default defineEntity({
  name: "Dashboard",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "name,description",
  title_fields: "name",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "db_name_row",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "db_name",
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
      node: "db_r1",
      element: ROW,
      data: { layout: "[50,25,25]" },
      elements: [
        {
          node: "db_r1_c0",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_description",
              element: INPUT,
              data: { name: "description", label: "Description", in_list_view: 1 },
            },
          ],
        },
        {
          node: "db_r1_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_app",
              element: CONNECTION,
              data: {
                name: "app",
                label: "App",
                options: "App",
                in_list_view: 1,
                description: "App whose sidebar lists it.",
              },
            },
          ],
        },
        {
          node: "db_r1_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "db_in_sidebar",
              element: SWITCH,
              data: { name: "in_sidebar", label: "Show in sidebar", in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "db_card_items",
      element: PANEL,
      data: {
        label: "Items",
        title: "Items",
        variant: "solid",
        rounded: "lg",
        padding: "lg",
        bg_color: "card",
        bg_opacity: "100",
        border_color: "border",
        border_opacity: "100",
        border_width: "1",
        glow_color: "none",
        backdrop_blur: false,
        hoverable: false,
        focusable: false,
      },
      elements: [
        {
          node: "db_items",
          element: FORM_TABLE,
          data: { name: "items", label: "Items", options: "Dashboard Item" },
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
