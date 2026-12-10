// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type LegalNotice from "./legal-notice.ts";

declare global { interface LooparDocuments { "Legal Notice": LegalNotice } }

export default defineEntity({
  name: "Legal Notice",
  module: "Web",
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
  doc_structure: [
    {
      node: "ti71wo35u",
      element: INPUT,
      data: { name: "name", label: "Name", type: "VARCHAR", unique: 1, hidden: 1, write_policy: "create_only" },
    },
    {
      node: "auy7u06lq",
      element: PANEL,
      data: {
        label: "Notice",
        title: "Notice",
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
          node: "a5t53v6hd",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "uxkuq6w7f",
              element: COL,
              data: {},
              elements: [
                {
                  node: "oob2a1901",
                  element: INPUT,
                  data: {
                    label: "Title",
                    name: "title",
                    type: "VARCHAR",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "For example: Privacy Notice, Terms of Use, Cookie Notice.",
                    translatable: 1,
                  },
                },
                {
                  node: "fd0rbtvla",
                  element: INPUT,
                  data: {
                    label: "Slug",
                    name: "slug",
                    type: "VARCHAR",
                    in_list_view: 1,
                    searchable: 1,
                    description: "Last part of the public address (/legal/<slug>). Generated from the title when empty. Links and forms point to it, so change it with care.",
                  },
                },
                {
                  node: "wrynhus7v",
                  element: CONNECTION,
                  data: {
                    label: "App",
                    name: "app",
                    options: "App",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "The website this notice belongs to.",
                  },
                },
              ],
            },
            {
              node: "y3ynzmcw6",
              element: COL,
              data: {},
              elements: [
                {
                  node: "l0se1237a",
                  element: SWITCH,
                  data: {
                    label: "Published",
                    name: "published",
                    in_list_view: 1,
                    searchable: 1,
                    description: "Only published notices are shown on the website.",
                  },
                },
                {
                  node: "lfn7t8vth",
                  element: DATE,
                  data: {
                    label: "Effective Date",
                    name: "effective_date",
                    in_list_view: 1,
                    description: "Date from which this version applies.",
                  },
                },
                {
                  node: "32z1vmcrw",
                  element: DATE,
                  data: {
                    label: "Last Updated",
                    name: "last_updated",
                    description: "Set automatically when the content changes.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "zu9wq4lnz",
      element: PANEL,
      data: {
        label: "Content",
        title: "Content",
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
          node: "o4ohqtuev",
          element: TEXTAREA,
          data: {
            label: "Summary",
            name: "summary",
            description: "Optional. Short introduction shown under the title.",
            translatable: 1,
          },
        },
        {
          node: "y7b7b5rok",
          element: MARKDOWN_INPUT,
          data: {
            label: "Content",
            name: "description",
            description: "Full text of the notice. Write it, or have it reviewed, with your legal advisor.",
            translatable: 1,
          },
        },
      ],
    },
    {
      node: "i18n_translations_35905h",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "title,slug",
  title_fields: "title",
  resources: [],
  __ENTITY__: "Entity",
});
