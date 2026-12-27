import { useEffect, useId, useRef, useState } from "react";
import { BanIcon, CheckIcon, InfoIcon, SaveIcon, SendIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { Input } from "@cn/components/ui/input";
import { Textarea } from "@cn/components/ui/textarea";
import { Link } from "@link";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import type { Card, CardButton, CardField, Message } from "./assistant-store";

/**
 * What the assistant prepared to be done with a button (a quote to send): the
 * card the app draws of it (core/document/assistant-actions.ts). The server
 * finds the records and the prices, and reads what is chosen here; the model
 * knows none of it. Nothing is done until a button is pressed.
 */

const WAIT = 500;
const plain = (e: any) => String(e?.message || e).replace(/<[^>]*>/g, "");
const CONTROL = "h-8 w-full min-w-0 rounded-md border border-input bg-background px-2 text-sm";

function Field({ field, value, disabled, onChange, className }: { field: CardField; value: string; disabled: boolean; onChange: (value: string, now?: boolean) => void; className?: string }) {
  const id = useId();
  const { kind, label, options, note } = field;
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={kind === "shown" ? undefined : id} className="block truncate pb-0.5 text-xs text-muted-foreground" title={label}>{label}</label>
      {kind === "shown" ? <p className="whitespace-pre-wrap break-words text-sm">{value}</p>
        : kind === "choice" ? (
          <select id={id} className={cn(CONTROL, !value && !options?.some((o) => !o.value) && "border-amber-500")} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value, true)}>
            {!value && !options?.some((o) => !o.value) && <option value="">{__("Choose…")}</option>}
            {options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : kind === "long" ? <Textarea id={id} rows={2} className="min-h-0 resize-none text-sm [field-sizing:content]" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
          : <Input id={id} className={cn("h-8 px-2", kind === "number" && !value && "border-amber-500")} type={kind === "number" ? "number" : "text"} min={0} step="any" inputMode={kind === "number" ? "decimal" : undefined} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />}
      {note && <p className="pt-0.5 text-xs text-amber-700 dark:text-amber-400">{note}</p>}
    </div>
  );
}

function Buttons({ buttons, off, onPress }: { buttons: CardButton[]; off: boolean; onPress: (step: string | null) => void }) {
  const why = buttons.find((b) => b.disabled)?.disabled;
  return (
    <>
      <div className="flex flex-wrap gap-1.5">
        {buttons.map((b) => (
          <Button key={b.step ?? ""} type="button" size="sm" variant={b.primary ? "default" : "outline"} className="flex-1" disabled={off || !!b.disabled} onClick={() => onPress(b.step)}>
            {b.step ? <SendIcon className="mr-2 h-4 w-4" /> : <SaveIcon className="mr-2 h-4 w-4" />} {b.label}
          </Button>
        ))}
      </div>
      {why && <p className="text-center text-xs text-muted-foreground">{why}</p>}
    </>
  );
}

