// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Post from "./post.ts";

declare global { interface LooparDocuments { "Post": Post } }

export default defineEntity({
  name: "Post",
  module: "Web",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 1,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "we51dl7d0",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "ov80ee73f",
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
        { node: "21pvzq8sx", element: COL, data: {} },
      ],
    },
    {
      node: "nxrnnfuwf",
      element: PANEL,
      data: {
        label: "Post Info",
        title: "Post Info",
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
          node: "lpi9tfctu",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "mc118jfjm",
              element: COL,
              data: {},
              elements: [
                {
                  node: "no4m3w4cj",
                  element: INPUT,
                  data: {
                    label: "Title",
                    name: "title",
                    type: "VARCHAR",
                    required: 1,
                    in_list_view: 1,
                    searchable: 1,
                    translatable: 1,
                  },
                },
                {
                  node: "gl9m0ae8c",
                  element: INPUT,
                  data: {
                    label: "Slug",
                    name: "slug",
                    type: "VARCHAR",
                    unique: 1,
                    in_list_view: 1,
                    searchable: 1,
                    description: "URL-friendly identifier. Auto-generated from Title if empty.",
                  },
                },
                {
                  node: "iqwagkglr",
                  element: CONNECTION,
                  data: { label: "App", name: "app", options: "App", required: 1, in_list_view: 1, searchable: 1 },
                },
                {
                  node: "4xswuf7ih",
                  element: INPUT,
                  data: { label: "Author", name: "author", type: "VARCHAR", searchable: 1 },
                },
              ],
            },
            {
              node: "skji4ho95",
              element: COL,
              data: {},
              elements: [
                {
                  node: "7jedz7hlh",
                  element: SWITCH,
                  data: { label: "Published", name: "published", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "8x3nusy60",
                  element: SWITCH,
                  data: { label: "Featured", name: "featured", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "9hpmtzyyz",
                  element: DATE,
                  data: {
                    label: "Published On",
                    name: "published_on",
                    in_list_view: 1,
                    description: "Set automatically the first time the post is published.",
                  },
                },
                {
                  node: "as99r4ixn",
                  element: INPUT,
                  data: {
                    label: "Reading Time",
                    name: "reading_time",
                    format: "int",
                    description: "Minutes. Calculated from the content on save.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "1alue35b4",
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
          node: "sllgjyzqb",
          element: TEXTAREA,
          data: {
            label: "Summary",
            name: "summary",
            description: "Short excerpt shown in the post card and under the title.",
            translatable: 1,
          },
        },
        {
          node: "4z62j3e8x",
          element: MARKDOWN_INPUT,
          data: { label: "Content", name: "description", translatable: 1 },
        },
        {
          node: "m6yxtvzcq",
          element: IMAGE_INPUT,
          data: { label: "Cover Image", name: "cover_image", accept: "image/*" },
        },
      ],
    },
    {
      node: "xu7l7ox0l",
      element: PANEL,
      data: {
        label: "Metadata",
        title: "Metadata",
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
          node: "g7w2qin2i",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "lupc85fe0",
              element: COL,
              data: {},
              elements: [
                {
                  node: "7h7956zdw",
                  element: INPUT,
                  data: { label: "Tags", name: "tags", type: "VARCHAR", searchable: 1, description: "Comma-separated." },
                },
              ],
            },
            {
              node: "4htv477eo",
              element: COL,
              data: {},
              elements: [
                {
                  node: "zhm603yc0",
                  element: INPUT,
                  data: {
                    label: "Canonical URL",
                    name: "canonical_url",
                    type: "VARCHAR",
                    description: "Optional. Original URL if the post was first published elsewhere.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations_ahgwgi",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "title,slug,author,tags",
  title_fields: "title",
  resources: [],
  __ENTITY__: "Entity",
});
