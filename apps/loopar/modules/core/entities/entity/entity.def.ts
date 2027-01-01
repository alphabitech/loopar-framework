// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Entity",
  module: "core",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 1,
  enable_history: 1,
  enable_comments: 1,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "document_tabs",
      element: TABS,
      data: { name: "document_tabs" },
      elements: [
        {
          node: "definition_tab",
          element: TAB,
          data: { name: "definition_tab", label: "Definition" },
          elements: [
            {
              node: "4ps72lnjo",
              element: ROW,
              data: { name: "row8_el85411390938612", id: "row33_el11550581721781", layout: "[50,50]" },
              elements: [
                {
                  node: "xvwkgru7s",
                  element: COL,
                  data: { name: "col13_el367973701739", id: "col65_el525618670316" },
                  elements: [
                    {
                      node: "ak0osaypv",
                      element: INPUT,
                      data: {
                        label: "Name",
                        name: "name",
                        required: 1,
                        unique: 1,
                        in_list_view: 1,
                        searchable: 1,
                        id: "input2_el449405028637",
                        write_policy: "create_only",
                      },
                    },
                    {
                      node: "g16r8ah6y",
                      element: CONNECTION,
                      data: { label: "Module", name: "module", in_list_view: 1, searchable: 1, options: "Module", required: 1 },
                    },
                    {
                      node: "gwoeyqk8e",
                      element: SELECT,
                      data: {
                        label: "Default List View",
                        name: "default_list_view",
                        options: `List
Grid`,
                        id: "select5_el307215824504",
                        default_value: "List",
                      },
                    },
                    {
                      node: "datakind01",
                      element: SELECT,
                      data: {
                        label: "Data kind",
                        name: "data_kind",
                        id: "selectDataKind01",
                        options: `config:Configuration
master:Master data
transaction:Transaction`,
                        description: "What its records are, for Clear data (Tenant Manager): configuration is never cleared, master data (customers, suppliers, items) only on request, transactions always. Child tables follow their parent; empty means never cleared.",
                      },
                    },
                  ],
                },
                {
                  node: "kz59pp5oj",
                  element: COL,
                  data: { name: "col16_el91579990146", id: "col66_el13988022401" },
                  elements: [
                    {
                      node: "7j78cm39a",
                      element: SWITCH,
                      data: {
                        label: "Is single",
                        name: "is_single",
                        in_list_view: 1,
                        searchable: 1,
                        id: "switch4_el70054748420",
                      },
                    },
                    {
                      node: "z9l7wox23",
                      element: SWITCH,
                      data: { label: "Is static", name: "is_static", id: "switch5_el1267853991014", searchable: 1 },
                    },
                    {
                      node: "switch17_el291687428828",
                      element: SWITCH,
                      data: { animation_duration: 1000, label: "Is Virtual", name: "is_virtual" },
                    },
                    {
                      node: "isstorage01",
                      element: SWITCH,
                      data: {
                        animation_duration: 1000,
                        label: "Is Storage",
                        name: "is_storage",
                        description: "Only a table: no form, list, print nor permissions, and nobody opens its records. Other entities, or the app's code, keep their data in it.",
                      },
                    },
                    {
                      node: "readonly01",
                      element: SWITCH,
                      data: {
                        animation_duration: 1000,
                        label: "Read only",
                        name: "read_only",
                        description: "Records are written only by the app's own flows (webhooks, jobs, actions). The desk shows them read-only: no New, Edit or Save, even for the Administrator. Deleting stays allowed.",
                      },
                    },
                    {
                      node: "8wnsa7698",
                      element: SWITCH,
                      data: { label: "Include in Installer", name: "include_in_installer", id: "switch157_el55941902404" },
                    },
                    {
                      node: "insertonly01",
                      element: SWITCH,
                      data: {
                        label: "Installer: insert only",
                        name: "installer_insert_only",
                        id: "switchInsertOnly01",
                        description: "Records shipped in the installer are seed data: installing or updating the app adds the missing ones and never overwrites the ones a workspace already has (its own prices, settings, catalogs).",
                      },
                    },
                    {
                      node: "switch158_el80987377460",
                      element: SWITCH,
                      data: { label: "Is Child", name: "is_child", searchable: 1 },
                    },
                    {
                      node: "switch9_el1128933621631",
                      element: SWITCH,
                      data: { name: "is_builder", label: "Is Builder" },
                    },
                    {
                      node: "enblhist01",
                      element: SWITCH,
                      data: {
                        animation_duration: 1000,
                        id: "switchEnHist01",
                        label: "Enable history",
                        name: "enable_history",
                        description: "Track audit history for this entity and show it in the form sidebar.",
                      },
                    },
                    {
                      element: SWITCH,
                      data: {
                        label: "Submittable",
                        name: "is_submittable",
                        id: "switchSubmittable01",
                        description: "Records are drafted, then submitted: a submitted record can't be edited (except fields marked \"Editable after submit\") nor deleted, only cancelled; a cancelled one is amended into a new draft.",
                      },
                    },
                    {
                      node: "enblcmnt01",
                      element: SWITCH,
                      data: {
                        animation_duration: 1000,
                        id: "switchEnCmnt01",
                        label: "Enable comments",
                        name: "enable_comments",
                        description: "Allow comments on this entity (form sidebar + public web). Guest comments are held for approval.",
                      },
                    },
                    {
                      node: "reqlogincmt01",
                      element: SWITCH,
                      data: {
                        animation_duration: 1000,
                        id: "switchReqLogin01",
                        label: "Require login to comment",
                        name: "require_login_to_comment",
                        description: "When on, only signed-in users can comment (no guest comments).",
                      },
                    },
                    {
                      node: "input7_el774227096999",
                      element: INPUT,
                      data: { label: "__Builder__", name: "__builder__", hidden: 1 },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "designer_tab",
          element: TAB,
          data: { name: "designer_tab", label: "Designer", keep_mounted: 1 },
          elements: [
            { node: "aqydbydnm", element: DESIGNER, data: { label: "Doc Designer", name: "doc_structure" } },
          ],
        },
        {
          node: "tab_el87572452549",
          element: TAB,
          data: { label: "Model" },
          elements: [
            {
              node: "cf9gjg04c",
              element: ROW,
              data: { name: "row13_el14839557572", id: "row34_el97907060506", layout: "[50,50]" },
              elements: [
                {
                  node: "qob5hiq1i",
                  element: COL,
                  data: { name: "col22_el155531983977", id: "col67_el20390550480" },
                  elements: [
                    {
                      node: "yvjbolo9z",
                      element: INPUT,
                      data: { label: "Search fields", name: "search_fields", id: "input127_el147794066175" },
                    },
                  ],
                },
                {
                  node: "p9tujko12",
                  element: COL,
                  data: { name: "col19_el450310310615", id: "col68_el119366649680" },
                  elements: [
                    {
                      node: "07hr3a113",
                      element: INPUT,
                      data: { label: "Title fields", name: "title_fields", id: "input129_el535021798112" },
                    },
                  ],
                },
              ],
            },
            {
              node: "nsrow01",
              element: ROW,
              data: { name: "naming_series_row" },
              elements: [
                {
                  node: "nscol01",
                  element: COL,
                  data: { name: "naming_series_col" },
                  elements: [
                    {
                      node: "nsinput01",
                      element: INPUT,
                      data: {
                        label: "Naming series",
                        name: "naming_series",
                        description: "Optional. Numbers new records automatically, e.g. CLI-.#### gives CLI-0001. Parts are separated by dots: #### is the counter, YYYY, YY, MM and DD insert the date, anything else is literal text.",
                      },
                    },
                  ],
                },
              ],
            },
            {
              node: "extrow01",
              element: ROW,
              data: { name: "extends_row" },
              elements: [
                {
                  node: "extcol01",
                  element: COL,
                  data: { name: "extends_col1" },
                  elements: [
                    {
                      node: "extent01",
                      element: CONNECTION,
                      data: {
                        label: "Extends entity",
                        name: "extends_entity",
                        options: "Entity",
                        description: "Optional. Makes this entity a 1:1 extension of another one: its records are edited inside the base record's form, in their own tab, and can be enabled per record.",
                      },
                    },
                  ],
                },
                {
                  node: "extcol02",
                  element: COL,
                  data: { name: "extends_col2" },
                  elements: [
                    {
                      node: "extfld01",
                      element: INPUT,
                      data: {
                        label: "Extension link field",
                        name: "extends_field",
                        description: "The field of this entity that links to the base record (a connection to the base entity).",
                        display_on: "extends_entity",
                      },
                    },
                  ],
                },
                {
                  node: "extcol03",
                  element: COL,
                  data: { name: "extends_col3" },
                  elements: [
                    {
                      node: "extlbl01",
                      element: INPUT,
                      data: {
                        label: "Extension label",
                        name: "extension_label",
                        description: "Tab label in the base form. Defaults to the entity name.",
                        display_on: "extends_entity",
                      },
                    },
                  ],
                },
                {
                  node: "extcol04",
                  element: COL,
                  data: { name: "extends_col4" },
                  elements: [
                    {
                      node: "extlst01",
                      element: SELECT,
                      data: {
                        label: "Extension list",
                        name: "extension_list",
                        options: `all:Every base record
extended:Only records with the extension`,
                        default: "all",
                        description: "What this entity's list shows.",
                        display_on: "extends_entity",
                      },
                    },
                    {
                      node: "exttab01",
                      element: SELECT,
                      data: {
                        label: "Opens on",
                        name: "extension_tab",
                        options: `base:The base record's tab (General)
own:This entity's tab`,
                        default: "base",
                        description: "The form's tab that opens first.",
                        display_on: "extends_entity",
                      },
                    },
                    {
                      node: "extgen01",
                      element: CONNECTION,
                      data: {
                        label: "Generates",
                        name: "generates",
                        options: "Entity",
                        description: "Optional. Its records write records of that entity (an estimate writes a Quote): apps offer it wherever that entity is made.",
                      },
                    },
                  ],
                },
              ],
            },
          ],
        },
        {
          node: "tab_el9013010967",
          element: TAB,
          data: { label: "Resources" },
          elements: [
            {
              node: "form_table1_el189594207827",
              element: FORM_TABLE,
              data: { label: "Resources", name: "resources", options: "Resources" },
            },
          ],
        },
      ],
    },
    {
      node: "i18n_translations",
      element: TEXTAREA,
      data: { label: "Translations", name: "translations", id: "textarea_i18n_translations", hidden: 1 },
    },
    {
      node: "nky01uhbb",
      element: PANEL,
      data: {
        label: "Fields Control",
        name: "fields_control_card",
        hidden: 1,
        animation_duration: 1000,
        title: "Fields Control",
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
    },
  ],
  search_fields: "name",
  title_fields: "name",
  resources: [],
  __ENTITY__: "Entity",
});
