// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type BackupSettings from "./backup-settings.ts";

declare global { interface LooparDocuments { "Backup Settings": BackupSettings } }

export default defineEntity({
  name: "Backup Settings",
  module: "backup",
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
  search_fields: "",
  title_fields: "",
  resources: [],
  doc_structure: [
    {
      node: "bk_name_0",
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
      node: "bk_tabs_68",
      element: TABS,
      data: { label: "Backup Settings" },
      elements: [
        {
          node: "bk_tab_12",
          element: TAB,
          data: { label: "Schedule" },
          elements: [
            {
              node: "bk_row_9",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "bk_col_10",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_enabled_1",
                      element: SWITCH,
                      data: {
                        label: "Back up automatically",
                        name: "enabled",
                        description: "Runs in the core; the site must be On.",
                      },
                    },
                    {
                      node: "bk_frequency_2",
                      element: SELECT,
                      data: {
                        label: "Frequency",
                        name: "frequency",
                        options: `daily:Every day
weekly:Every week`,
                        default_value: "daily",
                      },
                    },
                    {
                      node: "bk_at_3",
                      element: INPUT,
                      data: {
                        label: "At (server time, HH:MM)",
                        name: "at",
                        type: "VARCHAR",
                        default_value: "02:30",
                        placeholder: "02:30",
                      },
                    },
                    {
                      node: "bk_weekday_4",
                      element: SELECT,
                      data: {
                        label: "On",
                        name: "weekday",
                        options: `mon:Monday
tue:Tuesday
wed:Wednesday
thu:Thursday
fri:Friday
sat:Saturday
sun:Sunday`,
                        default_value: "sun",
                        display_on: "frequency == 'weekly'",
                      },
                    },
                  ],
                },
                {
                  node: "bk_col_11",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_keep_daily_5",
                      element: INPUT,
                      data: {
                        label: "Keep daily backups",
                        name: "keep_daily",
                        format: "int",
                        default_value: "7",
                        description: "The newest backup of each of the last N days.",
                      },
                    },
                    {
                      node: "bk_keep_weekly_6",
                      element: INPUT,
                      data: { label: "Keep weekly backups", name: "keep_weekly", format: "int", default_value: "4" },
                    },
                    {
                      node: "bk_keep_monthly_7",
                      element: INPUT,
                      data: { label: "Keep monthly backups", name: "keep_monthly", format: "int", default_value: "3" },
                    },
                    {
                      node: "bk_include_files_8",
                      element: SWITCH,
                      data: {
                        label: "Include files",
                        name: "include_files",
                        default_value: "1",
                        description: "Uploads, themes and the rest of the site folder. Off: database and config only.",
                      },
                    },
                    {
                      node: "bk_db_format_9",
                      element: SELECT,
                      data: {
                        label: "Database format",
                        name: "db_format",
                        options: `auto:Automatic (native when possible)
native:Native (the engine's own dump)
loopar:Loopar (restores into any engine)`,
                        default_value: "auto",
                        description: "Native: the engine's dump (pg_dump for PostgreSQL), restores into the same engine. Loopar: Loopar's own format, needs nothing installed and restores into any engine. Automatic uses native when this server has the engine's tools.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "bk_tab_18",
          element: TAB,
          data: { label: "Encryption" },
          elements: [
            {
              node: "bk_row_15",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "bk_col_16",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_encrypt_13",
                      element: SWITCH,
                      data: {
                        label: "Encrypt backups",
                        name: "encrypt",
                        default_value: "1",
                        description: "AES-256-GCM with the passphrase below. Required for remote destinations unless you turn it off.",
                      },
                    },
                    {
                      node: "bk_passphrase_14",
                      element: PASSWORD,
                      data: {
                        label: "Passphrase",
                        name: "passphrase",
                        secret: "encrypt",
                        display_on: "encrypt",
                        description: "Keep it somewhere safe: without it an encrypted backup can't be restored (for example on a new server).",
                      },
                    },
                  ],
                },
                { node: "bk_col_17", element: COL, data: {}, elements: [] },
              ],
            },
          ],
        },
        {
          node: "bk_tab_59",
          element: TAB,
          data: { label: "Destination" },
          elements: [
            {
              node: "bk_row_20",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "bk_col_21",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_destination_19",
                      element: SELECT,
                      data: {
                        label: "Copy backups to",
                        name: "destination",
                        options: `local:This server only
s3:S3-compatible (AWS, R2, B2, Spaces, MinIO, GCS)
sftp:SFTP
webdav:WebDAV (Nextcloud, ownCloud, NAS)
gdrive:Google Drive`,
                        default_value: "local",
                        description: "Backups are always kept on this server too (backups/<site>/).",
                      },
                    },
                  ],
                },
                { node: "bk_col_22", element: COL, data: {}, elements: [] },
              ],
            },
            {
              node: "bk_card_32",
              element: PANEL,
              data: {
                label: "S3-compatible storage",
                display_on: "destination == 's3'",
                title: "S3-compatible storage",
                variant: "solid",
                rounded: "lg",
                padding: "lg",
                bg_color: "card",
                bg_opacity: "100",
                border_color: "border",
                border_opacity: "100",
                border_width: "1",
                glow_color: "none",
                backdrop_blur: false,
                hoverable: false,
                focusable: false,
              },
              elements: [
                {
                  node: "bk_row_29",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "bk_col_30",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_s3_endpoint_23",
                          element: INPUT,
                          data: {
                            label: "Endpoint",
                            name: "s3_endpoint",
                            type: "VARCHAR",
                            description: "Empty for AWS. R2: <account>.r2.cloudflarestorage.com · B2: s3.<region>.backblazeb2.com · GCS: storage.googleapis.com",
                          },
                        },
                        {
                          node: "bk_s3_region_24",
                          element: INPUT,
                          data: {
                            label: "Region",
                            name: "s3_region",
                            type: "VARCHAR",
                            default_value: "us-east-1",
                            description: "\"auto\" for R2 and GCS.",
                          },
                        },
                        {
                          node: "bk_s3_bucket_25",
                          element: INPUT,
                          data: { label: "Bucket", name: "s3_bucket", type: "VARCHAR" },
                        },
                      ],
                    },
                    {
                      node: "bk_col_31",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_s3_access_key_26",
                          element: INPUT,
                          data: { label: "Access key", name: "s3_access_key", type: "VARCHAR" },
                        },
                        {
                          node: "bk_s3_secret_key_27",
                          element: PASSWORD,
                          data: { label: "Secret key", name: "s3_secret_key", secret: "encrypt" },
                        },
                        {
                          node: "bk_s3_prefix_28",
                          element: INPUT,
                          data: { label: "Folder (prefix)", name: "s3_prefix", type: "VARCHAR", default_value: "loopar-backups" },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "bk_card_42",
              element: PANEL,
              data: {
                label: "SFTP",
                display_on: "destination == 'sftp'",
                title: "SFTP",
                variant: "solid",
                rounded: "lg",
                padding: "lg",
                bg_color: "card",
                bg_opacity: "100",
                border_color: "border",
                border_opacity: "100",
                border_width: "1",
                glow_color: "none",
                backdrop_blur: false,
                hoverable: false,
                focusable: false,
              },
              elements: [
                {
                  node: "bk_row_39",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "bk_col_40",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_sftp_host_33",
                          element: INPUT,
                          data: { label: "Host", name: "sftp_host", type: "VARCHAR" },
                        },
                        {
                          node: "bk_sftp_port_34",
                          element: INPUT,
                          data: { label: "Port", name: "sftp_port", format: "int", default_value: "22" },
                        },
                        {
                          node: "bk_sftp_username_35",
                          element: INPUT,
                          data: { label: "Username", name: "sftp_username", type: "VARCHAR" },
                        },
                      ],
                    },
                    {
                      node: "bk_col_41",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_sftp_password_36",
                          element: PASSWORD,
                          data: {
                            label: "Password",
                            name: "sftp_password",
                            secret: "encrypt",
                            description: "Or the passphrase of the private key below.",
                          },
                        },
                        {
                          node: "bk_sftp_key_path_37",
                          element: INPUT,
                          data: {
                            label: "Private key file",
                            name: "sftp_key_path",
                            type: "VARCHAR",
                            description: "File name in config/backup-keys/ on the server (placed there by its operator), e.g. backup_ed25519. Optional.",
                          },
                        },
                        {
                          node: "bk_sftp_path_38",
                          element: INPUT,
                          data: { label: "Remote folder", name: "sftp_path", type: "VARCHAR", default_value: "loopar-backups" },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "bk_card_49",
              element: PANEL,
              data: {
                label: "WebDAV",
                display_on: "destination == 'webdav'",
                title: "WebDAV",
                variant: "solid",
                rounded: "lg",
                padding: "lg",
                bg_color: "card",
                bg_opacity: "100",
                border_color: "border",
                border_opacity: "100",
                border_width: "1",
                glow_color: "none",
                backdrop_blur: false,
                hoverable: false,
                focusable: false,
              },
              elements: [
                {
                  node: "bk_row_46",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "bk_col_47",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_webdav_url_43",
                          element: INPUT,
                          data: {
                            label: "Folder URL",
                            name: "webdav_url",
                            type: "VARCHAR",
                            description: "e.g. https://cloud.example.com/remote.php/dav/files/<user>/loopar-backups",
                          },
                        },
                      ],
                    },
                    {
                      node: "bk_col_48",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_webdav_username_44",
                          element: INPUT,
                          data: { label: "Username", name: "webdav_username", type: "VARCHAR" },
                        },
                        {
                          node: "bk_webdav_password_45",
                          element: PASSWORD,
                          data: {
                            label: "Password",
                            name: "webdav_password",
                            secret: "encrypt",
                            description: "Nextcloud: use an app password.",
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "bk_card_58",
              element: PANEL,
              data: {
                label: "Google Drive",
                display_on: "destination == 'gdrive'",
                title: "Google Drive",
                variant: "solid",
                rounded: "lg",
                padding: "lg",
                bg_color: "card",
                bg_opacity: "100",
                border_color: "border",
                border_opacity: "100",
                border_width: "1",
                glow_color: "none",
                backdrop_blur: false,
                hoverable: false,
                focusable: false,
              },
              elements: [
                {
                  node: "bk_row_55",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "bk_col_56",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_gdrive_client_id_50",
                          element: INPUT,
                          data: {
                            label: "OAuth client ID",
                            name: "gdrive_client_id",
                            type: "VARCHAR",
                            description: "Google Cloud console → APIs & Services → Credentials → OAuth client (Web application), with the Drive API enabled.",
                          },
                        },
                        {
                          node: "bk_gdrive_client_secret_51",
                          element: PASSWORD,
                          data: { label: "OAuth client secret", name: "gdrive_client_secret", secret: "encrypt" },
                        },
                      ],
                    },
                    {
                      node: "bk_col_57",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "bk_gdrive_account_52",
                          element: INPUT,
                          data: {
                            label: "Connected account",
                            name: "gdrive_account",
                            type: "VARCHAR",
                            disabled: 1,
                            description: "Use \"Connect Google Drive\" on the Backups page.",
                          },
                        },
                        {
                          node: "bk_gdrive_folder_id_53",
                          element: INPUT,
                          data: {
                            label: "Folder ID",
                            name: "gdrive_folder_id",
                            type: "VARCHAR",
                            description: "Optional. Empty: a \"Loopar Backups\" folder is created.",
                          },
                        },
                        {
                          node: "bk_gdrive_refresh_token_54",
                          element: PASSWORD,
                          data: { label: "Refresh token", name: "gdrive_refresh_token", secret: "encrypt", hidden: 1 },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "bk_tab_67",
          element: TAB,
          data: { label: "Last backup" },
          elements: [
            {
              node: "bk_row_64",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "bk_col_65",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_last_backup_at_60",
                      element: INPUT,
                      data: { label: "Finished at", name: "last_backup_at", type: "VARCHAR", disabled: 1 },
                    },
                    {
                      node: "bk_last_backup_status_61",
                      element: INPUT,
                      data: { label: "Status", name: "last_backup_status", type: "VARCHAR", disabled: 1 },
                    },
                  ],
                },
                {
                  node: "bk_col_66",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "bk_last_backup_file_62",
                      element: INPUT,
                      data: { label: "File", name: "last_backup_file", type: "VARCHAR", disabled: 1 },
                    },
                    {
                      node: "bk_last_backup_message_63",
                      element: TEXTAREA,
                      data: { label: "Message", name: "last_backup_message", disabled: 1 },
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
