// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type AI from "./ai.ts";

declare global { interface LooparDocuments { "AI": AI } }

export default defineEntity({
  name: "AI",
  module: "Integrations",
  default_list_view: "List",
  is_single: 1,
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
      node: "input_ai_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "text",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "row_ai_settings",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_ai_1",
          element: COL,
          data: {},
          elements: [
            {
              node: "select_ai_model",
              element: CONNECTION,
              data: { label: "AI Model", name: "ai_model", required: 1, options: "AI Model" },
            },
          ],
        },
        { node: "col_ai_2", element: COL, data: {} },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
