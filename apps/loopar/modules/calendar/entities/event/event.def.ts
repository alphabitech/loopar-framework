// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Event from "./event.ts";

declare global { interface LooparDocuments { "Event": Event } }

export default defineEntity({
  name: "Event",
  module: "calendar",
  default_list_view: "Calendar",
  is_single: 0,
  is_static: 0,
  is_virtual: 0,
  include_in_installer: 0,
  is_child: 0,
  is_builder: 0,
  enable_history: 1,
  enable_comments: 0,
  require_login_to_comment: 1,
  search_fields: "name,title,location,calendar",
  title_fields: "title",
  resources: [],
  doc_structure: [
    {
      node: "evt_1",
      element: INPUT,
      data: {
        name: "name",
        label: "Name",
        type: "VARCHAR",
        required: 1,
        unique: 1,
        hidden: 1,
        searchable: 1,
        write_policy: "create_only",
      },
    },
    {
      node: "evt_8",
      element: ROW,
      data: { layout: "[60,40]" },
      elements: [
        {
          node: "evt_4",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_2",
              element: INPUT,
              data: { name: "title", label: "Title", required: 1, in_list_view: 1, searchable: 1 },
            },
            { node: "evt_3", element: INPUT, data: { name: "location", label: "Location", searchable: 1 } },
            {
              node: "evt_60",
              element: INPUT,
              data: {
                name: "conference_url",
                label: "Video call link",
                format: "url",
                description: "Where to join (Meet, Zoom…). The event shows a Join button.",
              },
            },
          ],
        },
        {
          node: "evt_7",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_5",
              element: CONNECTION,
              data: {
                name: "calendar",
                label: "Calendar",
                options: "Calendar",
                in_list_view: 1,
                description: "\"General\" when left empty.",
              },
            },
            { node: "evt_6", element: SWITCH, data: { name: "all_day", label: "All day" } },
          ],
        },
      ],
    },
    {
      node: "evt_13",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "evt_10",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_9",
              element: DATE_TIME,
              data: { name: "starts_at", label: "Starts", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "evt_12",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_11",
              element: DATE_TIME,
              data: {
                name: "ends_at",
                label: "Ends",
                in_list_view: 1,
                description: "One hour after the start when left empty.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "evt_30",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "evt_31",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_32",
              element: CONNECTION,
              data: {
                name: "assigned_to",
                label: "Assigned to",
                options: "User",
                multiple: 1,
                description: "Who the event is for. They get the reminder.",
              },
            },
          ],
        },
        {
          node: "evt_33",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_34",
              element: SELECT,
              data: {
                name: "reminder",
                label: "Reminder",
                options: `None
At start
10 minutes before
30 minutes before
1 hour before
1 day before`,
                default_value: "None",
                description: "By email, to the assigned users (to whoever created the event when nobody is assigned).",
              },
            },
            {
              node: "evt_35",
              element: INPUT,
              data: { name: "reminded_for", label: "Reminded for", hidden: 1, read_only: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "evt_20",
      element: ROW,
      data: { layout: "[25,25,25,25]" },
      elements: [
        {
          node: "evt_21",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_22",
              element: SELECT,
              data: {
                name: "repeat",
                label: "Repeat",
                options: `None
Daily
Weekly
Monthly
Yearly`,
                default_value: "None",
              },
            },
          ],
        },
        {
          node: "evt_23",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_24",
              element: INPUT,
              data: {
                name: "repeat_interval",
                label: "Every",
                format: "int",
                default_value: 1,
                description: "Every N days, weeks, months or years.",
              },
            },
          ],
        },
        {
          node: "evt_25",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_26",
              element: SELECT,
              data: {
                name: "repeat_days",
                label: "On days",
                options: `Monday
Tuesday
Wednesday
Thursday
Friday
Saturday
Sunday`,
                multiple: 1,
                description: "Weekly only. The day of the start when left empty.",
              },
            },
          ],
        },
        {
          node: "evt_27",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_28",
              element: DATE,
              data: {
                name: "repeat_until",
                label: "Until",
                description: "Last day it repeats. Forever when left empty.",
              },
            },
          ],
        },
      ],
    },
    {
      node: "evt_40",
      element: ROW,
      data: { layout: "[25,25,25,25]" },
      elements: [
        {
          node: "evt_41",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_42",
              element: INPUT,
              data: {
                name: "contact_name",
                label: "Contact",
                searchable: 1,
                description: "Who the event is with (a visitor who booked it, a customer…).",
              },
            },
          ],
        },
        {
          node: "evt_43",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_44",
              element: INPUT,
              data: { name: "contact_email", label: "Contact email", format: "email" },
            },
          ],
        },
        {
          node: "evt_45",
          element: COL,
          data: {},
          elements: [
            { node: "evt_46", element: INPUT, data: { name: "contact_phone", label: "Contact phone" } },
          ],
        },
        {
          node: "evt_49",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_50",
              element: SELECT,
              data: {
                name: "source",
                label: "Source",
                options: `Manual
Booking
Managed`,
                default_value: "Manual",
                read_only: 1,
                in_list_view: 1,
                description: "\"Booking\" when a visitor booked it from the website; \"Managed\" when a record (a meeting…) keeps it in step.",
              },
            },
          ],
        },
      ],
    },
    { node: "evt_14", element: TEXTAREA, data: { name: "description", label: "Description" } },
    {
      node: "evt_19",
      element: ROW,
      data: { layout: "[25,25,25,25]" },
      elements: [
        {
          node: "evt_16",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_15",
              element: INPUT,
              data: {
                name: "document",
                label: "Related to",
                read_only: 1,
                description: "Entity of the record this event was scheduled from.",
              },
            },
          ],
        },
        {
          node: "evt_18",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_17",
              element: INPUT,
              data: { name: "document_name", label: "Related record", read_only: 1 },
            },
          ],
        },
        {
          node: "evt_61",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_62",
              element: INPUT,
              data: {
                name: "managed_by",
                label: "Managed by",
                read_only: 1,
                description: "Entity of the record that keeps this event in step (change it there).",
              },
            },
          ],
        },
        {
          node: "evt_63",
          element: COL,
          data: {},
          elements: [
            {
              node: "evt_64",
              element: INPUT,
              data: { name: "managed_by_name", label: "Managed record", read_only: 1 },
            },
          ],
        },
      ],
    },
  ],
  naming_series: "EVT-.#####",
});
