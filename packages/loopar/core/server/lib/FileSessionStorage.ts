import fs from 'fs/promises';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';

export interface FileSessionStoreOptions {
  /** Folder of the session files. */
  path?: string;
  /** Seconds between sweeps of expired files; -1 never sweeps. */
  reapInterval?: number;
}

/** What a session file holds: the session's keys plus its expiry. */
export interface StoredSession {
  [key: string]: unknown;
  cookie?: { expires?: string | Date };
}

/** Session ids are random url-safe strings; anything else never touches the disk. */
const SAFE_SID = /^[A-Za-z0-9_-]{16,128}$/;

/** Sessions as one JSON file each, under the tenant's folder. */
export class FileSessionStore {
  readonly sessionsDir: string;
  readonly reapTimer: ReturnType<typeof setInterval> | undefined;

  constructor(options: FileSessionStoreOptions = {}) {
    this.sessionsDir = options.path || './sessions';
    if (!existsSync(this.sessionsDir)) mkdirSync(this.sessionsDir, { recursive: true });
    if (options.reapInterval !== -1) {
      this.reapTimer = setInterval(() => this.reap(), (options.reapInterval || 3600) * 1000);
      this.reapTimer.unref?.();
    }
  }

  #file(sid: string) {
    return path.join(this.sessionsDir, `${sid}.json`);
  }

  /** The session, or null when missing or expired. */
  async get(sid: string): Promise<StoredSession | null> {
    if (!SAFE_SID.test(sid)) return null;
    try {
      const session: StoredSession = JSON.parse(await fs.readFile(this.#file(sid), 'utf8'));
      const expires = session.cookie?.expires ? new Date(session.cookie.expires) : null;
      if (expires && expires < new Date()) {
        await this.destroy(sid);
        return null;
      }
      return session;
    } catch {
      return null;
    }
  }

  async set(sid: string, session: StoredSession): Promise<void> {
    if (!SAFE_SID.test(sid)) return;
    await fs.writeFile(this.#file(sid), JSON.stringify(session), 'utf8');
  }

  async destroy(sid: string): Promise<void> {
    if (!SAFE_SID.test(sid)) return;
    await fs.unlink(this.#file(sid)).catch((err) => {
      if (err?.code !== 'ENOENT') throw err;
    });
  }

  /** Delete the expired session files. */
  async reap() {
    try {
      const now = new Date();
      for (const file of await fs.readdir(this.sessionsDir)) {
        if (!file.endsWith('.json')) continue;
        try {
          const filePath = path.join(this.sessionsDir, file);
          const session: StoredSession = JSON.parse(await fs.readFile(filePath, 'utf8'));
          if (session.cookie?.expires && new Date(session.cookie.expires) < now) await fs.unlink(filePath);
        } catch { /* a file being written or already gone */ }
      }
    } catch (err) {
      console.error('[session] cleaning sessions failed:', err);
    }
  }

  close() {
    if (this.reapTimer) clearInterval(this.reapTimer);
  }
}
