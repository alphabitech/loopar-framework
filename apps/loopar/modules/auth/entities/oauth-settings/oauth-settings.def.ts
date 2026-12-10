// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type OauthSettings from "./oauth-settings.ts";

declare global { interface LooparDocuments { "Oauth Settings": OauthSettings } }

export default defineEntity({
  name: "Oauth Settings",
  module: "auth",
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
      node: "oa_name",
      element: INPUT,
      data: {
        label: "Name",
        name: "name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "oa_provider",
      element: SELECT,
      data: {
        label: "Provider",
        name: "provider",
        options: `google
github`,
        required: 1,
        unique: 1,
        in_list_view: 1,
      },
    },
    {
      node: "k2akdz1t9k",
      element: ROW,
      data: { name: "oa_row_creds", id: "oa_row_creds", layout: "[50,50]" },
      elements: [
        {
          node: "k7w9iw2hl9",
          element: COL,
          data: { name: "oa_col_cid", id: "oa_col_cid" },
          elements: [
            { node: "oa_cid", element: INPUT, data: { label: "Client ID", name: "client_id", type: "text" } },
          ],
        },
        {
          node: "k0pt7d4f16",
          element: COL,
          data: { name: "oa_col_csec", id: "oa_col_csec" },
          elements: [
            {
              node: "oa_csec",
              element: INPUT,
              data: { label: "Client Secret", name: "client_secret", type: "text" },
            },
          ],
        },
      ],
    },
    {
      node: "oa_scopes",
      element: INPUT,
      data: { label: "Scopes (optional, space or comma separated)", name: "scopes", type: "text" },
    },
    {
      node: "k4926yl9vq",
      element: ROW,
      data: { name: "oa_row_flags", id: "oa_row_flags", layout: "[50,50]" },
      elements: [
        {
          node: "k043ltcfjj",
          element: COL,
          data: { name: "oa_col_en", id: "oa_col_en" },
          elements: [
            {
              node: "oa_enabled",
              element: SWITCH,
              data: { label: "Enabled", name: "enabled", in_list_view: 1 },
            },
          ],
        },
        {
          node: "kspn52ieni",
          element: COL,
          data: { name: "oa_col_su", id: "oa_col_su" },
          elements: [
            {
              node: "oa_signup",
              element: SWITCH,
              data: { label: "Allow signup (create user on first verified login)", name: "allow_signup" },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "name,provider",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
