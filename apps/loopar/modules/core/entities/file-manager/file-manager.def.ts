// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type FileManager from "./file-manager.ts";

declare global { interface LooparDocuments { "File Manager": FileManager } }

export default defineEntity({
  name: "File Manager",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 1,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 0,
  enable_comments: 0,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "kpx1o62o4v",
      element: ROW,
      data: { name: "row2_el1206162377947", id: "row2_el1206162377947", layout: "[50,50]" },
      elements: [
        {
          node: "ktdytzjgvu",
          element: COL,
          data: { name: "col1_el812675889216", id: "col1_el812675889216" },
          elements: [
            {
              node: "k5ub9vdqdg",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                id: "input557_el745916358795",
                required: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                type: "VARCHAR",
                write_policy: "create_only",
              },
            },
          ],
        },
        {
          node: "klcgydrj3a",
          element: COL,
          data: { name: "col2_el249959588423", id: "col2_el249959588423" },
          elements: [
            {
              node: "kmlkwuwmd2",
              element: INPUT,
              data: { label: "Ext", name: "extention", in_list_view: 1, searchable: 1, disabled: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "kbmx0mevbp",
      element: ROW,
      data: { name: "row1_el21074564110", id: "row1_el21074564110", layout: "[50,50]" },
      elements: [
        {
          node: "kp5je3ohb1",
          element: COL,
          data: { name: "col3_el378315779568", id: "col3_el378315779568" },
          elements: [
            {
              node: "kgkn1fxmam",
              element: INPUT,
              data: {
                label: "SIze",
                name: "size",
                id: "input627_el99934114983",
                in_list_view: 1,
                format: "Decimal",
                disabled: 1,
              },
            },
          ],
        },
        {
          node: "k6omzxho0x",
          element: COL,
          data: { name: "col4_el19504853093", id: "col4_el19504853093" },
          elements: [
            {
              node: "kftfll8dp9",
              element: INPUT,
              data: { label: "Type", name: "type", id: "input5_el639114963101", in_list_view: 1, disabled: 1 },
            },
            {
              node: "select4_el162269148793",
              element: SELECT,
              data: {
                label: "Visible",
                name: "visible",
                id: "select5_el46636053461",
                searchable: 1,
                options: `public
private`,
                disabled: 1,
              },
            },
          ],
        },
      ],
    },
    {
      node: "kk8caee8vm",
      element: ROW,
      data: { name: "row3_el615737832855", id: "row3_el615737832855", layout: "[50,50]" },
      elements: [
        {
          node: "kjnb5br8o7",
          element: COL,
          data: { name: "col5_el123960300513", id: "col5_el123960300513" },
          elements: [
            {
              node: "fm_uploaded_by",
              element: CONNECTION,
              data: {
                label: "Uploaded by",
                name: "uploaded_by",
                options: "User",
                in_list_view: 1,
                read_only: 1,
                description: "Who uploaded the file. Users whose file grants are scoped 'own' see only theirs.",
              },
            },
          ],
        },
        {
          node: "kznsftm5oi",
          element: COL,
          data: { name: "col1_el299189221798", id: "col1_el299189221798" },
          elements: [
            {
              node: "kcvdug7p38",
              element: CONNECTION,
              data: { label: "App", name: "app", in_list_view: 1, searchable: 1, options: "App", disabled: 1 },
            },
          ],
        },
      ],
    },
    { node: "krdlxkkvo5", element: FILE_INPUT, data: { label: "File", name: "file_ref" } },
    {
      node: "kstoragerow001",
      element: ROW,
      data: { name: "storage_meta_row", layout: "[100]", hidden: 1 },
      elements: [
        {
          node: "kstoragecol01",
          element: COL,
          data: { name: "storage_col_main" },
          elements: [
            {
              node: "kstoragedrv",
              element: INPUT,
              data: { label: "Storage Driver", name: "storage_driver", default_value: "local", hidden: 1, disabled: 1 },
            },
            {
              node: "kstorageextid",
              element: INPUT,
              data: { label: "External ID", name: "external_id", hidden: 1, disabled: 1 },
            },
            {
              node: "kstorageexturl",
              element: INPUT,
              data: { label: "External URL", name: "external_url", hidden: 1, disabled: 1 },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "",
  title_fields: "",
  resources: [],
  __ENTITY__: "Entity",
});
