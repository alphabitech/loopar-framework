// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Letterhead from "./letterhead.ts";

declare global { interface LooparDocuments { "Letterhead": Letterhead } }

export default defineEntity({
  name: "Letterhead",
  module: "core",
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
      node: "lh_note",
      element: MARKDOWN,
      data: {
        label: "Note",
        value: "The company name, logo, address, contact and tax ID printed in the header come from **Company**. A letterhead adds a tagline and a footer.",
      },
    },
    {
      node: "lh_name_container",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "lh_name",
          element: INPUT,
          data: {
            name: "name",
            label: "Name",
            required: 1,
            type: "VARCHAR",
            in_list_view: 1,
            unique: 1,
            searchable: 1,
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "lh_card_company",
      element: PANEL,
      data: {
        label: "Company",
        title: "Company",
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
          node: "lh_row_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "lh_col_1a",
              element: COL,
              data: {},
              elements: [
                { node: "lh_tagline", element: INPUT, data: { name: "tagline", label: "Tagline", type: "VARCHAR" } },
                {
                  node: "lh_default",
                  element: SWITCH,
                  data: {
                    name: "is_default",
                    label: "Default letterhead",
                    in_list_view: 1,
                    description: "Used by print formats that don't pick one, and by the standard format.",
                  },
                },
              ],
            },
            { node: "lh_col_1b", element: COL, data: {}, elements: [] },
          ],
        },
      ],
    },
    {
      node: "lh_card_contact",
      element: PANEL,
      data: {
        label: "Contact",
        title: "Contact",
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
          node: "lh_footer",
          element: TEXTAREA,
          data: {
            name: "footer",
            label: "Footer",
            description: "Printed at the bottom of the sheet (terms, legal line…).",
          },
        },
      ],
    },
  ],
  search_fields: "company_name",
  title_fields: "company_name",
  resources: [],
  __ENTITY__: "Entity",
});
