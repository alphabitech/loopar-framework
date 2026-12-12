import type { HttpRequest } from './request.ts';
import type { HttpResponse } from './response.ts';

export type Next = (err?: unknown) => void;
export type Handler = (req: HttpRequest, res: HttpResponse, next: Next) => unknown;
export type ErrorHandler = (err: unknown, req: HttpRequest, res: HttpResponse, next: Next) => unknown;
type AnyHandler = Handler | ErrorHandler;

interface Layer {
  /** Lowercase path: a mount prefix (use) or the exact route (get). */
  path: string | null;
  /** Exact match (routes) instead of a prefix (mounts). */
  exact: boolean;
  method: string | null;
  fn: AnyHandler;
}

/**
 * The request pipeline: handlers run in order, each passes on with next()
 * or answers. next(err) skips to the error handlers (four arguments). A
 * handler that returns a rejected promise is the same as next(err).
 * Mounted handlers (`use('/prefix', fn)`) see the url without the prefix.
 */
export class HttpApp {
  #layers: Layer[] = [];

  use(...args: Array<string | AnyHandler | AnyHandler[]>) {
    const path = typeof args[0] === 'string' ? (args.shift() as string) : null;
    const prefix = path && path !== '/' ? path.replace(/\/+$/, '').toLowerCase() : null;
    for (const fn of (args as Array<AnyHandler | AnyHandler[]>).flat()) {
      this.#layers.push({ path: prefix, exact: false, method: null, fn });
    }
    return this;
  }

  /** A GET (and HEAD) route on an exact path. */
  get(path: string, ...fns: Handler[]) {
    for (const fn of fns) this.#layers.push({ path: path.toLowerCase(), exact: true, method: 'GET', fn });
    return this;
  }

  /** Run the pipeline; resolves when every handler had its turn (the response may come later). */
  handle(req: HttpRequest, res: HttpResponse, final: (err: unknown, req: HttpRequest, res: HttpResponse) => void = defaultFinal) {
    const layers = this.#layers;
    let index = 0;

    const next: Next = (err) => {
      while (index < layers.length) {
        const layer = layers[index++];
        if (layer.method && req.method !== layer.method && !(layer.method === 'GET' && req.method === 'HEAD')) continue;

        const isErrorHandler = layer.fn.length === 4;
        if (err !== undefined && err !== null ? !isErrorHandler : isErrorHandler) continue;

        let restore: (() => void) | null = null;
        if (layer.path) {
          const path = req.path.toLowerCase();
          if (layer.exact) {
            if (path !== layer.path && path !== `${layer.path}/`) continue;
          } else {
            if (path !== layer.path && !path.startsWith(`${layer.path}/`)) continue;
            const url = req.url;
            const baseUrl = req.baseUrl;
            req.baseUrl = baseUrl + req.path.slice(0, layer.path.length);
            const rest = url.slice(layer.path.length);
            req.url = rest.startsWith('/') ? rest : `/${rest}`;
            let restored = false;
            restore = () => {
              if (restored) return;
              restored = true;
              req.url = url;
              req.baseUrl = baseUrl;
            };
          }
        }

        const pass: Next = restore ? (e) => { restore!(); next(e); } : next;
        try {
          const result = isErrorHandler
            ? (layer.fn as ErrorHandler)(err, req, res, pass)
            : (layer.fn as Handler)(req, res, pass);
          if (result && typeof (result as Promise<unknown>).then === 'function') {
            (result as Promise<unknown>).then(undefined, (e) => pass(e ?? new Error('Handler rejected')));
          }
        } catch (e) {
          pass(e);
        }
        return;
      }
      final(err, req, res);
    };

    next();
  }
}

/** Nothing answered: 404, or 500 for an error no handler took. */
function defaultFinal(err: unknown, req: HttpRequest, res: HttpResponse) {
  if (res.headersSent) return;
  if (err) {
    console.error(`[http] unhandled error on ${req.method} ${req.originalUrl}:`, err);
    const status = Number((err as { status?: number }).status) || 500;
    res.status(status >= 400 && status < 600 ? status : 500).set('Content-Type', 'text/plain').send('Internal Server Error');
    return;
  }
  res.status(404).set('Content-Type', 'text/plain').send(`Cannot ${req.method} ${req.path}`);
}
