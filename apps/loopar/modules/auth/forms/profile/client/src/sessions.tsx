import { useEffect, useState } from "react";
import { MonitorIcon, SmartphoneIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import Emitter from "@services/emitter/emitter";
import { timeAgo } from "@loopar/components/desk/use-desk-element";
import { __, loopar } from "loopar";
import type { Device } from "../../device";

const ask = (action: string, body = {}): Promise<{ sessions: Device[] }> => loopar.call("Profile", action, { body, followRedirect: false, freeze: false });

/** What it is, as people call it: "Chrome on Mac". */
const named = ({ browser, system }: Device) => (browser && system ? __("{0} on {1}", [browser, system]) : browser || system || __("Another program"));

/** Where the user is signed in, and signing out of the other places. */
export function Sessions() {
  const [list, setList] = useState<Device[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const look = () => { ask("sessions").then((r) => setList(r.sessions)).catch(() => {}); };
    look();
    // From the notice of the desk, that is over this page.
    Emitter.on("sessions-closed", look);
    return () => { Emitter.off("sessions-closed", look); };
  }, []);
  if (!list?.length) return null;

  const close = (ids?: string[]) => {
    setBusy(true);
    ask("closeSessions", ids ? { ids } : {})
      .then((r) => { setList(r.sessions); loopar.notify({ type: "success", message: ids ? __("That device was signed out.") : __("The other devices were signed out.") }); })
      .catch(() => {})
      .finally(() => setBusy(false));
  };
  const others = list.filter((s) => !s.mine).length;

  return (
    <section className="mt-4 flex flex-col gap-3 border-t border-border/40 p-4">
      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold">{__("Where you are signed in")}</h3>
        <p className="text-sm text-muted-foreground">{others ? __("If you don't recognize one, sign it out and change your password.") : __("Only on this device.")}</p>
      </div>
      <ul className="divide-y rounded-md border">
        {list.map((s) => {
          const Icon = s.phone ? SmartphoneIcon : MonitorIcon;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
              <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{named(s)}</p>
                <p className="break-words text-xs text-muted-foreground">
                  {[s.mine ? __("This device") : __("Used {0}", [timeAgo(s.seen)]), s.ip, __("signed in {0}", [new Date(s.at).toLocaleDateString()])].filter(Boolean).join(", ")}
                </p>
              </div>
              {!s.mine && <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => close([s.id])}>{__("Sign out")}</Button>}
            </li>
          );
        })}
      </ul>
      {others > 1 && <div><Button type="button" variant="outline" disabled={busy} onClick={() => close()}>{__("Sign out of the other {0}", [others])}</Button></div>}
    </section>
  );
}
