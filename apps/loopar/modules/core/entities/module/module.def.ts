// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Module from "./module.ts";

declare global { interface LooparDocuments { "Module": Module } }

export default defineEntity({
  name: "Module",
  module: "core",
  default_list_view: "Grid",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  read_only: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "9caxgpueh",
      element: ROW,
      data: { name: "row21_el1070385084780", id: "row1_el221895048621", layout: "[50,50]" },
      elements: [
        {
          node: "el0ilq18l",
          element: COL,
          data: { name: "col31_el189074530256", id: "col2_el704103478258" },
          elements: [
            {
              node: "qqn37k1mx",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                type: "VARCHAR",
                required: 1,
                unique: 1,
                in_list_view: 1,
                id: "input61_el324821276447",
                searchable: 1,
                write_policy: "create_only",
                set_only_time: 1,
              },
            },
          ],
        },
        {
          node: "9etn7d3dc",
          element: COL,
          data: { name: "col29_el40034406760", id: "col3_el89724840896" },
          elements: [
            {
              node: "gww27zlcn",
              element: INPUT,
              data: {
                label: "Description",
                name: "description",
                in_list_view: 1,
                searchable: 1,
                id: "input5_el290927964939",
              },
            },
          ],
        },
      ],
    },
    {
      node: "bficjmc5d",
      element: ROW,
      data: { name: "row23_el1015938429903", id: "row2_el116498085570", layout: "[50,50]" },
      elements: [
        {
          node: "mtl6p17ig",
          element: COL,
          data: { name: "col35_el95037988743", id: "col4_el609411099401" },
          elements: [
            {
              node: "7drdvtlri",
              element: CONNECTION,
              data: {
                animation_duration: 1000,
                id: "select50_el790659869833",
                label: "App Name",
                name: "app_name",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                options: "App",
              },
            },
          ],
        },
        {
          node: "module_app_desc_col",
          element: COL,
          data: {},
          elements: [
            {
              node: "module_app_desc",
              element: INPUT,
              data: { label: "App Description", name: "app_description", virtual: 1, formula: "app_name.description" },
            },
          ],
        },
      ],
    },
    {
      node: "sbm0row01",
      element: ROW,
      data: { name: "row_parent_module", id: "row_parent_module", layout: "[100]" },
      elements: [
        {
          node: "sbm0col01",
          element: COL,
          data: { name: "col_parent_module", id: "col_parent_module" },
          elements: [
            {
              node: "sbm0con01",
              element: CONNECTION,
              data: {
                label: "Parent Module",
                name: "parent_module",
                options: "Module",
                in_list_view: 1,
                searchable: 1,
                id: "connection_parent_module",
                description: "Makes this a submodule: it leaves the sidebar and its documents show as a section inside the parent module.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "2rt1muk0f",
      element: ROW,
      data: { name: "row13_el1161295467393", id: "row3_el319933499044", layout: "[50,50]" },
      elements: [
        {
          node: "vfdjwkpmk",
          element: COL,
          data: { name: "col19_el1442829649711", id: "col6_el363597186478" },
          elements: [
            { node: "icon_input1_el542167344750", element: ICON_INPUT, data: { name: "icon", label: "Icon" } },
          ],
        },
        {
          node: "mhullopnz",
          element: COL,
          data: { name: "col21_el570469363793", animation_duration: 1000, id: "col7_el677267625251" },
          elements: [
            {
              node: "83gysiyo1",
              element: SWITCH,
              data: { label: "In SIdebar", name: "in_sidebar", id: "switch36_el112506116822", value: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "f2madiawh",
      element: COL,
      data: { name: "col23_el664361870199", id: "col1_el852014376770" },
    },
  ],
  search_fields: "name",
  title_fields: "description",
  naming_series: "",
  resources: [],
  __ENTITY__: "Entity",
});
