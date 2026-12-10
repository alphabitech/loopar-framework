// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type IconManager from "./icon-manager.ts";

declare global { interface LooparDocuments { "Icon Manager": IconManager } }

export default defineEntity({
  name: "Icon Manager",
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
      node: "row1_el992836364631",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "4f3w96mi6",
          element: COL,
          data: {},
          elements: [
            {
              node: "input52_el570217571436",
              element: INPUT,
              data: {
                animation_duration: 1000,
                label: "Name",
                name: "name",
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
        { node: "4pyt0b8m3", element: COL, data: {} },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
