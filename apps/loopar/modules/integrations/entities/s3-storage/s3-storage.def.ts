// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "S3 Storage",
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
      node: "s3_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
    },
    {
      node: "s3_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        hidden: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "s3_row_bucket",
      element: ROW,
      data: { name: "row_bucket", layout: "[50,50]" },
      elements: [
        {
          node: "s3_col_a",
          element: COL,
          data: { name: "col_bucket_a" },
          elements: [
            {
              node: "s3_endpoint",
              element: INPUT,
              data: {
                label: "Endpoint",
                name: "endpoint",
                description: "S3 API endpoint. Cloudflare R2: https://<account_id>.r2.cloudflarestorage.com. Leave empty for AWS S3.",
              },
            },
            {
              node: "s3_region",
              element: INPUT,
              data: {
                label: "Region",
                name: "region",
                default_value: "auto",
                description: "Bucket region (e.g. us-east-1). Cloudflare R2 uses \"auto\".",
              },
            },
            {
              node: "s3_bucket",
              element: INPUT,
              data: { label: "Bucket", name: "bucket", required: 1, description: "Bucket where assets are stored." },
            },
          ],
        },
        {
          node: "s3_col_b",
          element: COL,
          data: { name: "col_bucket_b" },
          elements: [
            {
              node: "s3_access_key",
              element: INPUT,
              data: { label: "Access Key ID", name: "access_key", required: 1, description: "Key with read/write access to the bucket." },
            },
            {
              node: "s3_secret_key",
              element: PASSWORD,
              data: { label: "Secret Access Key", name: "secret_key", required: 1, description: "Stored masked, used to sign requests." },
            },
            {
              node: "s3_public_url",
              element: INPUT,
              data: {
                label: "Public URL",
                name: "public_url",
                description: "Public base URL of the bucket (R2 custom domain or r2.dev URL, CDN…). Empty = private bucket: files are delivered with signed links.",
              },
            },
            {
              node: "s3_folder_root",
              element: INPUT,
              data: {
                label: "Folder Root",
                name: "folder_root",
                default_value: "loopar",
                description: "Top-level prefix under which per-tenant/app folders are created.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "s3_test_connection",
      element: BUTTON,
      data: {
        label: "Test Connection",
        action: "testConnection",
        variant: "secondary",
        description: "Checks the saved settings: the storage answers and accepts writes.",
      },
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
