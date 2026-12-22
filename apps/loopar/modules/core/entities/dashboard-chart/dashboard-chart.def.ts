// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Dashboard Chart",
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
  search_fields: "name,entity",
  title_fields: "name",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "dc_name_row",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "dc_name",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            write_policy: "create_only",
          },
        },
        {
          node: "dc_app",
          element: CONNECTION,
          data: {
            name: "app",
            label: "App",
            options: "App",
            in_list_view: 1,
            searchable: 1,
            description: "App whose installer ships this chart. Empty: it belongs to this site only.",
          },
        },
      ],
    },
    {
      node: "dc_card_data",
      element: PANEL,
      data: {
        label: "Data",
        title: "Data",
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
          node: "dc_r1",
          element: ROW,
          data: { layout: "[34,33,33]" },
          elements: [
            {
              node: "dc_r1_c0",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_entity",
                  element: INPUT,
                  data: {
                    name: "entity",
                    label: "Entity",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "Entity whose records are charted.",
                  },
                },
              ],
            },
            {
              node: "dc_r1_c1",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_type",
                  element: SELECT,
                  data: {
                    name: "chart_type",
                    label: "Chart type",
                    options: `bar:Bar
line:Line
area:Area
donut:Donut`,
                    default: "bar",
                    required: 1,
                    in_list_view: 1,
                  },
                },
              ],
            },
            {
              node: "dc_r1_c2",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_label",
                  element: INPUT,
                  data: { name: "label", label: "Series label", description: "Empty = the chart name." },
                },
              ],
            },
          ],
        },
        {
          node: "dc_r2",
          element: ROW,
          data: { layout: "[34,33,33]" },
          elements: [
            {
              node: "dc_r2_c0",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_aggregate",
                  element: SELECT,
                  data: {
                    name: "aggregate",
                    label: "Value",
                    options: `count:Count
sum:Sum
avg:Average`,
                    default: "count",
                    required: 1,
                  },
                },
              ],
            },
            {
              node: "dc_r2_c1",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_value",
                  element: INPUT,
                  data: { name: "value_field", label: "Value field", description: "Numeric field for Sum / Average." },
                },
              ],
            },
            {
              node: "dc_r2_c2",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_filter",
                  element: TEXTAREA,
                  data: {
                    name: "filter",
                    label: "Filter",
                    description: "JSON of field: value (equality). Tokens: \"@me\", \"@today\".",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "dc_card_group",
      element: PANEL,
      data: {
        label: "Grouping",
        title: "Grouping",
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
          node: "dc_r3",
          element: ROW,
          data: { layout: "[25,25,25,25]" },
          elements: [
            {
              node: "dc_r3_c0",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_group_by",
                  element: SELECT,
                  data: {
                    name: "group_by",
                    label: "Group by",
                    options: `time:Over time
field:By field`,
                    default: "time",
                    required: 1,
                  },
                },
              ],
            },
            {
              node: "dc_r3_c1",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_x",
                  element: INPUT,
                  data: {
                    name: "x_field",
                    label: "Field",
                    required: 1,
                    description: "Date field (over time) or the field to group by.",
                  },
                },
              ],
            },
            {
              node: "dc_r3_c2",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_grain",
                  element: SELECT,
                  data: {
                    name: "time_grain",
                    label: "Period",
                    options: `day:Day
week:Week
month:Month
year:Year`,
                    default: "day",
                    display_on: "group_by == 'time'",
                  },
                },
              ],
            },
            {
              node: "dc_r3_c3",
              element: COL,
              data: {},
              elements: [
                {
                  node: "dc_span",
                  element: SELECT,
                  data: {
                    name: "timespan",
                    label: "Range",
                    options: `7:Last 7 days
30:Last 30 days
90:Last 90 days
365:Last 12 months
0:All time`,
                    default: "30",
                    display_on: "group_by == 'time'",
                  },
                },
                {
                  node: "dc_limit",
                  element: INPUT,
                  data: {
                    name: "top_n",
                    label: "Top",
                    format: "int",
                    default: "8",
                    description: "Groups shown; the rest add up as Other.",
                    display_on: "group_by == 'field'",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    { node: "dc_description", element: TEXTAREA, data: { name: "description", label: "Description" } },
  ],
  __ENTITY__: "Entity",
});
