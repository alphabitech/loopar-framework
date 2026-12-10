// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type WorkflowTransition from "./workflow-transition.ts";

declare global { interface LooparDocuments { "Workflow Transition": WorkflowTransition } }

export default defineEntity({
  name: "Workflow Transition",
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
  search_fields: "action",
  title_fields: "action",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "wft_17",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "wft_18",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "wft_19",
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
      node: "wft_28",
      element: ROW,
      data: { layout: "[22,26,18,34]" },
      elements: [
        {
          node: "wft_24",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_20",
              element: INPUT,
              data: { name: "action", label: "Action", required: 1, in_list_view: 1, description: "Button label." },
            },
          ],
        },
        {
          node: "wft_25",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_21",
              element: INPUT,
              data: {
                name: "from_state",
                label: "From",
                required: 1,
                in_list_view: 1,
                description: "Comma-separated states, or * for any non-final state.",
              },
            },
          ],
        },
        {
          node: "wft_26",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_22",
              element: INPUT,
              data: { name: "to_state", label: "To", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "wft_27",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_23",
              element: INPUT,
              data: {
                name: "allowed_roles",
                label: "Roles",
                in_list_view: 1,
                description: "Comma-separated. Empty = anyone who can update.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "wft_35",
      element: ROW,
      data: { layout: "[34,33,33]" },
      elements: [
        {
          node: "wft_32",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_29",
              element: INPUT,
              data: {
                name: "required_fields",
                label: "Required fields",
                in_list_view: 1,
                description: "Comma-separated fields asked before applying.",
              },
            },
          ],
        },
        {
          node: "wft_33",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_30",
              element: INPUT,
              data: {
                name: "method",
                label: "Method",
                description: "Model method run by the transition; must be listed in the model's static workflowMethods.",
              },
            },
          ],
        },
        {
          node: "wft_34",
          element: COL,
          data: {},
          elements: [
            { node: "wft_31", element: INPUT, data: { name: "confirm", label: "Confirm message" } },
          ],
        },
      ],
    },
    {
      node: "wft_42",
      element: ROW,
      data: { layout: "[25,25,25,25]" },
      elements: [
        {
          node: "wft_39",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_36",
              element: SELECT,
              data: {
                name: "notify",
                label: "Notify",
                options: `None
Submitter
Roles`,
                default: "None",
              },
            },
          ],
        },
        {
          node: "wft_40",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_37",
              element: SELECT,
              data: {
                name: "style",
                label: "Button",
                options: `default
primary
destructive`,
                default: "default",
              },
            },
          ],
        },
        {
          node: "wft_41",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_38",
              element: SWITCH,
              data: {
                name: "allow_submitter",
                label: "Submitter can run",
                description: "Portal phase: the submitter can run it from their link.",
              },
            },
          ],
        },
        {
          node: "wft_44",
          element: COL,
          data: {},
          elements: [
            {
              node: "wft_43",
              element: SWITCH,
              data: {
                name: "system_only",
                label: "System only",
                description: "Hidden from users: applied by model code (a signature, a scheduled job).",
              },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
