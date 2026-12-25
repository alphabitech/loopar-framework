import { CREATED_BY_COLUMN } from "../global/audit.ts";

/**
 * A record as a public page gets it (collection, collection_view): its tags
 * as a list and without the username that created it, which visitors have no
 * reason to see.
 */
export function publicRecord(row) {
  if (!row || typeof row !== "object") return row;
  const { [CREATED_BY_COLUMN]: _createdBy, ...record } = row;
  if (typeof record.tags === "string") {
    record.tags = record.tags.split(",").map(s => s.trim()).filter(Boolean);
  }
  return record;
}
