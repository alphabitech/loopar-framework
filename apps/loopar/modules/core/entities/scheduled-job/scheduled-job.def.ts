// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type ScheduledJob from "./scheduled-job.ts";

declare global { interface LooparDocuments { "Scheduled Job": ScheduledJob } }

export default defineEntity({
  name: "Scheduled Job",
  module: "core",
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
  search_fields: "name,label,app",
  title_fields: "label",
  naming_series: "",
  resources: [],
  doc_structure: [
    {
      node: "sj_namec",
      element: ROW,
      data: { name: "name_and_status_container" },
      elements: [
        {
          node: "sj_name",
          element: INPUT,
          data: {
            name: "name",
            label: "Key",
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
      node: "sj_r1",
      element: ROW,
      data: { layout: "[40,20,20,20]" },
      elements: [
        {
          node: "sj_c1",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_label",
              element: INPUT,
              data: { name: "label", label: "Job", in_list_view: 1, searchable: 1, write_policy: "display_only" },
            },
          ],
        },
        {
          node: "sj_c2",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_app",
              element: INPUT,
              data: { name: "app", label: "App", in_list_view: 1, write_policy: "display_only" },
            },
          ],
        },
        {
          node: "sj_c3",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_job",
              element: INPUT,
              data: { name: "job", label: "Name", write_policy: "display_only" },
            },
          ],
        },
        {
          node: "sj_c4",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_enabled",
              element: SWITCH,
              data: {
                name: "enabled",
                label: "Enabled",
                default: 1,
                in_list_view: 1,
                description: "Off = the scheduler skips it (Run now still works).",
              },
            },
          ],
        },
      ],
    },
    {
      node: "sj_r2",
      element: ROW,
      data: { layout: "[34,33,33]" },
      elements: [
        {
          node: "sj_c5",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_schedule",
              element: INPUT,
              data: {
                name: "schedule",
                label: "Schedule",
                in_list_view: 1,
                description: "Declared by the app in apps/<app>/jobs.js (server time).",
                write_policy: "display_only",
              },
            },
          ],
        },
        {
          node: "sj_c6",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_next",
              element: DATE_TIME,
              data: { name: "next_run_at", label: "Next run", in_list_view: 1 },
            },
          ],
        },
        {
          node: "sj_c7",
          element: COL,
          data: {},
          elements: [
            {
              node: "sj_last",
              element: DATE_TIME,
              data: { name: "last_run_at", label: "Last run", in_list_view: 1, write_policy: "display_only" },
            },
          ],
        },
      ],
    },
    {
      node: "sj_card",
      element: PANEL,
      data: {
        label: "Last result",
        title: "Last result",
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
          node: "sj_r3",
          element: ROW,
          data: { layout: "[50,50]" },
          elements: [
            {
              node: "sj_c8",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sj_status",
                  element: SELECT,
                  data: {
                    name: "last_status",
                    label: "Status",
                    options: `Success
Failed
Running`,
                    in_list_view: 1,
                    write_policy: "display_only",
                  },
                },
              ],
            },
            {
              node: "sj_c9",
              element: COL,
              data: {},
              elements: [
                {
                  node: "sj_dur",
                  element: INPUT,
                  data: { name: "last_duration_ms", label: "Duration (ms)", format: "int", write_policy: "display_only" },
                },
              ],
            },
          ],
        },
        {
          node: "sj_result",
          element: TEXTAREA,
          data: { name: "last_result", label: "Result", write_policy: "display_only" },
        },
      ],
    },
  ],
  __ENTITY__: "Entity",
});