export function PreparedCard({ message, latest, busy, request, onDone, onDiscard }: {
  message: Message; latest: boolean; busy: boolean; request: (action: string, data: Record<string, any>) => Promise<any>; onDone: () => Promise<unknown>; onDiscard: () => void;
}) {
  const { discarded } = message;
  const { done } = message.prepared!;
  const [card, setCard] = useState<Card | null>(null);
  const [seen, setSeen] = useState<string>();
  const [left, setLeft] = useState<CardButton[]>([]);
  const [issue, setIssue] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  /** Typed here and not read by the server yet. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const pending = useRef<Record<string, string>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const asked = useRef(0);
  const alive = useRef(true);
  const open = latest && !discarded;
  const steps = done?.said.length ?? 0;

  // Its buttons are at the end: seen when it comes.
  const end = useRef<HTMLParagraphElement>(null);
  const shown = !!card;
  useEffect(() => { if (shown) end.current?.scrollIntoView({ block: "nearest" }); }, [shown]);

  /** One at a time, in order: the server writes down what is chosen. */
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const read = (choices: Record<string, string> | null = null) => {
    const turn = ++asked.current;
    queue.current = queue.current.then(() => request("card", choices ? { choices } : {})).then((r) => {
      if (!alive.current || turn !== asked.current) return;
      setCard(r.card ?? null); setSeen(r.seen); setLeft(r.buttons ?? []);
      if (choices) setIssue(null);
      setTyped({ ...pending.current });
    }).catch((e) => { if (alive.current) { setIssue(plain(e)); setTyped({ ...pending.current }); } });
    return queue.current;
  };
  useEffect(() => { alive.current = true; return () => { alive.current = false; clearTimeout(timer.current); }; }, []);
  useEffect(() => { if (open) read(); }, [open, !!done, steps]);

  const flush = () => {
    clearTimeout(timer.current);
    const choices = pending.current;
    pending.current = {};
    if (Object.keys(choices).length) read(choices);
  };
  const change = (key: string, value: string, now = false) => {
    pending.current = { ...pending.current, [key]: value };
    setTyped((t) => ({ ...t, [key]: value }));
    clearTimeout(timer.current);
    if (now) flush(); else timer.current = setTimeout(flush, WAIT);
  };
  const press = (step: string | null) => {
    setWorking(true);
    setIssue(null);
    request("act", { step, seen })
      .then(async (r) => { await onDone(); if (alive.current) setIssue(r.issue ?? null); })
      .catch((e) => { if (alive.current) setIssue(plain(e)); return read(); })
      .finally(() => { if (alive.current) setWorking(false); });
  };

  // What is on the screen is what would be done: not while something typed is on its way.
  const stale = Object.keys(typed).length > 0;
  const off = busy || working || stale;
  const draw = (f: CardField, className?: string) => <Field key={f.key} field={f} value={typed[f.key] ?? f.value} disabled={busy || working} onChange={(v, now) => change(f.key, v, now)} className={className} />;
  const warning = issue && <p role="alert" className="flex items-start gap-1.5 whitespace-pre-line rounded border border-destructive/40 bg-destructive/10 p-2 text-xs"><TriangleAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {issue}</p>;

  if (discarded) return <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground"><BanIcon className="h-3.5 w-3.5 shrink-0" /> {__("Discarded.")}</p>;
  if (done) {
    return (
      <div className="mt-2 space-y-2">
        <Link to={done.link || `/desk/${done.document}/update?name=${encodeURIComponent(done.name)}`} variant="link" size="sm" className="flex h-auto w-fit items-center gap-1 whitespace-normal p-0 text-left text-primary"><CheckIcon className="h-3.5 w-3.5 shrink-0" /> {done.title}</Link>
        {done.said.map((s) => <p key={s} className="flex items-center gap-1 text-xs text-muted-foreground"><CheckIcon className="h-3.5 w-3.5 shrink-0" /> {s}</p>)}
        {warning}
        {open && !!left.length && <Buttons buttons={left} off={off} onPress={press} />}
      </div>
    );
  }
  if (!open) return <p className="pt-1 text-xs text-muted-foreground">{__("Another one took its place.")}</p>;
  if (!card) return <div className="mt-2">{warning || <p className="h-24 text-xs text-muted-foreground">{__("Loading…")}</p>}</div>;
  return (
    <div className="@container mt-2 space-y-2">
      <section className="space-y-2.5 rounded border border-border bg-background p-2.5" aria-label={card.title} aria-busy={stale}>
        <h3 className="font-semibold">{card.title}</h3>
        <div className="grid gap-2 @md:grid-cols-2">{card.fields.filter((f) => f.kind !== "long").map((f) => draw(f))}</div>
        {!!card.rows.length && <ul className="divide-y divide-border border-y border-border">
          {card.rows.map((row, i) => (
            <li key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2 py-2">
              {row.fields.map((f, n) => draw(f, row.fields.length === 1 ? "col-span-2" : n < row.fields.length - 2 ? "col-span-3" : undefined))}
              <p className="pb-1.5 text-right text-sm tabular-nums">{row.amount}</p>
            </li>
          ))}
        </ul>}
        <dl className={cn("space-y-0.5 text-sm", stale && "opacity-50")}>
          {card.totals.map((t) => <div key={t.label} className={cn("flex justify-between gap-2", t.strong && "text-base font-semibold")}><dt>{t.label}</dt><dd className="tabular-nums">{t.value}</dd></div>)}
        </dl>
        {card.fields.filter((f) => f.kind === "long").map((f) => draw(f))}
      </section>
      {!!card.notes?.length && <ul className="space-y-0.5 text-xs text-muted-foreground">{card.notes.map((m) => <li key={m} className="flex items-start gap-1.5"><InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {m}</li>)}</ul>}
      {!!card.missing.length && <ul className="space-y-0.5 text-xs text-amber-700 dark:text-amber-400">{card.missing.map((m) => <li key={m} className="flex items-start gap-1.5"><TriangleAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {m}</li>)}</ul>}
      {warning}
      <Buttons buttons={card.buttons} off={off || !!card.missing.length} onPress={press} />
      <p ref={end} className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{__("Or write below what to change.")}</span>
        <Button type="button" size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={busy || working} onClick={onDiscard}>{__("Discard")}</Button>
      </p>
    </div>
  );
}
