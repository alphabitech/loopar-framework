// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Announcement from "./announcement.ts";

declare global { interface LooparDocuments { "Announcement": Announcement } }

export default defineEntity({
  name: "Announcement",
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
      node: "a4e40bc9a",
      element: INPUT,
      data: { name: "name", label: "Name", type: "VARCHAR", unique: 1, hidden: 1, write_policy: "create_only" },
    },
    {
      node: "ee758fe17",
      element: PANEL,
      data: {
        label: "Announcement",
        title: "Announcement",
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
          node: "b8ca43892",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "1083cb2a2",
              element: COL,
              data: {},
              elements: [
                {
                  node: "febee32f8",
                  element: INPUT,
                  data: {
                    label: "Headline",
                    name: "headline",
                    type: "VARCHAR",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "Short and bold, e.g. WOMAN-OWNED | MINORITY-OWNED or We're hiring. Shown on every screen size.",
                    translatable: 1,
                  },
                },
                {
                  node: "60fcdf198",
                  element: TEXTAREA,
                  data: {
                    label: "Message",
                    name: "message",
                    description: "Optional. Shown next to the headline on wide screens; keep it to one line.",
                    translatable: 1,
                  },
                },
                {
                  node: "497caec0d",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "2be2e4e74",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "6fe8648cd",
                          element: INPUT,
                          data: {
                            label: "Link Text",
                            name: "link_label",
                            type: "VARCHAR",
                            placeholder: "Learn more",
                            translatable: 1,
                          },
                        },
                      ],
                    },
                    {
                      node: "6c798fe19",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "5ef4c969a",
                          element: INPUT,
                          data: {
                            label: "Link URL",
                            name: "link_url",
                            type: "VARCHAR",
                            placeholder: "/about-us",
                            description: "A page of the site (/about-us) or a full address.",
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "ec01301c3",
              element: COL,
              data: {},
              elements: [
                {
                  node: "a70dbae27",
                  element: CONNECTION,
                  data: {
                    label: "App",
                    name: "app",
                    options: "App",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "The website that shows it.",
                  },
                },
                {
                  node: "2a034494b",
                  element: SWITCH,
                  data: { label: "Published", name: "published", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "b37e860e7",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "930a70391",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "187aca7eb",
                          element: DATE,
                          data: { label: "Starts On", name: "starts_on", in_list_view: 1, description: "Empty: from now." },
                        },
                      ],
                    },
                    {
                      node: "8e491c9e3",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "0bd757fac",
                          element: DATE,
                          data: {
                            label: "Ends On",
                            name: "ends_on",
                            in_list_view: 1,
                            description: "Empty: no end (a permanent statement).",
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "3777da540",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "bbc9203c8",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "67860767a",
                          element: SELECT,
                          data: {
                            label: "Color",
                            name: "variant",
                            options: `primary
accent
neutral`,
                            default: "primary",
                            description: "From the site's theme.",
                          },
                        },
                      ],
                    },
                    {
                      node: "19455b9d1",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "221b45c85",
                          element: INPUT,
                          data: {
                            label: "Priority",
                            name: "priority",
                            format: "int",
                            description: "When several are active, the highest shows.",
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "37bd5ffb9",
                  element: SWITCH,
                  data: {
                    label: "Visitors can close it",
                    name: "dismissible",
                    description: "Shows a close button; a visitor who closes it doesn't see this announcement again.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations_bwjtzf",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "headline,message",
  title_fields: "headline",
  resources: [],
  __ENTITY__: "Entity",
});
