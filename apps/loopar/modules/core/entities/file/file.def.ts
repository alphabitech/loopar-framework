// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type File from "./file.ts";

declare global { interface LooparDocuments { "File": File } }

export default defineEntity({
  name: "File",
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
      node: "k1m7ahscid",
      element: ROW,
      data: { name: "row2_el1206162377947", id: "row2_el1206162377947" },
      elements: [
        {
          node: "kdbakudh97",
          element: COL,
          data: { name: "col1_el812675889216", id: "col1_el812675889216" },
          elements: [
            {
              node: "kz654ak679",
              element: INPUT,
              data: {
                name: "name",
                id: "input557_el745916358795",
                label: "Name",
                type: "VARCHAR",
                required: 1,
                in_list_view: 1,
                unique: 1,
                searchable: 1,
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "kxd9ld20h2",
          element: COL,
          data: { name: "col2_el249959588423", id: "col2_el249959588423" },
          elements: [
            {
              node: "klfmytol4d",
              element: INPUT,
              data: { label: "Ext", name: "extention", in_list_view: 1, searchable: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "ksmguevgeh",
      element: ROW,
      data: { name: "row1_el21074564110", id: "row1_el21074564110" },
      elements: [
        {
          node: "kcbg4lqt8n",
          element: COL,
          data: { name: "col3_el378315779568", id: "col3_el378315779568" },
          elements: [
            {
              node: "k8vbd2vtzj",
              element: INPUT,
              data: { name: "size", id: "input627_el99934114983", label: "SIze", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "kq6ar5dlmk",
          element: COL,
          data: { name: "col4_el19504853093", id: "col4_el19504853093" },
          elements: [
            {
              node: "kd4lyzw5cj",
              element: INPUT,
              data: { label: "Type", name: "type", required: 1, in_list_view: 1, id: "input7_el94978078607" },
            },
            {
              node: "select5_el573459356491",
              element: SELECT,
              data: {
                label: "Visible",
                name: "visible",
                id: "select6_el48808467886",
                options: `public
private`,
              },
            },
          ],
        },
      ],
    },
    {
      node: "ktshhiv2zo",
      element: ROW,
      data: { name: "row3_el615737832855", id: "row3_el615737832855", layout: "[50,50]" },
      elements: [
        {
          node: "kydqvqub5b",
          element: COL,
          data: { name: "col5_el123960300513", id: "col5_el123960300513" },
        },
        {
          node: "kbo0i34yx9",
          element: COL,
          data: { name: "col1_el299189221798", id: "col1_el299189221798" },
          elements: [
            {
              node: "krlubtx885",
              element: CONNECTION,
              data: { label: "App", name: "app", options: "App", in_list_view: 1, searchable: 1 },
            },
          ],
        },
      ],
    },
    { node: "kebnnjgum1", element: FILE_INPUT, data: { label: "File", name: "file_ref" } },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
