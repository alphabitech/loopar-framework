// The entity's definition, written by the Loopar designer.
export default defineEntity({
  name: "Profile",
  module: "auth",
  doc_structure: [
    {
      node: "tabs1_el832141261372",
      element: TABS,
      data: { animation_duration: 1000 },
      elements: [
        {
          node: "tab_el1183786138220",
          element: TAB,
          data: { label: "User Details", animation_duration: 1000 },
          elements: [
            {
              node: "row1_el862238497793",
              element: ROW,
              data: { layout: "[33,66]" },
              elements: [
                {
                  node: "tc27d3fv2",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "slot1_el210841520103",
                      element: SLOT,
                      data: { label: "Slot1", name: "user_info", animation_duration: 1000 },
                    },
                  ],
                },
                {
                  node: "rx6vc1azo",
                  element: COL,
                  data: {},
                  elements: [
                    {
                      node: "form1_el506445858920",
                      element: FORM,
                      data: { animation_duration: 1000, document: "Profile", action: "updateInfo", action_text: "Update" },
                      elements: [
                        {
                          node: "row1_el5969486766",
                          element: ROW,
                          data: { layout: "[50,50]" },
                          elements: [
                            {
                              node: "s5kimv2sd",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "input3_el1202985096674",
                                  element: INPUT,
                                  data: { animation_duration: 1000, label: "First name", name: "first_name", required: 1 },
                                },
                              ],
                            },
                            {
                              node: "lqytnqec2",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "input5_el135013110415",
                                  element: INPUT,
                                  data: { animation_duration: 1000, label: "Last name", name: "last_name", required: 1 },
                                },
                              ],
                            },
                          ],
                        },
                        {
                          node: "row2_el453228809495",
                          element: ROW,
                          data: { layout: "[50,50]" },
                          elements: [
                            {
                              node: "nfuo3mb2l",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "input43_el12260680438",
                                  element: INPUT,
                                  data: {
                                    animation_duration: 1000,
                                    label: "Email",
                                    name: "email",
                                    required: 1,
                                    format: "email",
                                    write_policy: "protected",
                                  },
                                },
                              ],
                            },
                            {
                              node: "039zp7k8m",
                              element: COL,
                              data: {},
                              elements: [
                                {
                                  node: "input45_el648764221692",
                                  element: INPUT,
                                  data: { animation_duration: 1000, label: "Phone", name: "phone" },
                                },
                                {
                                  node: "prof_lang_01",
                                  element: SELECT,
                                  data: {
                                    label: "Language",
                                    name: "language",
                                    id: "select_prof_lang_01",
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
                          ],
                        },
                        {
                          node: "image_input1_el307104002245",
                          element: IMAGE_INPUT,
                          data: { animation_duration: 1000, label: "Profile Picture", name: "profile_picture" },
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
          node: "tab_el607566581907",
          element: TAB,
          data: { label: "Security", animation_duration: 1000 },
          elements: [
            {
              node: "form1_el590645152838",
              element: FORM,
              data: {
                animation_duration: 1000,
                title: "Change Password",
                document: "Profile",
                action: "changePassword",
              },
              elements: [
                {
                  node: "row1_el67091448376",
                  element: ROW,
                  data: {
                    animation_duration: 1000,
                    layout: "[50,50]",
                    spacing: 1,
                    col_padding: "p-0",
                    horizontal_alignment: "left",
                    vertical_alignment: "top",
                    row_height: "auto",
                  },
                  elements: [
                    {
                      node: "6yll76x44",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "password1_el249333490345",
                          element: PASSWORD,
                          data: { animation_duration: 1000, label: "Current Password", name: "current_password", required: 1 },
                        },
                      ],
                    },
                    {
                      node: "6quxiixot",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "password3_el69912699046",
                          element: PASSWORD,
                          data: { animation_duration: 1000, label: "New password", name: "new_password", required: 1 },
                        },
                      ],
                    },
                    {
                      node: "wcbkaggri",
                      element: COL,
                      data: {},
                      elements: [
                        {
                          node: "password9_el285276374702",
                          element: PASSWORD,
                          data: { animation_duration: 1000, label: "Confirm Password", name: "confirm_password", required: 1 },
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              node: "slot_sessions",
              element: SLOT,
              data: { label: "Where you are signed in", name: "sessions", animation_duration: 1000 },
            },
            {
              node: "slot_mfa_settings",
              element: SLOT,
              data: { label: "Two-Factor Authentication", name: "mfa", animation_duration: 1000 },
            },
          ],
        },
      ],
    },
  ],
  __ENTITY__: "Form Builder",
});
