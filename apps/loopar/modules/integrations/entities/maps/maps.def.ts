// The entity's definition, written by the Loopar designer. Loopar runs the
// definition below; what comes before it is types only.
import type Maps from "./maps.ts";

declare global { interface LooparDocuments { "Maps": Maps } }

export default defineEntity({
  name: "Maps",
  module: "Integrations",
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
  doc_structure: [
    {
      node: "mp_name_container",
      element: ROW,
      data: { name: "name_and_status_container", layout: "[50,50]" },
    },
    {
      node: "mp_name",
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
      node: "mp_panel_map",
      element: PANEL,
      data: { name: "panel_map", label: "Map" },
      elements: [
        {
          node: "mp_row_map",
          element: ROW,
          data: { name: "row_map", layout: "[50,50]" },
          elements: [
            {
              node: "mp_col_map_a",
              element: COL,
              data: { name: "col_map_a" },
              elements: [
                {
                  node: "mp_style",
                  element: INPUT,
                  data: {
                    label: "Map style",
                    name: "map_style",
                    type: "text",
                    description: "URL of a MapLibre style (vector tiles). Empty: OpenFreeMap's \"liberty\", free and without a key. A provider that needs a key carries it in this URL.",
                  },
                },
              ],
            },
            {
              node: "mp_col_map_b",
              element: COL,
              data: { name: "col_map_b" },
              elements: [
                {
                  node: "mp_style_dark",
                  element: INPUT,
                  data: {
                    label: "Map style (dark theme)",
                    name: "map_style_dark",
                    type: "text",
                    description: "Style shown while the dark theme is on. Empty: OpenFreeMap's \"dark\" with the default map, or your own style in both themes.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
    {
      node: "mp_panel_geo",
      element: PANEL,
      data: { name: "panel_geocoder", label: "Address lookup" },
      elements: [
        {
          node: "mp_row_geo",
          element: ROW,
          data: { name: "row_geocoder", layout: "[50,50]" },
          elements: [
            {
              node: "mp_col_geo_a",
              element: COL,
              data: { name: "col_geocoder_a" },
              elements: [
                {
                  node: "mp_geo_url",
                  element: INPUT,
                  data: {
                    label: "Geocoder URL",
                    name: "geocoder_url",
                    type: "text",
                    description: "Search endpoint of a Nominatim-compatible geocoder (it answers ?q=<address>&format=json with lat / lon), yours or a hosted one. Empty: addresses are not looked up and the point of a record is placed by hand. The public nominatim.openstreetmap.org has a strict usage policy (https://operations.osmfoundation.org/policies/nominatim/): read it before pointing here.",
                  },
                },
                {
                  node: "mp_geo_contact",
                  element: INPUT,
                  data: {
                    label: "Contact email",
                    name: "geocoder_contact",
                    type: "text",
                    description: "Sent with each lookup so the geocoder's operator can reach whoever runs this site.",
                  },
                },
              ],
            },
            {
              node: "mp_col_geo_b",
              element: COL,
              data: { name: "col_geocoder_b" },
              elements: [
                {
                  node: "mp_geo_key",
                  element: PASSWORD,
                  data: {
                    label: "Geocoder key",
                    name: "geocoder_key",
                    description: "API key of the geocoder, when it asks for one (sent as ?key=). Never sent to the browser.",
                  },
                },
              ],
            },
          ],
        },
      ],
    },
  ],
  resources: [],
  __ENTITY__: "Entity",
});
