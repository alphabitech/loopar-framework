import { useEffect, useState } from "react";
import { XIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { Link } from "@link";
import Emitter from "@services/emitter/emitter";
import { __, loopar } from "loopar";

/** Left by the server when signing in (core/auth/Auth.ts), to be read once. */
const COOKIE = "signed_in_elsewhere";

/** Just signed in, and still signed in on other devices: the moment to sign those out. */
export function SignedInElsewhere() {
  const [others, setOthers] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const n = Number(new RegExp(`(?:^|; )${COOKIE}=(\\d+)`).exec(document.cookie)?.[1]) || 0;
    if (!n) return;
    document.cookie = `${COOKIE}=; path=/; max-age=0`;
    setOthers(n);
  }, []);
  if (!others) return null;

  // The profile opens where they are: it is told, or it finds it when it comes.
  const see = () => { sessionStorage.setItem("see-sessions", "1"); Emitter.emit("see-sessions"); setOthers(0); };
  const close = () => {
    setBusy(true);
    loopar.call("Profile", "closeSessions", { body: {}, followRedirect: false, freeze: false })
      .then(() => { setOthers(0); Emitter.emit("sessions-closed"); loopar.notify({ type: "success", message: __("The other devices were signed out.") }); })
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  return (
    <div role="status" data-print-hide className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-muted/60 py-1.5 pl-3 pr-1.5 text-sm">
      <span className="min-w-0 flex-1">{others === 1 ? __("You are also signed in on another device.") : __("You are also signed in on {0} other devices.", [others])}</span>
      <Button type="button" size="sm" className="h-7" disabled={busy} onClick={close}>{others === 1 ? __("Sign it out") : __("Sign them out")}</Button>
      <Link to="/desk/Profile/update" variant="link" size="sm" className="h-7 px-1" onClick={see}>{others === 1 ? __("See which") : __("See which ones")}</Link>
      <Button type="button" variant="ghost" size="icon" className="h-7 w-7" aria-label={__("Close")} onClick={() => setOthers(0)}><XIcon className="h-4 w-4" /></Button>
    </div>
  );
}
