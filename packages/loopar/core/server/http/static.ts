import { stat } from 'node:fs/promises';
import path from 'pathe';
import type { Handler } from './app.ts';
import type { FileOptions } from './response.ts';

export interface StaticOptions extends FileOptions {
  /** Called before the file is sent (extra headers by path). */
  setHeaders?: (res: Parameters<Handler>[1], filePath: string) => void;
}

/**
 * Files under `root` for GET/HEAD, by the request path (mounted handlers see
 * the path below their mount). Dotfiles, paths escaping the root and
 * directories pass on to the next handler.
 */
export function serveStatic(root: string, options: StaticOptions = {}): Handler {
  const base = path.resolve(root);
  return async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let relative: string;
    try { relative = decodeURIComponent(req.path); } catch { return next(); }
    if (relative.includes('\0') || relative.split('/').some((s) => s.startsWith('.'))) return next();

    const filePath = path.join(base, relative);
    if (!filePath.startsWith(`${base}/`)) return next();
    const info = await stat(filePath).catch(() => null);
    if (!info?.isFile()) return next();

    options.setHeaders?.(res, filePath);
    res.serveFile(filePath, info, options);
  };
}
