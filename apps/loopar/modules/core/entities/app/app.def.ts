// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type App from "./app.ts";

declare global { interface LooparDocuments { "App": App } }

export default defineEntity({
  name: "App",
  module: "core",
  default_list_view: "Grid",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  read_only: 0,
  include_in_installer: 1,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 1,
  require_login_to_comment: 0,
  doc_structure: [
    {
      node: "app_tabs",
      element: TABS,
      data: { label: "App" },
      elements: [
        {
          node: "app_tab_general",
          element: TAB,
          data: { label: "General", droppable: true },
          elements: [
            {
              node: "2sryzpsiu",
              element: PANEL,
              data: {
                name: "app_info",
                id: "card3_el1082565641334",
                label: "App Info",
                title: "App Info",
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
                  node: "gqchj6u5b",
                  element: ROW,
                  data: { name: "row7_el362114904988", id: "row4_el13315420244", layout: "[50,50]" },
                  elements: [
                    {
                      node: "jjm0i2f47",
                      element: COL,
                      data: { name: "col14_el270002021943", id: "col7_el596180865266" },
                      elements: [
                        {
                          node: "nt36hvo81",
                          element: INPUT,
                          data: {
                            label: "Name",
                            name: "name",
                            type: "VARCHAR",
                            required: 1,
                            unique: 1,
                            in_list_view: 1,
                            id: "input766_el1068535976985",
                            searchable: 1,
                            write_policy: "create_only",
                            set_only_time: 1,
                          },
                        },
                        {
                          node: "x9qw1thjc",
                          element: INPUT,
                          data: { name: "description", id: "input768_el272369791", label: "Description", searchable: 1 },
                        },
                      ],
                    },
                    {
                      node: "0yoweft9d",
                      element: COL,
                      data: { name: "col15_el67440220601", id: "col8_el441594994201" },
                      elements: [
                        {
                          node: "g7aosnq6s",
                          element: INPUT,
                          data: { name: "version", id: "input812_el703202937995", label: "Version", searchable: 1 },
                        },
                        {
                          node: "72eohxb3c",
                          element: INPUT,
                          data: { name: "autor", label: "Autor", id: "input16_el79731376514" },
                        },
                        {
                          node: "icon_input1_el300064785941",
                          element: ICON_INPUT,
                          data: { label: "Icon", name: "icon", id: "icon_input2_el85370673573" },
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "app_template_row",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "app_template_col1",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "app_is_template",
                          element: SWITCH,
                          data: {
                            label: "Is Template",
                            name: "is_template",
                            in_list_view: 1,
                            description: "A website template: in production it installs as it is only in the template host tenant (demos, App Manager → Publish demo); customer sites are copies of it created by provisioning.",
                          },
                        },
                      ],
                    },
                    {
                      node: "app_template_col2",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "app_requires",
                          element: INPUT,
                          data: {
                            label: "Requires",
                            name: "requires",
                            description: "Comma-separated apps installed before this one (e.g. the logic app a template depends on).",
                          },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "gop7bpev6",
              element: ROW,
              data: { name: "row1_el20764715897", id: "row1_el20764715897", layout: "[50,50]" },
              elements: [
                {
                  node: "c8f8fluki",
                  element: COL,
                  data: { name: "col1_el17296483860", id: "col1_el17296483860" },
                  elements: [
                    {
                      node: "nm0bxybli",
                      element: IMAGE_INPUT,
                      data: { label: "Logo", name: "logo", accept: "image/*", id: "image_input4_el829321133551" },
                    },
                  ],
                },
                {
                  node: "17z7kpzow",
                  element: COL,
                  data: { name: "col2_el491713881451", id: "col2_el491713881451" },
                  elements: [
                    {
                      node: "file_input1_el1010563030935",
                      element: FILE_INPUT,
                      data: { label: "Logo Dark", name: "logo_dark", id: "file_input2_el478340798814" },
                    },
                  ],
                },
                {
                  node: "y7ck1q6hq",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "image_input105_el286324244652",
                      element: IMAGE_INPUT,
                      data: { label: "Logo Mini", name: "logo_mini", id: "image_input8_el264503170638" },
                    },
                  ],
                },
                {
                  node: "p5v9gdbzl",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "image_input109_el1461214114759",
                      element: IMAGE_INPUT,
                      data: { label: "Logo Mini Dark", name: "logo_mini_dark", id: "image_input9_el6823133267" },
                    },
                  ],
                },
              ],
            },
            {
              node: "row1_el583664212374",
              element: ROW,
              data: { layout: "[50,50]" },
              elements: [
                {
                  node: "ob1ghz43y",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "image_input4_el751220769926",
                      element: IMAGE_INPUT,
                      data: { animation_duration: 1000, label: "Favicon", name: "favicon", accept: "image/*" },
                    },
                  ],
                },
                { node: "5kcicd1hh", element: COL, data: {} },
              ],
            },
            {
              node: "0g15zghgf",
              element: TEXTAREA,
              data: { label: "Info", name: "info", id: "textarea164_el663747117968" },
            },
          ],
        },
        {
          node: "app_tab_website",
          element: TAB,
          data: { label: "Website", droppable: true },
          elements: [
            {
              node: "mdkiyksay",
              element: SWITCH,
              data: {
                label: "Has Website",
                name: "has_website",
                in_list_view: 1,
                description: "Enable to configure the public website of this app (menu, footer, theme).",
              },
            },
            {
              node: "m3m3gz1u6",
              element: PANEL,
              data: {
                name: "web_app_settings",
                id: "card1_el1455480628511",
                label: "Website Settings",
                display_on: "has_website=1",
                title: "Website Settings",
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
                  node: "row1_el511332725910",
                  element: ROW,
                  data: { layout: "[50,50]" },
                  elements: [
                    {
                      node: "row1_el5113327259100",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "movz1v1mk",
                          element: INPUT,
                          data: {
                            label: "Logo Width",
                            name: "logo_width",
                            format: "int",
                            searchable: 1,
                            id: "input10_el197071917079",
                          },
                        },
                      ],
                    },
                    {
                      node: "row1_el5113327259101",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "input74_el76381347520",
                          element: INPUT,
                          data: { label: "Logo Height", name: "logo_height", id: "input20_el573984894507" },
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "app_lang_card",
                  element: PANEL,
                  data: {
                    label: "Languages",
                    name: "web_languages_card",
                    id: "card_app_lang",
                    title: "Languages",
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
                      node: "app_lang_row",
                      element: ROW,
                      data: { id: "row_app_lang" },
                      elements: [
                        {
                          node: "app_lang_c1",
                          element: COL,
                          data: { id: "col_app_lang1" },
                          elements: [
                            {
                              node: "app_lang_def",
                              element: SELECT,
                              data: {
                                label: "Default Language",
                                name: "default_language",
                                id: "select_app_lang_def",
                                options: `en:English
es:Español
pt:Português
fr:Français
de:Deutsch
it:Italiano`,
                                description: "Language of the site at its plain URLs (/pricing). Write the pages in it.",
                                default_value: "en",
                              },
                            },
                          ],
                        },
                        {
                          node: "app_lang_c2",
                          element: COL,
                          data: { id: "col_app_lang2" },
                          elements: [
                            {
                              node: "app_lang_list",
                              element: INPUT,
                              data: {
                                label: "Languages",
                                name: "languages",
                                id: "input_app_lang_list",
                                description: "Other languages the site publishes, comma separated (es, pt). Each one is served under its prefix: /es/pricing.",
                              },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "app_noindex",
                  element: SWITCH,
                  data: {
                    label: "Hide from search engines",
                    name: "noindex",
                    description: "For staging or private sites: pages are served with noindex and robots.txt blocks every crawler.",
                  },
                },
                {
                  node: "card1_el440964127",
                  element: PANEL,
                  data: {
                    label: "Page Spacing",
                    title: "Page Spacing",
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
                      node: "row136_el2432416309",
                      element: ROW,
                      data: { layout: "[50,50]" },
                      elements: [
                        {
                          node: "row136_el24324163091",
                          element: COL,
                          data: {},
                          elements: [
                            {
                              node: "input678_el791128423088",
                              element: SELECT,
                              data: {
                                label: "Gap",
                                name: "gap",
                                id: "input30_el709236409393",
                                options: `0
1
2
3
4
5
6`,
                                default_value: "1",
                                description: "Default gap between columns/rows in rem.",
                              },
                            },
                          ],
                        },
                        {
                          node: "row136_el24324163092",
                          element: COL,
                          data: {},
                          elements: [
                            {
                              node: "padding1_el722929848528",
                              element: SELECT,
                              data: {
                                label: "Col Padding",
                                name: "col_padding",
                                id: "padding3_el1288549888971",
                                options: `p-0
p-1
p-2
p-3
p-4
p-5
p-6
p-7
p-8
p-9`,
                              },
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "98u6lriu1",
                  element: TABS,
                  data: { name: "tabs1_el233974838994", label: "App Setting" },
                  elements: [
                    {
                      node: "5dweucehr",
                      element: DIV,
                      data: { label: "Content", animation_duration: 1000, stack_on_mobile: 1 },
                      elements: [
                        {
                          node: "nf6ghpxo2",
                          element: ROW,
                          data: { name: "row696_el1130835965541", id: "row2_el198869877640", layout: "[100]" },
                          elements: [
                            {
                              node: "pcnijai1f",
                              element: COL,
                              data: { name: "col1280_el83404062425", id: "col3_el506294747567" },
                              elements: [
                                {
                                  node: "xyv6si4o0",
                                  element: SWITCH,
                                  data: { name: "has_footer", id: "switch286_el544427091917", label: "Has Footer" },
                                },
                                {
                                  node: "src0493fc",
                                  element: MARKDOWN_INPUT,
                                  data: {
                                    name: "footer",
                                    id: "markdown_input249_el170060713003",
                                    label: "Footer",
                                    display_on: "has_footer='1'",
                                    translatable: 1,
                                  },
                                },
                              ],
                            },
                            {
                              node: "o81bpgg7q",
                              element: COL,
                              data: { name: "col1339_el6565144457", id: "col4_el410015223285" },
                              elements: [
                                {
                                  node: "47mc7tdku",
                                  element: SWITCH,
                                  data: { name: "has_copyright", id: "switch287_el706148095969", label: "Has Copyright" },
                                },
                                {
                                  node: "ziss659i5",
                                  element: MARKDOWN_INPUT,
                                  data: {
                                    name: "copyright",
                                    id: "markdown_input250_el665024945899",
                                    label: "Copyright",
                                    display_on: "has_copyright=1",
                                    translatable: 1,
                                  },
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      node: "b2pq60s6p",
                      element: DIV,
                      data: {
                        label: "Menu",
                        background_blend_mode: "overlay",
                        background_size: "cover",
                        animation_duration: 1000,
                        stack_on_mobile: 1,
                      },
                      elements: [
                        {
                          node: "3def2flnt",
                          element: ROW,
                          data: { name: "row1_el265491754209", id: "row1_el265491754209", layout: "[50,50]" },
                          elements: [
                            {
                              node: "fsicm1dko",
                              element: COL,
                              data: { name: "col1_el434868558613", id: "col1_el434868558613" },
                              elements: [
                                {
                                  node: "9tqqepi8a",
                                  element: SWITCH,
                                  data: {
                                    label: "Fixed",
                                    name: "fixed",
                                    id: "switch183_el641335404431",
                                    background_blend_mode: "overlay",
                                    background_size: "cover",
                                    text_align: "left",
                                  },
                                },
                                {
                                  node: "select6_el140288488484",
                                  element: SELECT,
                                  data: {
                                    animation_duration: 1000,
                                    label: "Logo Position",
                                    name: "logo_position",
                                    options: `left
center
right`,
                                  },
                                },
                              ],
                            },
                            {
                              node: "qxoq45bbo",
                              element: COL,
                              data: { name: "col2_el449294472685", id: "col2_el449294472685" },
                              elements: [
                                {
                                  node: "select85_el137766308143",
                                  element: SELECT,
                                  data: {
                                    label: "Rounded",
                                    id: "select86_el401545616044",
                                    name: "rounded",
                                    options: `sm:SM
md:MD
xl:XL
full:FULL`,
                                  },
                                },
                                {
                                  node: "switch13_el448067974259",
                                  element: SWITCH,
                                  data: { animation_duration: 1000, label: "Show user section", name: "show_user_section" },
                                },
                              ],
                            },
                          ],
                        },
                        {
                          node: "subtitle13_el1075431066864",
                          element: HEADING,
                          data: { text: "Link Presentation", level: "h3", size: "xl" },
                        },
                        {
                          node: "row13_el47269869396",
                          element: ROW,
                          data: { layout: "[50,50]" },
                          elements: [
                            {
                              node: "row13_el472698693960",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "switch12_el324801957273",
                                  element: SWITCH,
                                  data: { label: "Solid", id: "switch13_el713208257733", name: "solid" },
                                },
                              ],
                            },
                            {
                              node: "row13_el472698693961",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "ovod8ou44",
                                  element: SELECT,
                                  data: {
                                    label: "Opacity",
                                    name: "opacity",
                                    options: `0
0.1
0.2
0.3
0.4
0.5
0.6
0.7
0.8
0.9
1`,
                                    id: "select48_el324249768357",
                                  },
                                },
                              ],
                            },
                          ],
                        },
                        {
                          node: "subtitle1_el29165376910",
                          element: HEADING,
                          data: { text: "Menu", level: "h3", size: "xl" },
                        },
                        {
                          node: "0d7mgdrib",
                          element: FORM_TABLE,
                          data: { label: "Menu Items", name: "menu_items", options: "Menu Item", id: "form_table3_el686459229563" },
                        },
                        {
                          node: "subtitle14_el1134424974180",
                          element: HEADING,
                          data: { text: "Actions", level: "h3", size: "xl" },
                        },
                        {
                          node: "form_table26_el9836361684",
                          element: FORM_TABLE,
                          data: {
                            label: "Form_table26",
                            options: "Menu Action",
                            name: "menu_actions",
                            id: "form_table4_el7220160144",
                          },
                        },
                      ],
                    },
                  ],
                },
                {
                  node: "slot_app_theme",
                  element: SLOT,
                  data: {
                    label: "Theme",
                    name: "theme",
                    writable: 1,
                    description: "Optional. Used on this app's site domains instead of the System Settings theme.",
                  },
                },
                {
                  node: "app_translations",
                  element: TEXTAREA,
                  data: { name: "translations", label: "Translations", hidden: 1 },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  search_fields: "name",
  title_fields: "name",
  naming_series: "",
  resources: [],
  __ENTITY__: "Entity",
});
