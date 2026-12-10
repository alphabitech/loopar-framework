// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Resources from "./resources.ts";

declare global { interface LooparDocuments { "Resources": Resources } }

export default defineEntity({
  name: "Resources",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 1,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "2hqg17jxh",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1, id: "input2_el612574956277" },
    },
    {
      node: "j9cqffpa3",
      element: INPUT,
      data: {
        name: "parent_document",
        label: "Parent Entity",
        type: "VARCHAR",
        hidden: 1,
        id: "input3_el681960700759",
      },
    },
    {
      node: "34f5tizy5",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "zf9flejzr",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            type: "VARCHAR",
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            id: "input4_el621571830193",
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "row2_el283428372152",
      element: ROW,
      data: { class: "p-2", layout: "[50,50]" },
      elements: [
        {
          node: "select125_el286292828785",
          element: SELECT,
          data: {
            label: "Type",
            name: "type",
            in_list_view: 1,
            searchable: 1,
            options: `JS
CSS`,
            id: "select29_el1471896952853",
            required: 1,
          },
        },
        {
          node: "input134_el57728266819",
          element: INPUT,
          data: {
            label: "Path",
            name: "path",
            in_list_view: 1,
            searchable: 1,
            background_blend_mode: "overlay",
            background_size: "cover",
            text_align: "left",
            required: 1,
            id: "input19_el1190911040421",
          },
        },
        {
          node: "select405_el86013028163",
          element: SELECT,
          data: {
            label: "Apply on",
            name: "apply_on",
            in_list_view: 1,
            searchable: 1,
            options: `list
form
all`,
            background_blend_mode: "overlay",
            background_size: "cover",
            text_align: "left",
            id: "select9_el1105910237313",
          },
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
