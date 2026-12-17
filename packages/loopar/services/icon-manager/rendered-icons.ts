import { createContext } from "solid-js";

/**
 * Names of the icons a server render drew (entry-server provides the Set).
 * They travel to the client as __META__.__ICONS__ with their SVG, and the
 * icon manager has them cached before hydration: no icon bundle on the first
 * load, and the hydration draws exactly what the server did.
 */
export const RenderedIcons = createContext<Set<string> | null>(null);
