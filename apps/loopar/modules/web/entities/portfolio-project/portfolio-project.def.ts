// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type PortfolioProject from "./portfolio-project.ts";

declare global { interface LooparDocuments { "Portfolio Project": PortfolioProject } }

export default defineEntity({
  name: "Portfolio Project",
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
      node: "krokh33vqq",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "kwdocmns1l",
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
        { node: "cal3h7s4m", element: COL, data: {} },
      ],
    },
    {
      node: "card_project_info",
      element: PANEL,
      data: {
        label: "Project Info",
        title: "Project Info",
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
          node: "row_info_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_info_1a",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_title",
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
                  node: "f_slug",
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
                  node: "f_app",
                  element: CONNECTION,
                  data: { label: "App", name: "app", options: "App", required: 1, in_list_view: 1, searchable: 1 },
                },
                {
                  node: "f_category",
                  element: CONNECTION,
                  data: { label: "Category", name: "category", options: "Project Category", in_list_view: 1, searchable: 1 },
                },
              ],
            },
            {
              node: "col_info_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_published",
                  element: SWITCH,
                  data: { label: "Published", name: "published", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "f_featured",
                  element: SWITCH,
                  data: { label: "Featured", name: "featured", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "f_custom_url",
                  element: INPUT,
                  data: {
                    label: "Custom URL",
                    name: "custom_url",
                    type: "VARCHAR",
                    description: "Optional. If set, the project card in the listing links here instead of /Project/<slug>.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "card_content",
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
          node: "f_summary",
          element: TEXTAREA,
          data: {
            label: "Summary",
            name: "summary",
            description: "Short text shown in the project card.",
            translatable: 1,
          },
        },
        {
          node: "f_description",
          element: MARKDOWN_INPUT,
          data: { label: "Description", name: "description", translatable: 1 },
        },
        {
          node: "row_content_imgs",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_cover",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_cover_image",
                  element: IMAGE_INPUT,
                  data: { label: "Cover Image", name: "cover_image", accept: "image/*" },
                },
              ],
            },
            {
              node: "col_gallery",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_images",
                  element: IMAGE_INPUT,
                  data: {
                    label: "Gallery",
                    name: "images",
                    accept: "image/*",
                    multiple: 1,
                    description: "Multiple images shown in the project detail carousel.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "card_metadata",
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
          node: "row_meta_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_meta_1a",
              element: COL,
              data: {},
              elements: [
                { node: "f_start_date", element: DATE, data: { label: "Start Date", name: "start_date" } },
                { node: "f_end_date", element: DATE, data: { label: "End Date", name: "end_date" } },
                {
                  node: "f_client",
                  element: INPUT,
                  data: { label: "Client", name: "client", type: "VARCHAR", searchable: 1 },
                },
              ],
            },
            {
              node: "col_meta_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_external_url",
                  element: INPUT,
                  data: { label: "External URL", name: "external_url", type: "VARCHAR" },
                },
                {
                  node: "f_tags",
                  element: INPUT,
                  data: { label: "Tags", name: "tags", type: "VARCHAR", searchable: 1, description: "Comma-separated." },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations_wo8x94",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "title,slug,client,tags",
  title_fields: "title",
  resources: [],
  __ENTITY__: "Entity",
});
