// The entity's definition. Written by the Loopar designer; Loopar reads it at
// runtime and TypeScript reads it for the entity's field types.
export default defineEntity({
  name: "App Home",
  module: "core",
  icon: "LayoutGrid",
  doc_structure: [
    { node: "ah_links", element: APP_LINKS, data: { show_header: 1 } },
  ],
  __ENTITY__: "Desk Page Builder",
});
