/**
 * What changed since the last full build (config/build-pending.json, per server).
 *
 * Code that reaches the apps folder (a pull, a version switch, an app's
 * libraries or its removal) is not built on the spot: the App Manager records
 * it here and asks for one build. The build itself clears it — its last step
 * (bin/build/activate.ts) drops every entry recorded before the build started —
 * so a build run from the console, the TUI or the App Manager all count. It
 * can't be left to the core that queued the build: activating restarts that
 * core, which never sees its child exit.
 */
import fs from 'fs';
import path from 'path';

export interface BuildPendingEntry { app: string; reason: string; at: number }

export const buildPendingFile = (root: string) => path.join(root, 'config', 'build-pending.json');

/** [{ app, reason, at }], oldest first. */
export function readBuildPending(root: string): BuildPendingEntry[] {
  try {
    const data = JSON.parse(fs.readFileSync(buildPendingFile(root), 'utf8'));
    return Array.isArray(data?.entries) ? data.entries : [];
  } catch {
    return [];
  }
}

function writeBuildPending(root: string, entries: BuildPendingEntry[]) {
  const file = buildPendingFile(root);
  if (!entries.length) {
    try { fs.unlinkSync(file); } catch {}
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ entries }, null, 2), 'utf8');
}

/** Record that `app`'s code changed and the server needs a full build. */
export function addBuildPending(root: string, app: string, reason: string) {
  const entries = readBuildPending(root).filter((e) => e.app !== app);
  entries.push({ app, reason, at: Date.now() });
  writeBuildPending(root, entries);
}

/** A full build that started at `since` (ms) is live: what was recorded before it is built. */
export function clearBuildPending(root: string, since: number) {
  const entries = readBuildPending(root);
  const left = entries.filter((e) => e.at > since);
  if (left.length !== entries.length) writeBuildPending(root, left);
}
