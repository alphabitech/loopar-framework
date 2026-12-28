import { useLocation } from "react-router";
import { __ } from "@global/i18n";

/**
 * What a conversation is about, and what is on the screen, in the same terms:
 * the conversations go in groups by it. The server gives a new conversation
 * its own (aboutOf in ai/conversations.ts): the two say the same.
 */
export interface Subject { type: string; name: string }

const NAMED: Record<string, string> = { app: "App", module: "Module", "data report": "Data Report" };
const DESIGNED: Record<string, string> = { entity: "Entity", "page builder": "Page Builder" };

/** Of a record, what it is, not which; null: nothing in particular, like the desk's home or a list of entities. */
export function useSubject(): Subject | null {
  const { pathname, search } = useLocation();
  const [, document = "", action = ""] = /^\/desk\/([^/]+)(?:\/([^/]+))?/i.exec(decodeURIComponent(pathname)) ?? [];
  const record = /^(update|view)$/i.test(action) ? new URLSearchParams(search).get("name") : null;
  const which = document.toLowerCase();
  if (!document) return null;
  if (NAMED[which] || DESIGNED[which]) return record ? { type: NAMED[which] || DESIGNED[which], name: record } : null;
  return { type: "Entity", name: document };
}

/** The page of a module goes by its name alone (/desk/billing): from here it can't be told from an entity. */
export const keyOf = (s: Subject | null) => (s ? `${s.type === "Module" ? "" : NAMED[s.type.toLowerCase()] || ""}:${s.name.toLowerCase()}` : null);
export const labelOf = (s: Subject) => (NAMED[s.type.toLowerCase()] ? `${__(s.type)} · ${s.name}` : __(s.name));
