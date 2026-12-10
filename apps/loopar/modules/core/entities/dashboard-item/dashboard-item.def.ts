// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type DashboardItem from "./dashboard-item.ts";

declare global { interface LooparDocuments { "Dashboard Item": DashboardItem } }

export default defineEntity({
  name: "Dashboard Item",
  module: "core",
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
  search_fields: "label",
  title_fields: "label",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "di_parent_id",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "di_parent_doc",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "di_name",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "di_r1",
      element: ROW,
      data: { layout: "[20,30,30,20]" },
      elements: [
        {
          node: "di_r1_c0",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_type",
              element: SELECT,
              data: {
                name: "item_type",
                label: "Type",
                options: `chart:Chart
number:Number`,
                default: "chart",
                required: 1,
                in_list_view: 1,
              },
            },
          ],
        },
        {
          node: "di_r1_c1",
          element: COL,
          data: {},
          elements: [
            { node: "di_label", element: INPUT, data: { name: "label", label: "Label", in_list_view: 1 } },
          ],
        },
        {
          node: "di_r1_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_chart",
              element: CONNECTION,
              data: {
                name: "chart",
                label: "Chart",
                options: "Dashboard Chart",
                in_list_view: 1,
                display_on: "item_type == 'chart'",
              },
            },
          ],
        },
        {
          node: "di_r1_c3",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_width",
              element: SELECT,
              data: {
                name: "width",
                label: "Width",
                options: `3:1/4
4:1/3
6:1/2
8:2/3
12:Full`,
                default: "6",
                in_list_view: 1,
              },
            },
          ],
        },
      ],
    },
    {
      node: "di_r2",
      element: ROW,
      data: { layout: "[25,20,20,35]" },
      elements: [
        {
          node: "di_r2_c0",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_entity",
              element: INPUT,
              data: { name: "entity", label: "Entity", display_on: "item_type == 'number'" },
            },
          ],
        },
        {
          node: "di_r2_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_aggregate",
              element: SELECT,
              data: {
                name: "aggregate",
                label: "Value",
                options: `count:Count
sum:Sum
avg:Average
min:Min
max:Max`,
                default: "count",
                display_on: "item_type == 'number'",
              },
            },
          ],
        },
        {
          node: "di_r2_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_value",
              element: INPUT,
              data: { name: "value_field", label: "Value field", display_on: "item_type == 'number'" },
            },
            {
              node: "di_format",
              element: SELECT,
              data: {
                name: "format",
                label: "Format",
                options: `number:Number
currency:Currency`,
                default: "number",
                display_on: "item_type == 'number'",
              },
            },
            {
              node: "di_prefix",
              element: INPUT,
              data: { name: "prefix", label: "Prefix", display_on: "item_type == 'number'" },
            },
          ],
        },
        {
          node: "di_r2_c3",
          element: COL,
          data: {},
          elements: [
            {
              node: "di_filter",
              element: TEXTAREA,
              data: {
                name: "filter",
                label: "Filter",
                display_on: "item_type == 'number'",
                description: "JSON of field: value. Tokens: \"@me\", \"@today\".",
              },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
