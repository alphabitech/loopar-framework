// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type User from "./user.ts";

declare global { interface LooparDocuments { "User": User } }

export default defineEntity({
  name: "User",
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
      node: "tabs1_el792545539111",
      element: TABS,
      data: { animation_duration: 1000 },
      elements: [
        {
          node: "tab_el368636547181",
          element: TAB,
          data: { label: "User Details", animation_duration: 1000 },
          elements: [
            {
              node: "ooex7zj89",
              element: ROW,
              data: { name: "row11_el498777574602", id: "row41_el195697820253", layout: "[50,50]" },
              elements: [
                {
                  node: "95w4rqksr",
                  element: COL,
                  data: { name: "col24_el534534284690", id: "col81_el656977915276" },
                  elements: [
                    {
                      node: "m03khmh87",
                      element: INPUT,
                      data: {
                        name: "name",
                        id: "input248_el98044119546",
                        label: "Name",
                        type: "VARCHAR",
                        required: 1,
                        unique: 1,
                        in_list_view: 1,
                        searchable: 1,
                        write_policy: "create_only",
                      },
                    },
                  ],
                },
                {
                  node: "2iuuvybea",
                  element: COL,
                  data: { name: "col25_el283285779786", id: "col82_el878655787940" },
                  elements: [
                    {
                      node: "mns53ov13",
                      element: INPUT,
                      data: {
                        name: "email",
                        id: "input250_el558325570878",
                        label: "Email",
                        format: "email",
                        required: 1,
                        unique: 1,
                        in_list_view: 1,
                        searchable: 1,
                        write_policy: "protected",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "fw66ilq2w",
              element: ROW,
              data: { name: "row10_el1303535570369", id: "row42_el623912489967", layout: "[50,50]" },
              elements: [
                {
                  node: "tmsnicmzo",
                  element: COL,
                  data: { name: "col22_el16942330885", id: "col83_el1040805005002" },
                  elements: [
                    {
                      node: "pohqrcgxv",
                      element: PASSWORD,
                      data: {
                        label: "Password",
                        name: "password",
                        secret: "hash",
                        id: "password135_el457119361402",
                        write_policy: "protected",
                        description: "Leave both empty to email the user an invitation: they choose their own password.",
                      },
                    },
                  ],
                },
                {
                  node: "ed5d2izjw",
                  element: COL,
                  data: { name: "col23_el365962611058", id: "col84_el238940191128" },
                  elements: [
                    {
                      node: "ccr0npjry",
                      element: PASSWORD,
                      data: {
                        label: "Confirm Password",
                        name: "confirm_password",
                        secret: "hash",
                        id: "password116_el735582044555",
                        write_policy: "protected",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "pu7o9hjxt",
              element: ROW,
              data: { name: "row9_el5067154423", id: "row43_el629160626440", layout: "[50,50]" },
              elements: [
                {
                  node: "frag92q7u",
                  element: COL,
                  data: { name: "col1_el697593364850", id: "col1_el697593364850" },
                  elements: [
                    {
                      node: "u5r85oaen",
                      element: SWITCH,
                      data: { name: "disabled", id: "switch12_el396834264758", label: "Disabled", searchable: 1 },
                    },
                    {
                      node: "select7_el194816916332",
                      element: SELECT,
                      data: {
                        animation_duration: 1000,
                        label: "User Type",
                        name: "user_type",
                        options: `System
Web`,
                      },
                    },
                    {
                      node: "usr_account_status",
                      element: SELECT,
                      data: {
                        label: "Account Status",
                        name: "account_status",
                        options: `Active
Invited`,
                        read_only: 1,
                        in_list_view: 1,
                        write_policy: "system",
                        description: "Invited: the user hasn't chosen a password yet (the invitation link sets it).",
                      },
                    },
                  ],
                },
                {
                  node: "spnpshlue",
                  element: COL,
                  data: { name: "col2_el123677008227", id: "col2_el123677008227" },
                  elements: [
                    {
                      node: "t0hxlj5ro",
                      element: IMAGE_INPUT,
                      data: {
                        label: "Profile Picture",
                        name: "profile_picture",
                        accept: "image/*",
                        multiple: 1,
                        id: "image_input1_el431692755002",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "tab_el41500227635",
          element: TAB,
          data: { label: "Personal Info", animation_duration: 1000 },
          elements: [
            {
              node: "row1_el264375864785",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "d3tp7k9qv",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input7_el506731896601",
                      element: INPUT,
                      data: { animation_duration: 1000, label: "First Name", name: "first_name" },
                    },
                  ],
                },
                {
                  node: "8hxhsrdjt",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input9_el1105990379229",
                      element: INPUT,
                      data: { animation_duration: 1000, label: "Last name", name: "last_name" },
                    },
                  ],
                },
              ],
            },
            {
              node: "row2_el636102189774",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "rzlxt32mj",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "input20_el699389049553",
                      element: INPUT,
                      data: { animation_duration: 1000, label: "Phone", name: "phone" },
                    },
                    {
                      node: "usr_lang_01",
                      element: SELECT,
                      data: {
                        label: "Language",
                        name: "language",
                        id: "select_usr_lang_01",
                        options: `:Browser language
en:English
es:Español
pt:Português
fr:Français
de:Deutsch
it:Italiano`,
                        description: "Interface language of the desk. Empty: the browser's language, when there is a translation for it.",
                      },
                    },
                  ],
                },
                { node: "xteczpml9", element: COL, data: {} },
              ],
            },
          ],
        },
        {
          node: "tab_el99393081852",
          element: TAB,
          data: { label: "Permissions", animation_duration: 1000 },
          elements: [
            {
              node: "slot1_el415639725950",
              element: SLOT,
              data: { label: "Slot1", name: "user_roles", animation_duration: 1000, id: "slot2_el191547087015" },
            },
          ],
        },
      ],
    },
    {
      node: "row1_el548243174200",
      element: ROW,
      data: {
        animation_duration: 1000,
        layout: "[25,25,25,25]",
        spacing: 1,
        col_padding: "p-0",
        horizontal_alignment: "left",
        vertical_alignment: "top",
        row_height: "auto",
      },
      elements: [
        {
          node: "tictuqm3b",
          element: COL,
          data: {},
          elements: [
            {
              node: "password9_el368585227835",
              element: PASSWORD,
              data: {
                hidden: 1,
                disabled: 1,
                animation_duration: 1000,
                label: "Reset Password Token",
                name: "reset_password_token",
                secret: "hash",
                write_policy: "system",
              },
            },
          ],
        },
        {
          node: "pptbv42r2",
          element: COL,
          data: {},
          elements: [
            {
              node: "date_time2_el253416865930",
              element: DATE_TIME,
              data: {
                hidden: 1,
                disabled: 1,
                animation_duration: 1000,
                label: "Reset Password Expires",
                name: "reset_password_expires",
                write_policy: "system",
              },
            },
          ],
        },
        {
          node: "9zewzqlc6",
          element: COL,
          data: {},
          elements: [
            {
              node: "switch13_el1538099661509",
              element: SWITCH,
              data: {
                hidden: 1,
                disabled: 1,
                animation_duration: 1000,
                label: "Recover Username Sent",
                name: "recover_username_sent",
                write_policy: "system",
              },
            },
          ],
        },
        {
          node: "col_must_change_password",
          element: COL,
          data: {},
          elements: [
            {
              node: "switch_must_change_password",
              element: SWITCH,
              data: {
                hidden: 1,
                disabled: 1,
                animation_duration: 1000,
                label: "Must Change Password",
                name: "must_change_password",
                write_policy: "system",
              },
            },
          ],
        },
      ],
    },
    {
      node: "oauth_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "oauth_col1",
          element: COL,
          data: {},
          elements: [
            {
              node: "oauth_provider_el",
              element: INPUT,
              data: {
                hidden: 1,
                disabled: 1,
                label: "OAuth Provider",
                name: "oauth_provider",
                type: "text",
                write_policy: "system",
              },
            },
          ],
        },
        {
          node: "oauth_col2",
          element: COL,
          data: {},
          elements: [
            {
              node: "oauth_sub_el",
              element: INPUT,
              data: {
                hidden: 1,
                disabled: 1,
                label: "OAuth Subject",
                name: "oauth_sub",
                type: "text",
                write_policy: "system",
              },
            },
          ],
        },
      ],
    },
    {
      node: "mfa_row",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "mfa_col1",
          element: COL,
          data: {},
          elements: [
            {
              node: "mfa_enabled_el",
              element: SWITCH,
              data: { hidden: 1, disabled: 1, label: "2FA Enabled", name: "mfa_enabled", write_policy: "system" },
            },
            {
              node: "mfa_last_step_el",
              element: INPUT,
              data: {
                hidden: 1,
                disabled: 1,
                label: "2FA Last Step",
                name: "mfa_last_step",
                type: "text",
                write_policy: "system",
              },
            },
            {
              node: "mfa_challenge_el",
              element: TEXTAREA,
              data: { hidden: 1, disabled: 1, label: "2FA Challenge", name: "mfa_challenge", write_policy: "system" },
            },
          ],
        },
        {
          node: "mfa_col2",
          element: COL,
          data: {},
          elements: [
            {
              node: "mfa_secret_el",
              element: PASSWORD,
              data: { hidden: 1, disabled: 1, label: "2FA Secret", name: "mfa_secret", write_policy: "system" },
            },
            {
              node: "mfa_pending_secret_el",
              element: PASSWORD,
              data: {
                hidden: 1,
                disabled: 1,
                label: "2FA Pending Secret",
                name: "mfa_pending_secret",
                write_policy: "system",
              },
            },
            {
              node: "mfa_recovery_codes_el",
              element: TEXTAREA,
              data: {
                hidden: 1,
                disabled: 1,
                label: "2FA Recovery Codes",
                name: "mfa_recovery_codes",
                write_policy: "system",
              },
            },
          ],
        },
      ],
    },
  ],
  search_fields: "name,email",
  title_fields: "email",
  resources: [],
  __ENTITY__: "Entity",
});
