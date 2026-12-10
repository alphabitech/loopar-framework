// The entity's definition. Written by the Loopar designer; Loopar reads it at
// runtime and TypeScript reads it for the entity's field types.
export default defineEntity({
  id: "4",
  name: "System",
  module: "system",
  doc_structure: [
    {
      element: ROW,
      data: { name: "name_and_status_container", key: "vd4vwzkkc", label: "Row5" },
      elements: [
        {
          element: SELECT,
          data: {
            name: "__document_status__",
            label: "Status",
            options: `Active
Inactive
Draft
Pending
Approved
Rejected
Archived
Deleted`,
            default: "Active",
            hidden: 1,
            default_value: "Active",
            key: "6bxqh4q3l",
          },
          elements: [],
        },
        {
          element: ID,
          data: {
            label: "ID",
            name: "id",
            type: "integer",
            multiple: 0,
            not_validate_type: 0,
            required: 1,
            unique: 0,
            set_only_time: 0,
            readonly: 0,
            in_list_view: 0,
            searchable: 0,
            background_image: "[]",
            hidden: 1,
            disabled: 0,
            collapsed: 0,
            key: "j70wrkymy",
          },
          elements: [],
        },
      ],
    },
    {
      element: ROW,
      data: { name: "row21_el1070385084780", id: "row1_el221895048621", key: "9caxgpueh", label: "Row6" },
      elements: [
        {
          element: COL,
          data: { name: "col31_el189074530256", id: "col2_el704103478258", key: "el0ilq18l", label: "Col8" },
          elements: [
            {
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                format: "data",
                size: "md",
                type: "text",
                required: 1,
                unique: 1,
                set_only_time: 1,
                in_list_view: 1,
                id: "input61_el324821276447",
                searchable: 1,
                key: "qqn37k1mx",
              },
              elements: [],
            },
          ],
        },
        {
          element: COL,
          data: { name: "col29_el40034406760", id: "col3_el89724840896", key: "9etn7d3dc", label: "Col9" },
          elements: [
            {
              element: INPUT,
              data: {
                label: "Description",
                name: "description",
                format: "data",
                size: "md",
                type: "default",
                in_list_view: 1,
                searchable: 1,
                key: "gww27zlcn",
              },
              elements: [],
            },
          ],
        },
      ],
    },
    {
      element: ROW,
      data: { name: "row23_el1015938429903", id: "row2_el116498085570", key: "bficjmc5d", label: "Row7" },
      elements: [
        {
          element: COL,
          data: { name: "col35_el95037988743", id: "col4_el609411099401", key: "mtl6p17ig", label: "Col10" },
          elements: [
            {
              element: SELECT,
              data: {
                label: "App Name",
                name: "app_name",
                format: "data",
                size: "md",
                type: "default",
                options: "App",
                required: 1,
                in_list_view: 1,
                id: "select50_el790659869833",
                searchable: 1,
                key: "7drdvtlri",
              },
              elements: [],
            },
          ],
        },
        {
          element: COL,
          data: { name: "col33_el366818886999", id: "col5_el459069545307", key: "fwal8u7vu", label: "Col11" },
          elements: [
            {
              element: SELECT,
              data: {
                label: "Module Group",
                name: "module_group",
                format: "data",
                size: "md",
                type: "default",
                options: "Module Group",
                required: 1,
                in_list_view: 1,
                id: "select52_el1079759241317",
                key: "mcz22ir3u",
              },
              elements: [],
            },
          ],
        },
      ],
    },
    {
      element: ROW,
      data: { name: "row13_el1161295467393", id: "row3_el319933499044", key: "2rt1muk0f", label: "Row8" },
      elements: [
        {
          element: COL,
          data: { name: "col19_el1442829649711", id: "col6_el363597186478", key: "vfdjwkpmk", label: "Col12" },
          elements: [
            {
              element: ICON_INPUT,
              data: { id: "icon_input1_el542167344750", name: "icon", label: "Icon", key: "icon_input1_el542167344750" },
            },
          ],
        },
        {
          element: COL,
          data: { name: "col21_el570469363793", id: "col7_el677267625251", key: "mhullopnz", label: "Col13" },
          elements: [
            {
              element: SWITCH,
              data: {
                label: "In SIdebar",
                name: "in_sidebar",
                format: "data",
                size: "md",
                type: "default",
                id: "switch36_el112506116822",
                value: 1,
                key: "83gysiyo1",
              },
              elements: [],
            },
          ],
        },
      ],
    },
    {
      element: COL,
      data: { name: "col23_el664361870199", id: "col1_el852014376770", key: "f2madiawh", label: "Col14" },
      elements: [],
    },
    {
      element: DATE_TIME,
      data: {
        name: "deleted_at",
        label: "Deleted At",
        hidden: 1,
        id: "date_time18_el93924703170",
        key: "ang2iofc7",
      },
      elements: [],
    },
  ],
  __ENTITY__: "Controller Builder",
});
