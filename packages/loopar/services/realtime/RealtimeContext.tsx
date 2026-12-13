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

    LoopSocket.onReady((s) => {
      if (gone) return;
      socket = s;
      socketRef.current = s;
      s.on("connect", onConnect);
      s.on("disconnect", onDisconnect);
      setConnected(!!s.connected);
    });

    return () => {
      gone = true;
      socket?.off("connect", onConnect);
      socket?.off("disconnect", onDisconnect);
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