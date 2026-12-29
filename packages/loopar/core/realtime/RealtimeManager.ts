import { Server } from "socket.io";
import type { Namespace, ServerOptions, Socket } from "socket.io";
import type { Server as SocketEngine } from "@socket.io/bun-engine";
import jwt from "jsonwebtoken";
import type { JwtPayload } from "jsonwebtoken";
import { broadcast, onCluster } from "../cluster/cluster.ts";

export interface RealtimeAttachOptions extends Partial<ServerOptions> {
  /** Legacy pinned tenant id (unused by the tenant-less core). */
  tenantId?: string;
  /** Legacy pinned-tenant secret resolver (fallback). */
  getJwtSecret?: () => string;
  /** Per-namespace secret resolver: each `/{tenant}` signs with its OWN secret. */
  getJwtSecretFor?: (siteName: string) => string | null;
  /** The session cookie's name for a tenant. */
  getTokenNameFor?: (siteName: string) => string | null;
  /** Namespace gate: accept only namespaces of tenants this host serves. */
  isKnownTenant?: (siteName: string) => boolean;
  /** Does that session still count (auth/sign-ins.ts)? */
  isSignedIn?: (siteName: string, user: JwtPayload) => boolean;
  /** Permission check for restricted channels (`debug`, `doc:`): synchronous, false on doubt. */
  canJoin?: (siteName: string, channel: string, userId: string) => boolean;
}

/** What a socket carries after the auth middleware. */
interface SocketData {
  siteName: string;
  userId: string | null;
  user: JwtPayload | null;
}

type RealtimeSocket = Socket<any, any, any, SocketData>;

function parseCookies(rawCookie = ""): Record<string, string> {
  const out: Record<string, string> = {};
  if (!rawCookie) return out;
  for (const part of rawCookie.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const name = part.slice(0, idx).trim();
    const value = part.slice(idx + 1).trim();
    if (!name) continue;
    try { out[name] = decodeURIComponent(value); }
    catch { out[name] = value; }
  }
  return out;
}

class _RealtimeManager {
  declare io: Server | null;
  declare _namespaces: Map<string, Namespace>;
  declare _tenantId: string | null;
  declare _getJwtSecret: RealtimeAttachOptions["getJwtSecret"] | null;
  declare _getJwtSecretFor: RealtimeAttachOptions["getJwtSecretFor"] | null;
  declare _getTokenNameFor: RealtimeAttachOptions["getTokenNameFor"] | null;
  declare _isKnownTenant: RealtimeAttachOptions["isKnownTenant"] | null;
  declare _isSignedIn: RealtimeAttachOptions["isSignedIn"] | null;
  declare _canJoin: RealtimeAttachOptions["canJoin"] | null;

  constructor() {
    onCluster('realtime:emit', ([site, channel, event, payload]) => this.#emitHere(site, channel, event, payload));
    onCluster('realtime:close-session', ([site, id]) => this.#closeSessionHere(site, id));
    onCluster('realtime:broadcast', ([site, event, payload]) => this.#broadcastHere(site, event, payload));
    this.io = null;
    this._namespaces = new Map();
    this._tenantId = null;
    this._getJwtSecret = null;
  }

  /** Attach Socket.IO to the core's engine (Bun WebSockets): one namespace per tenant (`/<tenant>`). */
  attach(engine: SocketEngine, options: RealtimeAttachOptions = {}) {
    if (this.io) return this;

    const { tenantId, getJwtSecret, getJwtSecretFor, getTokenNameFor, isKnownTenant, isSignedIn, canJoin, ...ioOptions } = options;
    this._isSignedIn = typeof isSignedIn === "function" ? isSignedIn : null;
    this._canJoin = typeof canJoin === "function" ? canJoin : null;
    this._tenantId = tenantId || null;
    this._getJwtSecret = typeof getJwtSecret === "function" ? getJwtSecret : null;
    this._getJwtSecretFor = typeof getJwtSecretFor === "function" ? getJwtSecretFor : null;
    this._getTokenNameFor = typeof getTokenNameFor === "function" ? getTokenNameFor : null;
    this._isKnownTenant = typeof isKnownTenant === "function" ? isKnownTenant : null;

    // Path, CORS and transports belong to the engine (server.ts); io keeps the rest.
    this.io = new Server(ioOptions);
    this.io.bind(engine as any);

    const dynamicNs = this.io.of(/^\/[a-zA-Z0-9_-]+$/);

    dynamicNs.use((socket: RealtimeSocket, next) => this._authMiddleware(socket, next));

    dynamicNs.on("connection", (socket: RealtimeSocket) => {
      const siteName = socket.data.siteName;
      if (!this._namespaces.has(siteName)) {
        this._namespaces.set(siteName, socket.nsp);
      }
      this._onConnection(socket, siteName);
    });

    console.log("[Realtime] Socket.IO attached (Bun engine)");
    return this;
  }

  namespace(siteName: string): Namespace | undefined {
    return this._namespaces.get(siteName);
  }

  emit(siteName: string, channel: string, event: string, payload?: unknown) {
    this.#emitHere(siteName, channel, event, payload);
    // Several cores: the browser may be connected to another one.
    broadcast('realtime:emit', [siteName, channel, event, payload]);
  }

  #emitHere(siteName: string, channel: string, event: string, payload?: unknown) {
    // A tenant's namespace is created by its first socket connection: until
    // someone opens it in a browser there is nobody to tell, which is normal.
    this.namespace(siteName)?.to(channel).emit(event, payload);
  }

  /** The session was closed from another place: its open pages know, and hear nothing more. */
  closeSession(siteName: string, id: string) {
    this.#closeSessionHere(siteName, id);
    broadcast('realtime:close-session', [siteName, id]);
  }

  #closeSessionHere(siteName: string, id: string) {
    const room = this.namespace(siteName)?.in(`session:${id}`);
    room?.emit('session:closed');
    room?.disconnectSockets();
  }

  /** Is anyone in `channel` of this tenant? (lets producers skip work nobody watches) */
  hasListeners(siteName: string, channel: string): boolean {
    const ns = this.namespace(siteName);
    return !!ns?.adapter?.rooms?.get(channel)?.size;
  }

  broadcast(siteName: string, event: string, payload?: unknown) {
    this.#broadcastHere(siteName, event, payload);
    broadcast('realtime:broadcast', [siteName, event, payload]);
  }

  #broadcastHere(siteName: string, event: string, payload?: unknown) {
    if (!this.io) return;
    this.namespace(siteName)?.emit(event, payload);
  }

