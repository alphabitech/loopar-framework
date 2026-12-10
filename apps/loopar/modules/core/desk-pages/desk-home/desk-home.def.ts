// The entity's definition. Written by the Loopar designer; Loopar reads it at
// runtime and TypeScript reads it for the entity's field types.
export default defineEntity({
  name: "Desk Home",
  module: "core",
  icon: "House",
  is_home: 1,
  doc_structure: [
    { node: "dh_greeting", element: DESK_GREETING, data: { label: "" } },
    { node: "dh_stats", element: SYSTEM_STATS, data: {} },
    { node: "dh_links", element: APP_LINKS, data: { label: "Go to" } },
    {
      node: "dh_grid",
      element: DIV,
      data: { class: "flex flex-wrap items-start gap-4 space-y-0" },
      elements: [
        {
          node: "dh_setup",
          element: SETUP_CHECKLIST,
          data: { label: "Finish setting up", class: "min-w-72 flex-[3_1_0%]" },
        },
        {
          node: "dh_recent",
          element: RECENT_DOCUMENTS,
          data: { label: "Continue where you left off", limit: 6, class: "min-w-72 flex-[2_1_0%]" },
        },
      ],
    },
    { node: "dh_activity", element: ACTIVITY_FEED, data: { label: "Team activity", limit: 8 } },
  ],
  __ENTITY__: "Desk Page Builder",
});
