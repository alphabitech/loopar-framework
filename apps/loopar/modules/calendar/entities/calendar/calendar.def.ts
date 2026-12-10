// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Calendar from "./calendar.ts";

declare global { interface LooparDocuments { "Calendar": Calendar } }

export default defineEntity({
  name: "Calendar",
  module: "calendar",
  default_list_view: "List",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 1,
  search_fields: "name,description",
  title_fields: "name",
  resources: [],
  doc_structure: [
    {
      node: "cal_1",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        in_list_view: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "cal_6",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "cal_3",
          element: COL,
          data: {},
          elements: [
            {
              node: "cal_2",
              element: SELECT,
              data: {
                name: "color",
                label: "Color",
                options: `blue
amber
green
red
violet
gray`,
                default_value: "blue",
                in_list_view: 1,
                description: "Color of this calendar's events.",
              },
            },
          ],
        },
        {
          node: "cal_5",
          element: COL,
          data: {},
          elements: [
            {
              node: "cal_4",
              element: SWITCH,
              data: {
                name: "disabled",
                label: "Disabled",
                description: "Hides the calendar and its events from the calendar views.",
              },
            },
          ],
        },
      ],
    },
    { node: "cal_7", element: TEXTAREA, data: { name: "description", label: "Description" } },
    {
      node: "cal_share",
      element: FORM_TABLE,
      data: {
        name: "shared_with",
        label: "Shared with roles",
        options: "Calendar Share",
        description: "Members of these roles see every event of this calendar (read only). Everyone always sees the events they created or are assigned to.",
      },
    },
    {
      node: "cal_30",
      element: SWITCH,
      data: {
        name: "booking_enabled",
        label: "Public booking",
        description: "Lets visitors book a time on this calendar from the website (the \"booking\" element of the page builder).",
      },
    },
    {
      node: "cal_31",
      element: ROW,
      data: { layout: "[34,33,33]" },
      elements: [
        {
          node: "cal_32",
          element: COL,
          data: {},
          elements: [
            {
              node: "cal_33",
              element: SELECT,
              data: {
                name: "booking_days",
                label: "Open days",
                options: `Monday
Tuesday
Wednesday
Thursday
Friday
Saturday
Sunday`,
                multiple: 1,
                description: "Monday to Friday when left empty.",
              },
            },
            {
              node: "cal_34",
              element: INPUT,
              data: {
                name: "booking_durations",
                label: "Durations (minutes)",
                description: "What the visitor can choose, separated by commas: 30, 60.",
              },
            },
          ],
        },
        {
          node: "cal_35",
          element: COL,
          data: {},
          elements: [
            {
              node: "cal_36",
              element: INPUT,
              data: { name: "booking_from", label: "Opens at", description: "24-hour time, e.g. 09:00." },
            },
            {
              node: "cal_37",
              element: INPUT,
              data: { name: "booking_to", label: "Closes at", description: "24-hour time, e.g. 17:00." },
            },
          ],
        },
        {
          node: "cal_38",
          element: COL,
          data: {},
          elements: [
            {
              node: "cal_39",
              element: INPUT,
              data: {
                name: "booking_notice_hours",
                label: "Minimum notice (hours)",
                format: "int",
                description: "How soon a visitor may book. 2 when left empty.",
              },
            },
            {
              node: "cal_40",
              element: INPUT,
              data: {
                name: "booking_days_ahead",
                label: "Days ahead",
                format: "int",
                description: "How far in advance. 30 when left empty.",
              },
            },
            {
              node: "cal_41",
              element: INPUT,
              data: {
                name: "booking_email",
                label: "Notify",
                format: "email",
                description: "Gets an email for every new booking.",
              },
            },
          ],
        },
      ],
    },
    { node: "cal_20", element: SLOT, data: { name: "feed", label: "Subscribe" } },
    {
      node: "cal_21",
      element: INPUT,
      data: { name: "feed_token", label: "Feed token", hidden: 1, read_only: 1 },
    },
  ],
});
