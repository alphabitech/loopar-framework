// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Turnstile from "./turnstile.ts";

declare global { interface LooparDocuments { "Turnstile": Turnstile } }

export default defineEntity({
  name: "Turnstile",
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
      node: "ts_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
    },
    {
      node: "ts_name",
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
      node: "ts_row_creds",
      element: ROW,
      data: { name: "row_creds", layout: "[50,50]" },
      elements: [
        {
          node: "ts_col_a",
          element: COL,
          data: { name: "col_creds_a" },
          elements: [
            {
              node: "ts_enabled",
              element: SWITCH,
              data: {
                label: "Enabled",
                name: "enabled",
                default: 1,
                description: "Turn the Turnstile check on/off for public forms without deleting the keys.",
              },
            },
            {
              node: "ts_site_key",
              element: INPUT,
              data: {
                label: "Site Key",
                name: "site_key",
                type: "text",
                description: "Cloudflare Turnstile site key (public, rendered in the browser widget). Dashboard → Turnstile → your site. Env var TURNSTILE_SITE_KEY overrides this.",
              },
            },
          ],
        },
        {
          node: "ts_col_b",
          element: COL,
          data: { name: "col_creds_b" },
          elements: [
            {
              node: "ts_secret_key",
              element: PASSWORD,
              data: {
                label: "Secret Key",
                name: "secret_key",
                description: "Cloudflare Turnstile secret key, used server-side to verify tokens. Never sent to the browser. Env var TURNSTILE_SECRET_KEY overrides this.",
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
