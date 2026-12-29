import { createContext, useContext, useEffect, useRef, useState } from "react";
import { LoopSocket } from "@services/realtime/LoopSocket";

const RealtimeContext = createContext<any>(null);

export function RealtimeProvider({ siteName, children }: Record<string, any>) {
  const [connected, setConnected] = useState(false);
  const socketRef = useRef(null);

  useEffect(() => {
    if (!siteName) return;

    // The socket exists once socket.io-client has loaded (LoopSocket).
    LoopSocket.connect(siteName);
    let socket = null;
    let gone = false;
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    // Signed out from another device: what is open here can't do anything more.
    const onClosed = () => {
      const { pathname, search } = window.location;
      if (/^\/(desk|portal)(\/|$)/.test(pathname)) window.location.href = `/auth/login?closed=1&redirect=${encodeURIComponent(pathname + search)}`;
      else window.location.reload();
    };

    LoopSocket.onReady((s) => {
      if (gone) return;
      socket = s;
      socketRef.current = s;
      s.on("connect", onConnect);
      s.on("disconnect", onDisconnect);
      s.on("session:closed", onClosed);
      setConnected(!!s.connected);
    });

    return () => {
      gone = true;
      socket?.off("connect", onConnect);
      socket?.off("disconnect", onDisconnect);
      socket?.off("session:closed", onClosed);
    };
  }, [siteName]);

  return (
    <RealtimeContext.Provider value={{ connected, socket: socketRef }}>
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtimeContext() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtimeContext must be used inside <RealtimeProvider>");
  return ctx;
}