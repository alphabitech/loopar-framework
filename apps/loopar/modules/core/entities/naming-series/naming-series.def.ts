// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type NamingSeries from "./naming-series.ts";

declare global { interface LooparDocuments { "Naming Series": NamingSeries } }

export default defineEntity({
  name: "Naming Series",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  search_fields: "name",
  title_fields: "name",
  resources: [],
  doc_structure: [
    {
      node: "ns_name_row",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "ns_col1",
          element: COL,
          data: {},
          elements: [
            {
              node: "ns_name",
              element: INPUT,
              data: {
                name: "name",
                label: "Series",
                required: 1,
                type: "VARCHAR",
                in_list_view: 1,
                unique: 1,
                searchable: 1,
                description: "Text around the counter (#), e.g. CLI-# or INV-2026-#.",
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "ns_col2",
          element: COL,
          data: {},
          elements: [
            {
              node: "ns_current",
              element: INPUT,
              data: {
                name: "current",
                label: "Current",
                format: "int",
                in_list_view: 1,
                description: "Last number issued. The next record gets this plus one.",
              },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
