// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type GitAccount from "./git-account.ts";

declare global { interface LooparDocuments { "Git Account": GitAccount } }

export default defineEntity({
  name: "Git Account",
  module: "developer",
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
      node: "row_git_account",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_git_account_auth",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_git_name",
              element: INPUT,
              data: {
                label: "Name",
                name: "name",
                hidden: 1,
                unique: 1,
                in_list_view: 1,
                searchable: 1,
                required: 1,
                type: "VARCHAR",
                write_policy: "create_only",
              },
            },
            {
              node: "select_git_provider",
              element: SELECT,
              data: {
                animation_duration: 1000,
                label: "Provider",
                name: "provider",
                required: 1,
                in_list_view: 1,
                options: `github
gitlab`,
                default_value: "github",
              },
            },
            {
              node: "password_git_token",
              element: PASSWORD,
              data: {
                label: "Access Token",
                name: "token",
                required: 1,
                secret: "encrypt",
                description: "GitHub Personal Access Token: classic with the 'repo' scope, or fine-grained with Contents read/write (and Administration to let Loopar create repositories).",
              },
            },
            {
              node: "switch_git_default",
              element: SWITCH,
              data: {
                label: "Default account",
                name: "is_default",
                in_list_view: 1,
                description: "Used when no account matches the repository owner.",
              },
            },
          ],
        },
        {
          node: "col_git_account_identity",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_git_username",
              element: INPUT,
              data: {
                label: "Username",
                name: "username",
                disabled: 1,
                in_list_view: 1,
                searchable: 1,
                description: "Filled from the token when saving.",
              },
            },
            {
              node: "input_git_author_name",
              element: INPUT,
              data: { label: "Commit author name", name: "author_name" },
            },
            {
              node: "input_git_author_email",
              element: INPUT,
              data: { label: "Commit author email", name: "author_email" },
            },
            {
              node: "textarea_git_owners",
              element: TEXTAREA,
              data: {
                label: "Owners",
                name: "owners",
                disabled: 1,
                description: "Your user and the organizations this token can reach (one per line).",
              },
            },
            {
              node: "input_git_expires",
              element: INPUT,
              data: { label: "Token expires", name: "token_expires_at", disabled: 1 },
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
