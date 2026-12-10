// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ControllerBuilder from "./controller-builder.ts";

declare global { interface LooparDocuments { "Controller Builder": ControllerBuilder } }

export default defineEntity({
  name: "Controller Builder",
  build: "Controller",
  module: "developer",
  include_in_installer: 1,
  enabled_history: 0,
  enable_comments: 0,
  doc_structure: [
    {
      node: "b4d7ioqvc",
      element: ROW,
      data: { name: "name_and_status_container_base1", layout: "[50,50]" },
    },
    {
      node: "row1_el1175475926346",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "zxk27furb",
          element: COL,
          data: {},
          elements: [
            {
              node: "a4cppia30",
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
          node: "8k078erl2",
          element: COL,
          data: {},
          elements: [
            {
              node: "select6_el502226687930",
              element: CONNECTION,
              data: { label: "Module", name: "module", required: 1, in_list_view: 1, searchable: 1, options: "Module" },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Builder",
});
