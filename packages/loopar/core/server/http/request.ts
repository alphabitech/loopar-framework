import querystring from 'node:querystring';
import { parseCookies } from './cookies.ts';

/** A file of a multipart request (the shape the upload code reads). */
export interface UploadedFile {
  fieldname: string;
  originalname: string;
  encoding: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** A url split as the router reads it (`url.parse` shape). */
export interface ParsedUrl {
  pathname: string;
  search: string | null;
  query: string | null;
  path: string;
  href: string;
}

/** Split a request url (path + search) into its parts. */
export function parsePath(url: string): ParsedUrl {
  const q = url.indexOf('?');
  const pathname = q === -1 ? url : url.slice(0, q);
  const query = q === -1 ? null : url.slice(q + 1);
  return { pathname: pathname || '/', search: query === null ? null : `?${query}`, query, path: url, href: url };
}

/** Loopback hops are trusted proxies (a local proxy → core): only they may set X-Forwarded-*. */
const isLoopback = (address: string) =>
  address === '::1' || address.startsWith('127.') || address.startsWith('::ffff:127.');

const firstValue = (header: string | undefined) => (header || '').split(',')[0].trim();

/**
 * An HTTP request: Bun's Request, read the way the router and controllers
 * expect (headers as a plain object, parsed query and cookies, the client
 * address behind a loopback proxy). Loopar's pipeline hangs its own state
 * on it (__WORKSPACE_NAME__, __params__…).
 */
export class HttpRequest {
  /** Bun's request (body, signal). */
  readonly raw: Request;
  readonly method: string;
  /** Path + search; middleware may rewrite it (language prefix, mounts). */
  url: string;
  /** The url as the client asked for it. */
  readonly originalUrl: string;
  /** Path a mounted handler is mounted at. */
  baseUrl = '';
  /** Header name (lowercase) → value. */
  readonly headers: Record<string, string>;
  readonly query: Record<string, any>;
  readonly cookies: Record<string, string>;
  /** Parsed body: JSON, urlencoded or multipart fields. Undefined when there is none. */
  body: any = undefined;
  /** The raw JSON body (webhooks verify signatures over it). */
  declare rawBody?: Buffer;
  /** Files of a multipart request. */
  declare files?: UploadedFile[];
  /** The tenant's session (core/server/http/session.ts). */
  declare session?: Record<string, any> & { destroy?(callback?: (err?: unknown) => void): void };
  /** The connection's peer, as node:http names it. */
  readonly socket: { remoteAddress: string };
  readonly ip: string;
  readonly protocol: 'http' | 'https';
  readonly secure: boolean;
  readonly hostname: string;
  readonly xhr: boolean;

  // Loopar's pipeline state. Declared only: code checks them with `in`
  // (Auth.user's memo), so they must not exist until set.
  /** Workspace of the request: desk, web, auth, api, portal… */
  declare __WORKSPACE_NAME__?: string;
  /** The workspace's render payload (set by the workspace middleware). */
  declare __WORKSPACE__?: any;
  /** 'rpc' for workspace-less /{Document}/{action} calls. */
  declare __ROUTE_MODE__?: string;
  declare __LANGUAGE__?: string;
  /** Route params (document, action, name…) built by the router. */
  declare __params__?: Record<string, any>;
  declare __IS_AJAX__?: boolean;
  /** The request's WorkspaceController. */
  declare __APP__?: any;
  /** The controller running the request's action. */
  declare __CONTROLLER__?: any;
  /** Memo of the signed-in user's name for this request. */
  declare __authUserName__?: string | null;
  /** The Debugger's entry for this request (core/debug/collector.ts), when debugging is on. */
  declare __DEBUG__?: any;
  declare isAssetUrl?: boolean;

  #parsed: ParsedUrl | null = null;

  constructor(request: Request, remoteAddress = '') {
    this.raw = request;
    this.method = request.method;
    const target = new URL(request.url);
    this.url = this.originalUrl = target.pathname + target.search;

    const headers: Record<string, string> = {};
    request.headers.forEach((value, name) => { headers[name] = value; });
    this.headers = headers;

    this.query = target.search.length > 1 ? { ...querystring.parse(target.search.slice(1)) } : {};
    this.cookies = parseCookies(headers.cookie);
    this.socket = { remoteAddress };

    // Behind a loopback proxy the client is the first address X-Forwarded-For
    // names that isn't another loopback hop; a direct client can't spoof it.
    const trusted = isLoopback(remoteAddress);
    let ip = remoteAddress;
    if (trusted && headers['x-forwarded-for']) {
      const hops = headers['x-forwarded-for'].split(',').map((h) => h.trim()).filter(Boolean).reverse();
      for (const hop of hops) {
        ip = hop;
        if (!isLoopback(hop)) break;
      }
    }
    this.ip = ip;
    // Behind a loopback proxy, what it says; served directly (the edge's
    // :443, core/edge), the connection's own scheme.
    const forwardedProto = trusted ? firstValue(headers['x-forwarded-proto']) : '';
    this.protocol = forwardedProto
      ? (forwardedProto === 'https' ? 'https' : 'http')
      : (target.protocol === 'https:' ? 'https' : 'http');
    this.secure = this.protocol === 'https';
    const host = (trusted && firstValue(headers['x-forwarded-host'])) || headers.host || '';
    this.hostname = host.startsWith('[') ? host.slice(0, host.indexOf(']') + 1) : host.split(':')[0];
    this.xhr = (headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
  }

  /** The current url, split (follows rewrites of `url`). */
  get _parsedUrl(): ParsedUrl {
    if (!this.#parsed || this.#parsed.href !== this.url) this.#parsed = parsePath(this.url);
    return this.#parsed;
  }

  set _parsedUrl(parsed: ParsedUrl) {
    this.#parsed = parsed;
  }

  /** Pathname of the current url. */
  get path(): string {
    return this._parsedUrl.pathname;
  }

  /** A request header (case-insensitive; Referer/Referrer are the same). */
  get(name: string): string | undefined {
    const key = name.toLowerCase();
    if (key === 'referer' || key === 'referrer') return this.headers.referer ?? this.headers.referrer;
    return this.headers[key];
  }
}
