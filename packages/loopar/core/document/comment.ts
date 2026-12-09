'use strict';

import { Helpers, coerceDocStatus, DOC_STATUS } from "../../index.ts";

const COMMENT_TABLE = "Comment";

/**
 * Comments written with `notify: false` (a record's own activity notes: "X
 * joined the meeting", "the meeting ended"): they stay in its history but
 * tell nobody. Read once by the notifications hook (global/notifications.ts).
 */
const quiet = new Set();
export const takeQuietComment = (name) => quiet.delete(name);

/**
 * Insert a comment into the unified `Comment` table.
 *
 * Threading is via `parent` (null = root). The target is polymorphic:
 * (document, documentName) can point at ANY entity record — including a
 * "Document History" audit row, which is how an audit event gets commented
 * without polluting the (immutable) audit log itself.
 *
 * `notify: false`: an activity note of the record, kept in its history
 * without notifying its owner (see takeQuietComment).
 *
 * @returns {Promise<string|null>} the new comment's name, or null if invalid.
 */
/**
 * Add a comment to a record. Returns its name, or null when something required is missing.
 * @param {object} loopar
 * @param {{ document: string, documentName: string, comment: string, parent?: string|null, status?: number|string,
 *   guest_name?: string|null, guest_email?: string|null, notify?: boolean }} options
 * @returns {Promise<string|null>}
 */
export async function addComment(loopar: any, {
  document,
  documentName,
  comment,
  parent = null,
  status,
  guest_name = null,
  guest_email = null,
  notify = true,
}: {
  document: string;
  documentName: string;
  comment: string;
  parent?: string | null;
  status?: number | string;
  guest_name?: string | null;
  guest_email?: string | null;
  notify?: boolean;
} = {} as { document: string; documentName: string; comment: string }) {
  if (!comment || !documentName || !document) return null;

  const name = Helpers.randomString(15);
  if (!notify) quiet.add(name);
  await loopar.db.insertRow(COMMENT_TABLE, {
    name,
    document,
    document_name: documentName,
    parent: parent || null,
    // A named guest is the author (a customer acting through a link), whoever's session it runs in.
    user: guest_name ? null : (loopar.currentUser?.name ?? null),
    guest_name,
    guest_email,
    comment,
    status: coerceDocStatus(status),
    created_at: new Date().toISOString(),
  }).finally(() => {
    // The hook ran (or never will): nothing to remember.
    setTimeout(() => quiet.delete(name), 60_000);
  });

  return name;
}

export function setupComments(loopar) {
  const comments = {
    add: (opts: Parameters<typeof addComment>[1]) => addComment(loopar, opts),
    STATUS: DOC_STATUS,
  };
  loopar.comments = comments;
  return comments;
}
