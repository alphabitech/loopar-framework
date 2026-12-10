// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Workflow from "./workflow.ts";

declare global { interface LooparDocuments { "Workflow": Workflow } }

export default defineEntity({
  name: "Workflow",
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
  search_fields: "name,document",
  title_fields: "document",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "wf_44",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "wf_43",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            type: "VARCHAR",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            hidden: 1,
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "wf_53",
      element: ROW,
      data: { layout: "[30,25,25,20]" },
      elements: [
        {
          node: "wf_49",
          element: COL,
          data: {},
          elements: [
            {
              node: "wf_45",
              element: INPUT,
              data: {
                name: "document",
                label: "Entity",
                required: 1,
                in_list_view: 1,
                searchable: 1,
                description: "Entity this workflow applies to (one workflow per entity).",
              },
            },
          ],
        },
        {
          node: "wf_50",
          element: COL,
          data: {},
          elements: [
            {
              node: "wf_46",
              element: INPUT,
              data: {
                name: "state_field",
                label: "State field",
                required: 1,
                in_list_view: 1,
                description: "Select field of the entity that holds the state.",
              },
            },
          ],
        },
        {
          node: "wf_51",
          element: COL,
          data: {},
          elements: [
            {
              node: "wf_47",
              element: CONNECTION,
              data: { name: "app", label: "App", options: "App", in_list_view: 1 },
            },
          ],
        },
        {
          node: "wf_52",
          element: COL,
          data: {},
          elements: [
            {
              node: "wf_48",
              element: SWITCH,
              data: { name: "active", label: "Active", default: 1, in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "wf_55",
      element: PANEL,
      data: {
        label: "States",
        title: "States",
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
          node: "wf_54",
          element: FORM_TABLE,
          data: { name: "states", label: "States", options: "Workflow State" },
        },
      ],
    },
    {
      node: "wf_57",
      element: PANEL,
      data: {
        label: "Transitions",
        title: "Transitions",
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
          node: "wf_56",
          element: FORM_TABLE,
          data: { name: "transitions", label: "Transitions", options: "Workflow Transition" },
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
