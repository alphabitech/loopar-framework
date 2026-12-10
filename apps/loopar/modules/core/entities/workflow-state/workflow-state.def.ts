// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type WorkflowState from "./workflow-state.ts";

declare global { interface LooparDocuments { "Workflow State": WorkflowState } }

export default defineEntity({
  name: "Workflow State",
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
  search_fields: "state",
  title_fields: "state",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "wfs_1",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "wfs_2",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "wfs_3",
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
      node: "wfs_16",
      element: ROW,
      data: { layout: "[20,12,10,10,12,36]" },
      elements: [
        {
          node: "wfs_10",
          element: COL,
          data: {},
          elements: [
            {
              node: "wfs_4",
              element: INPUT,
              data: { name: "state", label: "State", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "wfs_11",
          element: COL,
          data: {},
          elements: [
            {
              node: "wfs_5",
              element: SELECT,
              data: {
                name: "color",
                label: "Color",
                options: `gray
blue
amber
green
red
violet`,
                default: "gray",
                in_list_view: 1,
              },
            },
          ],
        },
        {
          node: "wfs_12",
          element: COL,
          data: {},
          elements: [
            { node: "wfs_6", element: SWITCH, data: { name: "is_initial", label: "Initial", in_list_view: 1 } },
          ],
        },
        {
          node: "wfs_13",
          element: COL,
          data: {},
          elements: [
            { node: "wfs_7", element: SWITCH, data: { name: "is_final", label: "Final", in_list_view: 1 } },
          ],
        },
        {
          node: "wfs_14",
          element: COL,
          data: {},
          elements: [
            {
              node: "wfs_8",
              element: SWITCH,
              data: { name: "show_on_board", label: "On board", default: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "wfs_15",
          element: COL,
          data: {},
          elements: [
            {
              node: "wfs_9",
              element: INPUT,
              data: {
                name: "public_label",
                label: "Public label",
                in_list_view: 1,
                description: "Shown to the submitter in the portal. Empty = hidden.",
              },
            },
          ],
        },
        {
          element: COL,
          data: {},
          elements: [
            {
              element: SELECT,
              data: {
                name: "doc_status",
                label: "Document status",
                options: `
Submitted
Cancelled`,
                description: "Submittable entities: entering this state submits (or cancels) the record.",
              },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
