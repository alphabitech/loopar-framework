// Modules Loopar writes at boot (core/loopar/builder.ts) and git ignores:
// on a fresh checkout (CI) they don't exist yet. Where the file is there,
// TypeScript uses it; these declarations are only the fallback.

/** The lucide icons the tenants' documents use, read by name. */
declare module "@app/auto/preloaded-icons" {
  const icons: Record<string, import("react").ComponentType<any>>;
  export = icons;
}
