// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ServiceCategory from "./service-category.ts";

declare global { interface LooparDocuments { "Service Category": ServiceCategory } }

export default defineEntity({
  name: "Service Category",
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
      node: "91135wry7f5uciqpmoxhlm",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "tf9x871y8x8qtzs6cl022d",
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
        { node: "h9o2de03k", element: COL, data: {} },
      ],
    },
    {
      node: "card_category",
      element: PANEL,
      data: {
        label: "Category",
        title: "Category",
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
          node: "row_cat_1",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "col_cat_1a",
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
                    description: "URL-friendly id. Auto-generated from Title if empty.",
                  },
                },
                {
                  node: "f_app",
                  element: CONNECTION,
                  data: { label: "App", name: "app", options: "App", in_list_view: 1, searchable: 1 },
                },
              ],
            },
            {
              node: "col_cat_1b",
              element: COL,
              data: {},
              elements: [
                {
                  node: "f_order",
                  element: INPUT,
                  data: {
                    label: "Order",
                    name: "order",
                    format: "int",
                    in_list_view: 1,
                    description: "Manual ordering in lists/menus (lower first).",
                  },
                },
                {
                  node: "f_icon",
                  element: ICON_INPUT,
                  data: { label: "Icon", name: "icon", description: "Optional. Shown when categories render with an icon." },
                },
              ],
            },
          ],
        },
        {
          node: "f_description",
          element: TEXTAREA,
          data: {
            label: "Description",
            name: "description",
            description: "Optional short description of the category.",
            translatable: 1,
          },
        },
      ],
    },
    {
      node: "i18n_translations_zyx8le",
      element: TEXTAREA,
      data: { name: "translations", label: "Translations", hidden: 1 },
    },
  ],
  search_fields: "title,slug",
  title_fields: "title",
  resources: [],
  __ENTITY__: "Entity",
});
