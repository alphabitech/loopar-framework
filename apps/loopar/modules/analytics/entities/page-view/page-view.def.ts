// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type PageView from "./page-view.ts";

declare global { interface LooparDocuments { "Page View": PageView } }

export default defineEntity({
  name: "Page View",
  module: "analytics",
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
      node: "8r9nfx721",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
      elements: [
        {
          node: "ctzbt4s8o",
          element: INPUT,
          data: {
            hidden: 1,
            animation_duration: 1000,
            label: "Name",
            name: "name",
            required: 1,
            unique: 1,
            in_list_view: 1,
            searchable: 1,
            type: "VARCHAR",
            write_policy: "create_only",
          },
        },
      ],
    },
    {
      node: "row_page",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "col_document",
          element: COL,
          data: {},
          elements: [
            {
              node: "xdnkfoqaz",
              element: INPUT,
              data: { name: "document", label: "Page", format: "text", required: 1, in_list_view: 1 },
            },
          ],
        },
        {
          node: "col_workspace",
          element: COL,
          data: {},
          elements: [
            {
              node: "6uj2w06zz",
              element: SELECT,
              data: {
                name: "workspace",
                label: "Workspace",
                options: `web
desk`,
                default: "web",
                in_list_view: 1,
              },
            },
          ],
        },
        {
          node: "col_visit_date",
          element: COL,
          data: {},
          elements: [
            {
              node: "wcdco4chw",
              element: DATE,
              data: { name: "visit_date", label: "Visit Date", required: 1, in_list_view: 1 },
            },
            {
              node: "k0x8lmarhu",
              element: DATE_TIME,
              data: { name: "created_at", label: "Created At", hidden: 1, read_only: 1 },
            },
          ],
        },
      ],
    },
    {
      node: "row_geo",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "col_country",
          element: COL,
          data: {},
          elements: [
            {
              node: "gry8dbihn",
              element: INPUT,
              data: { name: "country", label: "Country", format: "text", in_list_view: 1 },
            },
          ],
        },
        {
          node: "col_city",
          element: COL,
          data: {},
          elements: [
            { node: "wv7i06xzz", element: INPUT, data: { name: "city", label: "City", format: "text" } },
          ],
        },
        {
          node: "col_language",
          element: COL,
          data: {},
          elements: [
            { node: "7tfeq1qvy", element: INPUT, data: { name: "language", label: "Language", format: "text" } },
          ],
        },
      ],
    },
    {
      node: "row_device",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "col_browser",
          element: COL,
          data: {},
          elements: [
            {
              node: "b70rpuqqf",
              element: INPUT,
              data: { name: "browser", label: "Browser", format: "text", in_list_view: 1 },
            },
          ],
        },
        {
          node: "col_os",
          element: COL,
          data: {},
          elements: [
            { node: "cs9mk3ceu", element: INPUT, data: { name: "os", label: "OS", format: "text" } },
          ],
        },
        {
          node: "col_device_type",
          element: COL,
          data: {},
          elements: [
            {
              node: "m75u6zzab",
              element: SELECT,
              data: {
                name: "device_type",
                label: "Device Type",
                options: `desktop
mobile
tablet`,
                default: "desktop",
                in_list_view: 1,
              },
            },
          ],
        },
      ],
    },
    {
      node: "row_source",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_referrer",
          element: COL,
          data: {},
          elements: [
            { node: "2sy44vfuk", element: INPUT, data: { name: "referrer", label: "Referrer", format: "text" } },
          ],
        },
        {
          node: "col_ip_hash",
          element: COL,
          data: {},
          elements: [
            {
              node: "kke29sgj6",
              element: INPUT,
              data: { name: "ip_hash", label: "IP Hash", format: "read_only" },
            },
          ],
        },
      ],
    },
    {
      node: "row_ua",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_user_agent",
          element: COL,
          data: {},
          elements: [
            {
              node: "s8pv80z5j",
              element: INPUT,
              data: { name: "user_agent", label: "User Agent", format: "read_only" },
            },
          ],
        },
        { node: "gce23mqnd", element: COL, data: {} },
      ],
    },
    {
      node: "row1_el278926347077",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "c8jdkbt81",
          element: COL,
          data: {},
          elements: [
            {
              node: "input14_el498426274424",
              element: INPUT,
              data: { animation_duration: 1000, label: "Region", name: "region" },
            },
          ],
        },
        {
          node: "m8gv27w29",
          element: COL,
          data: {},
          elements: [
            {
              node: "input17_el898989549386",
              element: INPUT,
              data: { animation_duration: 1000, label: "Time Zone", name: "timezone" },
            },
          ],
        },
        {
          node: "col1_el1306492448957",
          element: COL,
          data: {},
          elements: [
            {
              node: "input23_el207678216144",
              element: INPUT,
              data: { animation_duration: 1000, label: "ISP", name: "isp" },
            },
          ],
        },
      ],
    },
    {
      node: "row_engagement",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_active_ms",
          element: COL,
          data: {},
          elements: [
            {
              node: "active_ms_fld",
              element: INPUT,
              data: { name: "active_ms", label: "Active Ms", type: "integer", default: 0, in_list_view: 1 },
            },
          ],
        },
        { node: "col_engagement_spacer", element: COL, data: {} },
      ],
    },
    {
      node: "row_session",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "col_session_id",
          element: COL,
          data: {},
          elements: [
            {
              node: "session_id_fld",
              element: INPUT,
              data: { name: "session_id", label: "Session", format: "text", searchable: 1 },
            },
          ],
        },
        {
          node: "col_viewport",
          element: COL,
          data: {},
          elements: [
            {
              node: "viewport_fld",
              element: INPUT,
              data: { name: "viewport", label: "Viewport", format: "text" },
            },
          ],
        },
        {
          node: "col_scroll_depth",
          element: COL,
          data: {},
          elements: [
            {
              node: "scroll_depth_fld",
              element: INPUT,
              data: { name: "scroll_depth", label: "Scroll Depth %", type: "integer", default: 0 },
            },
          ],
        },
      ],
    },
    {
      node: "row_utm",
      element: ROW,
      data: { layout: "[33,33,33]" },
      elements: [
        {
          node: "col_utm_source",
          element: COL,
          data: {},
          elements: [
            {
              node: "utm_source_fld",
              element: INPUT,
              data: { name: "utm_source", label: "UTM Source", format: "text" },
            },
          ],
        },
        {
          node: "col_utm_medium",
          element: COL,
          data: {},
          elements: [
            {
              node: "utm_medium_fld",
              element: INPUT,
              data: { name: "utm_medium", label: "UTM Medium", format: "text" },
            },
          ],
        },
        {
          node: "col_utm_campaign",
          element: COL,
          data: {},
          elements: [
            {
              node: "utm_campaign_fld",
              element: INPUT,
              data: { name: "utm_campaign", label: "UTM Campaign", format: "text" },
            },
          ],
        },
      ],
    },
    {
      node: "row_flags",
      element: ROW,
      data: { layout: "[50,50]" },
      elements: [
        {
          node: "col_is_internal",
          element: COL,
          data: {},
          elements: [
            {
              node: "is_internal_fld",
              element: INPUT,
              data: { name: "is_internal", label: "Is Internal", type: "integer", default: 0 },
            },
          ],
        },
        { node: "col_flags_spacer", element: COL, data: {} },
      ],
    },
    {
      node: "row_input_page_view_site",
      element: ROW,
      data: {},
      elements: [
        {
          node: "col_input_page_view_site",
          element: COL,
          data: {},
          elements: [
            {
              node: "input_page_view_site",
              element: INPUT,
              data: {
                label: "Site",
                name: "site",
                in_list_view: 1,
                searchable: 1,
                description: "Web app (site) that received it — set by the server from the request's domain.",
              },
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
