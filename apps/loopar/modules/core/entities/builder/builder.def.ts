// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type BuilderFactory from "./builder.ts";

declare global { interface LooparDocuments { "Builder": BuilderFactory } }

export default defineEntity({
  name: "Builder",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 1,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "row1_el827703294459",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col1_el1203810687257",
          element: COL,
          data: {},
          elements: [
            {
              node: "input6_el1173239299712",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                required: 1,
                type: "VARCHAR",
                in_list_view: 1,
                unique: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
            {
              node: "select6_el73793606081",
              element: SELECT,
              data: {
                label: "Build",
                name: "build",
                required: 1,
                in_list_view: true,
                searchable: true,
                options: `Entity
View
Page
Form
Builder
Doctype
Controller`,
              },
            },
          ],
        },
        {
          node: "col3_el368742371475",
          element: COL,
          data: {},
          elements: [
            {
              node: "select8_el556583137446",
              element: CONNECTION,
              data: {
                label: "Module",
                name: "module",
                options: "Module",
                in_list_view: true,
                searchable: true,
                required: 1,
              },
            },
            {
              node: "switch6_el270151849151",
              element: SWITCH,
              data: { label: "Incluide in Installer", name: "include_in_installer" },
            },
            {
              node: "switch34_el876198659268",
              element: SWITCH,
              data: { animation_duration: 1000, label: "Enable history", name: "enabled_history" },
            },
            {
              node: "switch36_el488758068702",
              element: SWITCH,
              data: { animation_duration: 1000, label: "Enable comments", name: "enable_comments" },
            },
          ],
        },
      ],
    },
    {
      node: "designer2_el52350855816",
      element: DESIGNER,
      data: { label: "Builder Structure", name: "doc_structure" },
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
