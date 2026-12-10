// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type MenuItem from "./menu-item.ts";

declare global { interface LooparDocuments { "Menu Item": MenuItem } }

export default defineEntity({
  name: "Menu Item",
  module: "developer",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 1,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "7cktr6vd2",
      element: INPUT,
      data: { name: "parent_id", label: "Parent ID", type: "INTEGER", hidden: 1 },
    },
    {
      node: "cv01nds1p",
      element: INPUT,
      data: { name: "parent_document", label: "Parent Entity", type: "VARCHAR", hidden: 1 },
    },
    {
      node: "xcq0etwee",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        in_list_view: 1,
        unique: 1,
        id: "input339_el5561128133",
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "wr32upkv9",
      element: ROW,
      data: { name: "row1_el68059727519", id: "row20_el74198279416", layout: "[25,25,25,25]" },
      elements: [
        {
          node: "w8gmgh896",
          element: COL,
          data: { name: "col1_el109499672148", id: "col41_el728905163266" },
          elements: [
            {
              node: "zf0m63d4b",
              element: CONNECTION,
              data: {
                label: "Page",
                name: "page",
                required: 1,
                in_list_view: 1,
                options: "Page Builder",
                id: "select146_el292406485166",
              },
            },
          ],
        },
        {
          node: "isow3muwk",
          element: COL,
          data: { name: "col651_el50020111152", id: "col42_el728335875431" },
          elements: [
            {
              node: "mz0qvr80y",
              element: INPUT,
              data: { label: "Label", name: "link", required: 1, in_list_view: 1, id: "input334_el1621604437" },
            },
          ],
        },
        {
          node: "kfu491tkp",
          element: COL,
          data: {},
          elements: [
            {
              node: "input10_el787303579960",
              element: INPUT,
              data: { label: "Parent", name: "parent_menu", in_list_view: 1, searchable: 1 },
            },
          ],
        },
        {
          node: "blsm6reo0",
          element: COL,
          data: {},
          elements: [
            {
              node: "switch7_el334762423538",
              element: SWITCH,
              data: { animation_duration: 1000, label: "Router Only", name: "router_only", in_list_view: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "3e2x3828r",
      element: ROW,
      data: { name: "row33_el687443337500", id: "row21_el146992447937", layout: "[50,50]" },
      elements: [
        {
          node: "29936mpq1",
          element: COL,
          data: { name: "col131_el7446029241", id: "col44_el217375041008" },
          elements: [
            {
              node: "4uubzj2fy",
              element: INPUT,
              data: {
                name: "document_parent_name",
                id: "input338_el71356327106",
                label: "Dcoument Parent Name",
                hidden: 1,
              },
            },
          ],
        },
        { node: "z6l0eswbb", element: COL, data: {} },
      ],
    },
  ],
  search_fields: "name",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
