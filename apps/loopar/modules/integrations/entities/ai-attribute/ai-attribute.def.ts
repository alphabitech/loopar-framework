// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type AIAttribute from "./ai-attribute.ts";

declare global { interface LooparDocuments { "AI Attribute": AIAttribute } }

export default defineEntity({
  name: "AI Attribute",
  module: "Integrations",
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
      node: "kx6ziyociw",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1, id: "input4_el166074450144" },
    },
    {
      node: "k0y1bn5nqi",
      element: INPUT,
      data: {
        name: "parent_document",
        label: "Parent Entity",
        type: "VARCHAR",
        hidden: 1,
        id: "input5_el166894301533",
      },
    },
    {
      node: "k8flv5kww5",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "kuqjouogv1",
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
      node: "row1_el972388547548",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "vypkclw0j",
          element: COL,
          data: {},
          elements: [
            {
              node: "input62_el43055869279",
              element: INPUT,
              data: {
                label: "Attribute",
                name: "attribute",
                id: "input63_el242730708471",
                required: 1,
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "yenh56yhq",
          element: COL,
          data: {},
          elements: [
            {
              node: "input67_el441411079187",
              element: INPUT,
              data: {
                label: "Value",
                name: "value",
                id: "input72_el275804881041",
                required: 1,
                in_list_view: 1,
                searchable: 1,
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
