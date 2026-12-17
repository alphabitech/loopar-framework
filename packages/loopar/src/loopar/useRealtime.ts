import { LoopSocket } from "@services/realtime/LoopSocket";
import { createEffect } from "solid-js";

type MaybeAccessor<T> = T | (() => T);
const read = <T,>(v: MaybeAccessor<T>): T => (typeof v === "function" ? (v as () => T)() : v);

/**
 * Subscribes to a realtime event while the calling component lives. `event`
 * is `room:action` or a bare action (room `__global__`), a value or an
 * accessor (a different event re-subscribes). The handler is called with the
 * payload; `ignoreSelf` drops the events this user caused.
 */
export function useRealtime(event?: MaybeAccessor<string | null | undefined>, handler?: (payload?: any) => void, { ignoreSelf = false }: Record<string, any> = {}) {
  if (!handler) return;

  createEffect(
    () => read(event),
    (name) => {
      if (!name) return;

      // The action is after the LAST colon: rooms may hold one (`user:x`, `doc:Quote/Q-1`).
      const at = name.lastIndexOf(":");
      const [room, action] = at > 0 ? [name.slice(0, at), name.slice(at + 1)] : ["__global__", name];

      let socket = null;
      let released = false;

      const listener = (payload?) => {
        if (ignoreSelf && payload?.user === window.__user__) return;
        handler(payload);
      };

      LoopSocket.onReady((s) => {
        if (released) return;
        socket = s;
        LoopSocket.join(room);
        s.on(action, listener);
      });

      return () => {
        released = true;
        if (socket) {
          socket.off(action, listener);
          LoopSocket.leave(room);
        }
      };
    },
  );
}
