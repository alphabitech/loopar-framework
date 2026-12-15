'use strict';

import { loopar } from '../loopar.ts';

/*
 * A record that works on behalf of another one (an estimate that writes its
 * customer's quote) can borrow, from its own form, what belongs to that
 * other record. Its model declares, both optional:
 *
 *   async workflowSource() → { entity, name } | null
 *       The record whose workflow the form shows: its state and transitions,
 *       run on that record (workflow-bar.tsx calls `<entity>/transition`).
 *       Only when the record has no workflow of its own.
 *   async printSource()    → { entity, name } | null
 *       The record Print shows instead of this one (the document the
 *       customer receives).
 *
 * Each is read with the user's own permissions on the other record when it
 * acts there; showing it needs nothing more than seeing this one.
 */

type Source = { entity: string; name: string } | null;

async function sourceOf(doc, hook): Promise<Source> {
  if (typeof doc?.[hook] !== 'function') return null;
  try {
    const source = await doc[hook]();
    return source?.entity && source?.name && loopar.getRef(source.entity) ? source : null;
  } catch (e) {
    console.warn(`[linked-records] ${hook} of ${doc.__ENTITY__?.name} ${doc.name}:`, e?.message || e);
    return null;
  }
}

/** The workflow descriptor the record borrows (with the entity it runs on), or null. */
export async function borrowedWorkflow(doc) {
  const source = await sourceOf(doc, 'workflowSource');
  if (!source) return null;
  const record = await loopar.getDocument(source.entity, source.name, null, { ifNotFound: null }).catch(() => null);
  if (!record) return null;
  const meta = await record.__meta__();
  if (!meta?.workflow) return null;
  return { ...meta.workflow, entity: source.entity, name: source.name, doc_structure: meta.Entity?.doc_structure, data: meta.data };
}

/** The document Print shows for the record: the one it names, else itself. */
export async function printDocumentOf(doc) {
  const source = await sourceOf(doc, 'printSource');
  if (!source) return doc;
  return (await loopar.getDocument(source.entity, source.name, null, { ifNotFound: null }).catch(() => null)) || doc;
}
