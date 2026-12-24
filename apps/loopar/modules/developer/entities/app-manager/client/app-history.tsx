'use strict';

import { useState } from "react";
import { __ } from "loopar";
import { ChevronRightIcon, HistoryIcon } from "lucide-react";
import { formatDateTime } from "@global/format";
import { cn } from "@cn/lib/utils";

const VERB = { install: "Installed", update: "Updated", uninstall: "Uninstalled", restore: "Restored a backup" };

/** What changed in a site's apps, newest first (core/document/app-history.ts). Closed until asked for. */
export function AppHistory({ entries = [], open: initial = false }: Record<string, any>) {
  const [open, setOpen] = useState(initial);
  if (!entries?.length) return null;
  return (
    <section className="mb-4 rounded-lg bg-muted/40 text-xs ring-1 ring-inset ring-border">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
        <HistoryIcon className="h-3.5 w-3.5 shrink-0" />
        <span className="font-medium">{__("History")}</span>
        {!open && <span className="min-w-0 truncate"><Change entry={entries[0]} /></span>}
        <ChevronRightIcon className={cn("ml-auto h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-90")} />
      </button>
      {open && (
        <ul className="max-h-72 space-y-1.5 overflow-y-auto border-t px-3 py-2 text-muted-foreground">
          {entries.map((entry, i) => <li key={`${entry.at}-${i}`} className="break-words"><Change entry={entry} /></li>)}
        </ul>
      )}
    </section>
  );
}

function Change({ entry }: Record<string, any>) {
  const { action, app, from, to, user, via, at, note } = entry;
  return (
    <>
      {__(VERB[action] || action)} {app && <strong className="font-medium text-foreground/90">{app}</strong>}
      {from && to && from !== to ? ` ${from} → ${to}` : to || from ? ` ${to || from}` : ""}
      {note ? ` (${note})` : ""}
      {" · "}{user || __("the server")}{via ? ` ${__("from the control plane")} (${via})` : ""}
      {" · "}<time dateTime={at}>{formatDateTime(at)}</time>
    </>
  );
}
