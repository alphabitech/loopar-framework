/**
 * Longest description that still reads as a name ("Primstone Workforce
 * Logistics"); a longer one is a sentence about the app, not what to call it.
 */
const NAME_LENGTH = 32;

/**
 * What the desk calls an app, everywhere it is named (launcher, top-bar chip,
 * trail, App Home): its description when it is short enough to be a name, else
 * its technical name, humanized ("my_app" → "My app").
 */
export const appLabel = (app?: { name?: string; description?: string } | null) => {
  const description = String(app?.description || "").trim();
  if (description && description.length <= NAME_LENGTH) return description;
  const name = String(app?.name || "").replace(/[-_]+/g, " ").trim();
  return name.charAt(0).toUpperCase() + name.slice(1);
};
