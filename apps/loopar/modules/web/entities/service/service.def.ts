// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Service from "./service.ts";

declare global { interface LooparDocuments { "Service": Service } }

export default defineEntity({
  name: "Service",
  module: "Web",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "vx1zuz35duidjxt6ne60it",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[50,50]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
      },
      elements: [
        {
          node: "rfe06tq5ccglohbho3xndi",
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
        { node: "dxlqhq8c8", element: COL, data: {} },
      ],
    },
    {
      node: "card_identity",
      element: PANEL,
      data: {
        label: "Identity",
        title: "Identity",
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
          node: "row_id_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_id_1a",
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
                  node: "f_category",
                  element: CONNECTION,
                  data: { label: "Category", name: "category", options: "Service Category", in_list_view: 1, searchable: 1 },
                },
                {
                  node: "f_app",
                  element: CONNECTION,
                  data: { label: "App", name: "app", options: "App", required: 1, in_list_view: 1, searchable: 1 },
                },
              ],
            },
            {
              node: "col_id_1b",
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
                  node: "f_order",
                  element: INPUT,
                  data: {
                    label: "Order",
                    name: "order",
                    format: "int",
                    description: "Manual ordering in lists (lower first).",
                    in_list_view: 1,
                  },
                },
                {
                  node: "f_tags",
                  element: INPUT,
                  data: {
                    label: "Tags",
                    name: "tags",
                    type: "VARCHAR",
                    searchable: 1,
                    description: "Comma-separated. Use the same tag on a Project to cross-link them.",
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
          node: "f_tagline",
          element: INPUT,
          data: {
            label: "Tagline",
            name: "tagline",
            type: "VARCHAR",
            description: "Short impact phrase, shown in hero. ~60 chars.",
            translatable: 1,
          },
        },
        {
          node: "f_summary",
          element: TEXTAREA,
          data: {
            label: "Summary",
            name: "summary",
            description: "Short text shown in the card. ~140 chars.",
            translatable: 1,
          },
        },
        {
          node: "f_description",
          element: MARKDOWN_INPUT,
          data: { label: "Description", name: "description", translatable: 1 },
        },
        {
          node: "f_deliverables",
          element: MARKDOWN_INPUT,
          data: {
            label: "Deliverables",
            name: "deliverables",
            description: "Bullet list of what's included.",
            translatable: 1,
          },
        },
        {
          node: "f_not_included",
          element: MARKDOWN_INPUT,
          data: {
            label: "Not included",
            name: "not_included",
            description: "Optional. Bullet list of explicit exclusions.",
            translatable: 1,
          },
        },
      ],
    },
    {
      node: "card_visual",
      element: PANEL,
      data: {
        label: "Visual",
        title: "Visual",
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
          node: "row_visual_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_visual_1a",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_icon",
                  element: ICON_INPUT,
                  data: { label: "Icon", name: "icon", description: "Primary visual identifier in the card." },
                },
              ],
            },
            {
              node: "col_visual_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_cover_image",
                  element: IMAGE_INPUT,
                  data: {
                    label: "Cover Image",
                    name: "cover_image",
                    accept: "image/*",
                    description: "Optional. Used when no icon is set, or as alternative.",
                  },
                },
              ],
            },
          ],
        },
        {
          node: "f_images",
          element: IMAGE_INPUT,
          data: {
            label: "Gallery",
            name: "images",
            accept: "image/*",
            multiple: 1,
            description: "Multiple images for the service detail carousel.",
          },
        },
      ],
    },
    {
      node: "card_pricing",
      element: PANEL,
      data: {
        label: "Pricing",
        title: "Pricing",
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
          node: "row_pricing_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_pricing_1a",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_pricing_model",
                  element: SELECT,
                  data: {
                    label: "Pricing model",
                    name: "pricing_model",
                    options: `hidden
fixed
from
hourly
custom`,
                    description: "hidden = don't show price at all. custom = 'Contact us'.",
                  },
                },
                { node: "f_price", element: INPUT, data: { label: "Price", name: "price", format: "decimal" } },
              ],
            },
            {
              node: "col_pricing_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_currency",
                  element: INPUT,
                  data: { label: "Currency", name: "currency", type: "VARCHAR", placeholder: "EUR / USD / MXN" },
                },
                {
                  node: "f_price_unit",
                  element: INPUT,
                  data: {
                    label: "Price unit",
                    name: "price_unit",
                    type: "VARCHAR",
                    placeholder: "/ project, / month, / hour",
                    translatable: 1,
                  },
                },
                {
                  node: "f_duration_estimate",
                  element: INPUT,
                  data: {
                    label: "Duration estimate",
                    name: "duration_estimate",
                    type: "VARCHAR",
                    placeholder: "4-6 weeks, 1-2 months, Ongoing",
                    translatable: 1,
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "card_cta",
      element: PANEL,
      data: {
        label: "Call to action",
        title: "Call to action",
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
          node: "row_cta_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_cta_1a",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_cta_label",
                  element: INPUT,
                  data: {
                    label: "CTA label",
                    name: "cta_label",
                    type: "VARCHAR",
                    placeholder: "Get started",
                    translatable: 1,
                  },
                },
                {
                  node: "f_cta_url",
                  element: INPUT,
                  data: { label: "CTA URL", name: "cta_url", type: "VARCHAR", placeholder: "/contact?service=..." },
                },
              ],
            },
            {
              node: "col_cta_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_cta_secondary_label",
                  element: INPUT,
                  data: { label: "Secondary CTA label", name: "cta_secondary_label", type: "VARCHAR", translatable: 1 },
                },
                {
                  node: "f_cta_secondary_url",
                  element: INPUT,
                  data: { label: "Secondary CTA URL", name: "cta_secondary_url", type: "VARCHAR" },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "card_seo",
      element: PANEL,
      data: {
        label: "SEO",
        title: "SEO",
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
          node: "f_seo_title",
          element: INPUT,
          data: {
            label: "SEO title",
            name: "seo_title",
            type: "VARCHAR",
            description: "Browser and search result title of the detail page. Defaults to the Title. ~60 chars.",
            translatable: 1,
          },
        },
        {
          node: "f_seo_description",
          element: TEXTAREA,
          data: {
            label: "SEO description",
            name: "seo_description",
            description: "Search result description of the detail page. Defaults to the Summary. ~160 chars.",
            translatable: 1,
          },
        },
      ],
    },
    {
      node: "i18n_translations_tv8wvv",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "title,slug,tagline,tags,category",
  title_fields: "title",
  resources: [],
  __ENTITY__: "Entity",
});