  _authMiddleware(socket: RealtimeSocket, next: (err?: Error) => void) {
    const siteName = socket.nsp.name.slice(1);

    // Accept a namespace only if this host serves that tenant (isKnownTenant
    // consults the registry); legacy pinned mode also accepted its own id.
    const served = this._isKnownTenant?.(siteName) || (this._tenantId && siteName === this._tenantId);
    if (!served) return next(new Error("invalid namespace"));

    socket.data.siteName = siteName;
    socket.data.userId = null;
    socket.data.user = null;

    const cookies = parseCookies(socket.handshake.headers?.cookie);
    // The session cookie is named after the tenant instance's id (a hash of
    // the tenant name), not the namespace: ask the tenant for it.
    const tokenName = this._getTokenNameFor?.(siteName) || `loopar_token_${siteName}`;
    const token = cookies[tokenName];
    // Tokens carry the same id in their `tenant` claim.
    const authId = tokenName.slice("loopar_token_".length);
    // Per-namespace secret wins; legacy pinned resolver is the fallback. No
    // secret (tenant not initialized) → connect as guest (auth rooms denied).
    const secret = this._getJwtSecretFor?.(siteName) ?? this._getJwtSecret?.();

    if (token && secret) {
      try {
        const verified = jwt.verify(token, secret);
        const userData = typeof verified === "object" ? verified : null;
        if (userData && (!userData.tenant || userData.tenant === siteName || userData.tenant === authId) && (!this._isSignedIn || this._isSignedIn(siteName, userData))) {
          socket.data.userId = userData.name || null;
          socket.data.user = userData;
        }
      } catch {
        // Invalid/expired token — connect as guest (userId stays null).
      }
    }

    next();
  }

  _onConnection(socket: RealtimeSocket, siteName: string) {
    const userId = socket.data.userId;
    console.log(`[Realtime] connected  site=${siteName}  socket=${socket.id}  user=${userId ?? "guest"}`);

    if (userId) {
      socket.join(`user:${userId}`);
      // Nobody asks to join it: it is only for being told that the session was closed.
      if (socket.data.user?.sid) socket.join(`session:${socket.data.user.sid}`);
    }

    socket.on("join", (channels: string | string[]) => {
      const list = Array.isArray(channels) ? channels : [channels];
      list.forEach((ch) => {
        if (this._isAllowedChannel(ch, socket)) {
          socket.join(ch);
          console.log(`[Realtime] join  socket=${socket.id}  channel=${ch}`);
        } else {
          console.warn(`[Realtime] join denied  socket=${socket.id}  channel=${ch}  user=${socket.data.userId ?? "guest"}`);
        }
      });
    });

    socket.on("leave", (channels: string | string[]) => {
      const list = Array.isArray(channels) ? channels : [channels];
      list.forEach((ch) => socket.leave(ch));
    });

    socket.on("disconnect", (reason) => {
      console.log(`[Realtime] disconnected  socket=${socket.id}  reason=${reason}`);
    });
  }

  _isAllowedChannel(channel: string, socket: RealtimeSocket): boolean {
    if (channel === "__global__") return true;

    // Restricted channels: an authenticated user the tenant allows (the
    // Debugger streams requests, SQL and logs here — never to everyone).
    if (channel === "debug") {
      if (!socket.data.userId || !this._canJoin) return false;
      try { return !!this._canJoin(socket.data.siteName, channel, socket.data.userId); } catch { return false; }
    }

    if (channel.startsWith("user:")) {
      const targetUserId = channel.slice("user:".length);
      return !!socket.data.userId && targetUserId === socket.data.userId;
    }

    // A record's room (`doc:<Entity>/<name>`): only users who may view that entity.
    if (channel.startsWith("doc:")) {
      if (!socket.data.userId) return false;
      if (!this._canJoin) return true;
      try { return !!this._canJoin(socket.data.siteName, channel, socket.data.userId); } catch { return false; }
    }

    const authedPrefixes = ["list:", "chat:", "site:"];
    if (authedPrefixes.some((p) => channel.startsWith(p))) {
      return !!socket.data.userId;
    }

    return false;
  }
}

export const RealtimeManager = new _RealtimeManager();
