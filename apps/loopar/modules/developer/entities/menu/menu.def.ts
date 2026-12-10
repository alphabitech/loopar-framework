// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Menu from "./menu.ts";

declare global { interface LooparDocuments { "Menu": Menu } }

export default defineEntity({
  name: "Menu",
  module: "developer",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "pwwqvzxs9",
      element: ROW,
      data: { name: "row1_el368149693461", id: "row1_el1125972624751" },
      elements: [
        {
          node: "znbdmqq28",
          element: COL,
          data: { name: "col1_el63827769422", id: "col1_el1169242613022" },
          elements: [
            {
              node: "r4aqix31o",
              element: INPUT,
              data: {
                name: "name",
                label: "Name",
                type: "VARCHAR",
                required: 1,
                in_list_view: 1,
                unique: 1,
                id: "input113_el456199185098",
                searchable: 1,
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "a6ndttfe8",
          element: COL,
          data: { name: "col13_el309559321120", id: "col2_el6173029487" },
          elements: [
            {
              node: "lslsv9klb",
              element: CONNECTION,
              data: { label: "App", name: "app", options: "App", required: 1, in_list_view: 1, searchable: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "36bf0u33b",
      element: PANEL,
      data: {
        name: "card1_el822827655976",
        id: "card1_el100448107235",
        label: "Menu Options",
        title: "Menu Options",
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
          node: "x35qyehde",
          element: ROW,
          data: { name: "row66_el758035327712", id: "row2_el69023868511" },
          elements: [
            {
              node: "il5o19c3u",
              element: COL,
              data: { name: "col217_el6455019522", id: "col3_el341362108339" },
              elements: [
                {
                  node: "hua296wx9",
                  element: SWITCH,
                  data: { name: "fixed", id: "switch272_el233291824421", label: "Fixed" },
                },
                {
                  node: "va7brlrie",
                  element: SWITCH,
                  data: { name: "full_width", id: "switch273_el692424543357", label: "Full Width" },
                },
              ],
            },
            {
              node: "41m7hfn2z",
              element: COL,
              data: { name: "col252_el826794391393", id: "col4_el468410700525" },
              elements: [
                {
                  node: "8k9xk113s",
                  element: SWITCH,
                  data: { name: "opacity", id: "switch275_el226809097762", label: "Opacity" },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "xgmyafthx",
      element: FORM_TABLE,
      data: { name: "menu_items", id: "form_table1_el84633202600", label: "Menu Items", options: "Menu Item" },
    },
  ],
  search_fields: "name",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
