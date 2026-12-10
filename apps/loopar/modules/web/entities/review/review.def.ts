// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Review from "./review.ts";

declare global { interface LooparDocuments { "Review": Review } }

export default defineEntity({
  name: "Review",
  module: "Web",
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
      node: "k7iydsdr38",
      element: INPUT,
      data: {
        hidden: 1,
        animation_duration: 1000,
        id: "input4_el308228237318",
        label: "Parent ID",
        name: "parent_id",
        in_list_view: 1,
        searchable: 1,
        type: "VARCHAR",
      },
    },
    {
      node: "kdxpqwl4l3",
      element: INPUT,
      data: {
        hidden: 1,
        animation_duration: 1000,
        id: "input5_el595603550876",
        label: "Parent Entity",
        name: "parent_document",
        type: "VARCHAR",
      },
    },
    {
      node: "noli8qby8",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "8rds08ddj",
          element: INPUT,
          data: {
            hidden: 1,
            animation_duration: 1000,
            id: "input2_el208023981488",
            label: "Name",
            name: "name",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            type: "VARCHAR",
            write_policy: "create_only",
          },
        },
        { node: "hws29vmbd", element: COL, data: {} },
      ],
    },
    {
      node: "row1_el53508344789",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "7hir90vgs",
          element: COL,
          data: {},
          elements: [
            {
              node: "input4_el420747139935",
              element: INPUT,
              data: {
                disabled: 1,
                animation_duration: 1000,
                label: "Author Name",
                name: "author_name",
                in_list_view: 1,
                searchable: 1,
              },
            },
            {
              node: "input8_el460742707758",
              element: INPUT,
              data: {
                disabled: 1,
                animation_duration: 1000,
                label: "City",
                name: "city",
                in_list_view: 1,
                searchable: 1,
              },
            },
          ],
        },
        {
          node: "cnu38osjd",
          element: COL,
          data: {},
          elements: [
            {
              node: "input6_el624183696046",
              element: INPUT,
              data: { disabled: 1, animation_duration: 1000, label: "Rating", name: "rating", format: "int" },
            },
            {
              node: "input21_el604148025085",
              element: INPUT,
              data: { disabled: 1, animation_duration: 1000, label: "Page id", name: "page_id" },
            },
          ],
        },
      ],
    },
    {
      node: "textarea1_el677790226383",
      element: TEXTAREA,
      data: { label: "Comment", name: "comment", disabled: 1, animation_duration: 1000 },
    },
    {
      node: "row2_el946105668843",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "bk7mlubcp",
          element: COL,
          data: {},
          elements: [
            {
              node: "input17_el44416081873",
              element: INPUT,
              data: { disabled: 1, animation_duration: 1000, label: "Helpful", name: "helpful", format: "int" },
            },
          ],
        },
        {
          node: "v8l04w11l",
          element: COL,
          data: {},
          elements: [
            {
              node: "input19_el203957382700",
              element: INPUT,
              data: { disabled: 1, animation_duration: 1000, label: "Not helpful", name: "not_helpful", format: "int" },
            },
            {
              node: "date_time2_el615062167728",
              element: DATE_TIME,
              data: { label: "Creation", name: "creation", disabled: 1, animation_duration: 1000 },
            },
          ],
        },
      ],
    },
    {
      node: "switch11_el1176252430954",
      element: SWITCH,
      data: { animation_duration: 1000, label: "Approved", name: "approved", in_list_view: 1, searchable: 1 },
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
