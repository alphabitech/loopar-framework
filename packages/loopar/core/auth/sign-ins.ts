/**
 * Where each user is signed in: one small file per session, under
 * `sites/<tenant>/sessions/sign-ins/<user>/`. The cookie says who you are;
 * this says it still counts. Without its file a session is over, whatever its
 * cookie says: that is how one is closed from another device.
 *
 * Files and not a table: it is asked in every request and from code that
 * can't wait, every core of the server sees the same at once, and signing in
 * never depends on a table that an update hasn't made yet. The folder is
 * beside the server-side sessions, so backups leave it out too.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loopar } from '../loopar.ts';
import { RealtimeManager } from '../realtime/RealtimeManager.ts';
import { getRequest, getTenant } from '../server/router/request-context.ts';

export interface SignIn {
  id: string;
  /** When it signed in, and when it was last used (to a few minutes). */
  at: number;
  seen: number;
  /** Unused, when it ends. */
  until: number;
  ip: string;
  agent: string;
  remember: boolean;
}

const SAFE_ID = /^[A-Za-z0-9_-]{16,64}$/;
/** A user signed in in more places than this: the one unused for longest goes. */
const MOST = 50;
/** How often it is noted that it is being used. */
const NOTED_MS = 5 * 60_000;

/** The user's name may have any character. */
const folderOf = (user: string) => path.join(loopar.tenantPath, 'sessions', 'sign-ins', crypto.createHash('sha256').update(user).digest('hex').slice(0, 32));
const fileOf = (user: string, id: string) => path.join(folderOf(user), `${id}.json`);

/** The sessions of a user that still count, the last used first. The ones that ended are taken out. */
export function signIns(user: string): SignIn[] {
  let files: string[] = [];
  try { files = fs.readdirSync(folderOf(user)).filter((f) => f.endsWith('.json')); } catch { return []; }
  const out: SignIn[] = [];
  for (const f of files) {
    const id = f.slice(0, -5), file = fileOf(user, id);
    try {
      const it = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (it.until < Date.now()) { fs.rmSync(file, { force: true }); continue; }
      out.push({ ...it, id, seen: Math.max(it.at, Math.round(fs.statSync(file).mtimeMs)) });
    } catch { /* closed right now */ }
  }
  return out.sort((a, b) => b.seen - a.seen);
}

/** A new one, of the request that signs in. */
export function openSignIn(user: string, { until, remember }: { until: number; remember: boolean }): string {
  const req = getRequest(), id = crypto.randomBytes(18).toString('base64url');
  const before = signIns(user);
  if (before.length >= MOST) closeSignIns(user, before.slice(MOST - 1).map((s) => s.id));
  fs.mkdirSync(folderOf(user), { recursive: true, mode: 0o700 });
  fs.writeFileSync(fileOf(user, id), JSON.stringify({ at: Date.now(), until, remember, ip: String(req?.ip || ''), agent: String(req?.headers?.['user-agent'] || '').slice(0, 300) }), { mode: 0o600 });
  return id;
}

/** Does it still count? Asked in every request: it only looks at its file. */
export function isSignedIn(user: string, id: unknown): boolean {
  if (typeof id !== 'string' || !SAFE_ID.test(id)) return false;
  const file = fileOf(user, id);
  try {
    if (Date.now() - fs.statSync(file).mtimeMs > NOTED_MS) fs.utimesSync(file, new Date(), new Date());
    return true;
  } catch { return false; }
}

/** Its cookie was made again: it lasts from now. */
export function keepSignIn(user: string, id: string, until: number) {
  const file = fileOf(user, id);
  try {
    const next = JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), until });
    // Closed meanwhile, `r+` doesn't make it again.
    fs.writeFileSync(file, next, { flag: 'r+' });
  } catch { /* closed */ }
}

/** Close those, and tell their open pages (`quiet`: who closes it is that page). */
export function closeSignIns(user: string, ids: string[], { quiet = false } = {}): number {
  let closed = 0;
  const site = getTenant()?.name;
  for (const id of ids) {
    if (!SAFE_ID.test(id) || !fs.existsSync(fileOf(user, id))) continue;
    fs.rmSync(fileOf(user, id), { force: true });
    closed++;
    if (site && !quiet) RealtimeManager.closeSession(site, id);
  }
  return closed;
}

/** All of a user's, but the ones that are kept: another password, an account that is disabled. */
export const closeAllSignIns = (user: string, keep: (string | null | undefined)[] = []) => closeSignIns(user, signIns(user).map((s) => s.id).filter((id) => !keep.includes(id)));

const BROWSERS: [RegExp, string][] = [[/\bEdgi?A?(OS)?\//, 'Edge'], [/\bOPR\/|\bOPiOS\//, 'Opera'], [/\bSamsungBrowser\//, 'Samsung Internet'], [/\bFirefox\/|\bFxiOS\//, 'Firefox'], [/\bChrome\/|\bCriOS\//, 'Chrome'], [/\bSafari\//, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/CrOS/, 'ChromeOS'], [/Windows/, 'Windows'], [/Macintosh|Mac OS X/, 'Mac'], [/Linux/, 'Linux']];
/** What a browser says of itself, as people call it. */
export const deviceOf = (agent: string) => ({
  browser: BROWSERS.find(([is]) => is.test(agent))?.[1] ?? '',
  system: SYSTEMS.find(([is]) => is.test(agent))?.[1] ?? '',
  phone: /iPhone|Android.*Mobile/.test(agent),
});
