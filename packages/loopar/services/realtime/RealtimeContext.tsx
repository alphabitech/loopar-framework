import { createContext, createSignal, onSettled, useContext, type Accessor } from "solid-js";
import type { JSX } from "@solidjs/web";
import { LoopSocket } from "@services/realtime/LoopSocket";

interface RealtimeApi {
  connected: Accessor<boolean>;
  /** The socket once socket.io-client has loaded (LoopSocket), else null. */
  socket: () => any;
}

const RealtimeContext = createContext<RealtimeApi | null>(null);

export function RealtimeProvider(props: { siteName?: string; children?: JSX.Element }) {
  const [connected, setConnected] = createSignal(false);
  let socket: any = null;

  onSettled(() => {
    const siteName = props.siteName;
    if (!siteName) return;

    LoopSocket.connect(siteName);
    let gone = false;
    const onConnect = () => setConnected(true);
    const onDisconnect = () => setConnected(false);

    LoopSocket.onReady((s) => {
      if (gone) return;
      socket = s;
      s.on("connect", onConnect);
      s.on("disconnect", onDisconnect);
      setConnected(!!s.connected);
    });

    return () => {
      gone = true;
      socket?.off("connect", onConnect);
      socket?.off("disconnect", onDisconnect);
    };
  });

  return (
    <RealtimeContext value={{ connected, socket: () => socket }}>
      {props.children}
    </RealtimeContext>
  );
}

export function useRealtimeContext() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error("useRealtimeContext must be used inside <RealtimeProvider>");
  return ctx;
}
