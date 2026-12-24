'use strict';

/**
 * What changed in a workspace's apps, when, and who did it: installs, updates,
 * uninstalls and restores. The workspace sees it (App Manager), whoever did
 * it — its own user, or an operator from the control plane (`via`).
 *
 * One JSON line per change in sites/<tenant>/history/apps.jsonl: outside the
 * database, so a restore doesn't erase what happened after the backup.
 */

import fs from 'node:fs';
import path from 'pathe';
import { loopar } from '../loopar.ts';
import { getContext } from '../server/router/request-context.ts';

export interface AppChange {
  at: string;
  action: 'install' | 'update' | 'uninstall' | 'restore';
  app: string | null;
  from: string | null;
  to: string | null;
  /** Who did it; null: the server itself (setup, a terminal command). */
  user: string | null;
  /** The control plane it was done from; null: the workspace's own desk. */
  via: string | null;
  note?: string;
}

const KEEP = 500;
const fileOf = (tenant: string) => path.join(process.cwd(), 'sites', tenant, 'history', 'apps.jsonl');

const linesOf = (file: string) => {
  try { return fs.readFileSync(file, 'utf8').split('\n').filter(Boolean); } catch { return []; }
};

/** Who acts on this workspace now. */
export function currentActor(): { user: string | null; via: string | null } {
  const operator = getContext()?.operator;
  if (operator) return { user: operator.user, via: operator.tenant };
  let user = null;
  try { user = loopar.auth.user() || null; } catch { /* no session */ }
  return { user, via: null };
}

/** Never fails its caller: the change itself already happened. */
export function recordAppChange(change: Partial<AppChange> & Pick<AppChange, 'action'>, tenant = loopar.tenantId) {
  try {
    const file = fileOf(tenant);
    const entry: AppChange = { at: new Date().toISOString(), app: null, from: null, to: null, ...currentActor(), ...change };
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
    const lines = linesOf(file);
    if (lines.length > KEEP * 1.2) {
      fs.writeFileSync(`${file}.tmp`, `${lines.slice(-KEEP).join('\n')}\n`);
      fs.renameSync(`${file}.tmp`, file);
    }
  } catch (e) {
    console.warn(`[apps] the change of ${change.app || tenant} was not written to its history:`, e?.message || e);
  }
}

/** The latest changes, newest first. */
export function readAppHistory(tenant = loopar.tenantId, limit = 50): AppChange[] {
  return linesOf(fileOf(tenant)).slice(-limit).reverse()
    .flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
}
