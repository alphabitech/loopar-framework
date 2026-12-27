import { useEffect, useState } from "react";
import loopar from "loopar";
import { Trash2Icon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import { keyOf, labelOf } from "./assistant-about";
import type { Subject } from "./assistant-about";
import { timeAgo } from "@loopar/components/desk/use-desk-element";

export interface Conversation { name: string; title: string; at: string; about?: Subject; use?: "open" | "read" | "changed" | "created" }

const USE = {
  created: () => __("Created here"),
  changed: () => __("Changed here"),
  read: () => __("Consulted"),
  open: () => __("Open on the screen"),
};

/** A conversation to go back to, with what it did to the document it is listed for. */
export function ConversationRow({ conversation: c, onOpen, onRemove }: { conversation: Conversation; onOpen: (name: string) => void; onRemove?: (c: Conversation) => void }) {
  return (
    <li className="group flex items-center rounded border border-border bg-background hover:bg-accent">
      <button type="button" className="min-w-0 flex-1 px-2 py-1.5 text-left" onClick={() => onOpen(c.name)}>
        <span className="block truncate text-sm">{c.title}</span>
        <span className="block text-xs text-muted-foreground">
          {timeAgo(c.at)}
          {c.use && <span className={cn((c.use === "created" || c.use === "changed") && "font-medium text-primary")}> · {USE[c.use]?.()}</span>}
        </span>
      </button>
      {onRemove && (
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 opacity-60 hover:opacity-100" title={__("Delete the conversation")} aria-label={__("Delete the conversation")} onClick={() => onRemove(c)}>
          <Trash2Icon className="h-3.5 w-3.5" />
        </Button>
      )}
    </li>
  );
}

/** The user's conversations: the ones about what is on the screen, or all, in groups by what they are about. */
export function AssistantHistory({ request, subject, onOpen, onRemoved }: { request: (action: string, data: Record<string, any>, body?: boolean) => Promise<any>; subject: Subject | null; onOpen: (name: string) => void; onRemoved: (name: string) => void }) {
  const [near, setNear] = useState(!!subject);
  const [all, setAll] = useState<Conversation[] | null>(null);
  const [text, setText] = useState("");
  const about = near ? subject : null;
  const key = keyOf(about);

  useEffect(() => {
    let alive = true;
    setAll(null);
    request("mine", about ? { document: about.name, type: about.type } : {}, false)
      .then((r) => { if (alive) setAll(r?.conversations || []); })
      .catch(() => { if (alive) setAll([]); });
    return () => { alive = false; };
  }, [key]);

  const remove = (c: Conversation) => loopar.confirm(__("Delete the conversation \"{0}\"? What it built stays, but it can't be undone from here any more.", [c.title]), () =>
    request("remove", { name: c.name })
      .then(() => { setAll((list) => (list || []).filter((x) => x.name !== c.name)); onRemoved(c.name); })
      .catch((e) => loopar.notify(String(e?.message || e).replace(/<[^>]*>/g, ""), "error")));

  const words = text.trim().toLowerCase();
  // The latest first, and with it the rest of its group.
  const groups = new Map<string, Conversation[]>();
  for (const c of all || []) {
    if (words && !`${c.title} ${c.about ? labelOf(c.about) : ""}`.toLowerCase().includes(words)) continue;
    const group = keyOf(c.about ?? null) ?? "";
    groups.set(group, [...(groups.get(group) ?? []), c]);
  }
  const shown = [...groups].sort(([a], [b]) => Number(b === key) - Number(a === key));
  return (
    <div className="flex-1 space-y-2 overflow-y-auto p-3">
      {subject && (
        <div className="flex gap-1" role="group">
          {([[true, __("About {0}", [labelOf(subject)])], [false, __("All")]] as [boolean, string][]).map(([value, label]) => (
            <button key={String(value)} type="button" aria-pressed={near === value} onClick={() => setNear(value)} className={cn("min-w-0 truncate rounded-md px-2.5 py-1 text-sm text-muted-foreground", near === value && "bg-muted text-foreground")}>{label}</button>
          ))}
        </div>
      )}
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={__("Search...")} aria-label={__("Search...")} className="h-8" />
      {!all ? <p className="text-sm text-muted-foreground">{__("Loading…")}</p>
        : shown.length ? shown.map(([group, list]) => (
          <section key={group} className="space-y-1.5 pb-1">
            {!(about && group === key) && <h3 className="truncate pt-1 text-xs font-medium text-muted-foreground">{list[0].about ? labelOf(list[0].about) : __("General")}</h3>}
            <ul className="space-y-1.5">{list.map((c) => <ConversationRow key={c.name} conversation={c} onOpen={onOpen} onRemove={remove} />)}</ul>
          </section>
        ))
          : <p className="pt-4 text-center text-sm text-muted-foreground">{__("No conversations.")}</p>}
    </div>
  );
}
