// Modules Loopar writes at boot (core/loopar/builder.ts) and git ignores:
// on a fresh checkout (CI) they don't exist yet. Where the file is there,
// TypeScript uses it; these declarations are only the fallback.

/** The lucide icons the tenants' documents use, read by name. */

declare module "virtual:loopar-apps" {
  /** View file name (`<entity>-<kind>`) → app that ships it. */
  export const views: Record<string, string>;
  /** Element file name → app that ships it. */
  export const elements: Record<string, string>;
  /** Per app: its view and element import maps (globs keyed by path). */
  export const load: Record<string, () => Promise<{ views: Record<string, () => Promise<any>>; elements: Record<string, () => Promise<any>> }>>;
  const apps: { views: typeof views; elements: typeof elements; load: typeof load };
  export default apps;
}
