// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Cloudinary from "./cloudinary.ts";

declare global { interface LooparDocuments { "Cloudinary": Cloudinary } }

export default defineEntity({
  name: "Cloudinary",
  module: "Integrations",
  default_list_view: "List",
  is_single: 1,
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
      node: "k_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
    },
    {
      node: "k_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "text",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "k_row_creds",
      element: ROW,
      data: { name: "row_creds", layout: "[50,50]" },
      elements: [
        {
          node: "k_col_a",
          element: COL,
          data: { name: "col_creds_a" },
          elements: [
            {
              node: "k_cloud_name",
              element: INPUT,
              data: {
                label: "Cloud Name",
                name: "cloud_name",
                required: 1,
                type: "text",
                description: "Your Cloudinary cloud name (dashboard → Product Environment, e.g. dxwex1ys6).",
              },
            },
            {
              node: "k_api_key",
              element: INPUT,
              data: { label: "API Key", name: "api_key", required: 1, type: "text", description: "Cloudinary API key." },
            },
          ],
        },
        {
          node: "k_col_b",
          element: COL,
          data: { name: "col_creds_b" },
          elements: [
            {
              node: "k_api_secret",
              element: PASSWORD,
              data: {
                label: "API Secret",
                name: "api_secret",
                required: 1,
                description: "Cloudinary API secret. Stored masked, used to sign requests.",
              },
            },
            {
              node: "k_folder_root",
              element: INPUT,
              data: {
                label: "Folder Root",
                name: "folder_root",
                type: "text",
                default_value: "loopar",
                description: "Top-level folder under which per-tenant/app subfolders are created.",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
