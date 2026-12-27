import { BanIcon, EyeIcon, HammerIcon, PencilRulerIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react";
import { Button } from "@cn/components/ui/button";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import type { ReactNode } from "react";
import { Link } from "@link";
import type { InDesigner } from "./design-context";
import type { Message, Plan, PlanCode, PlanEntity, PlanPage } from "./assistant-store";

/** A plan of the assistant, as the user approves it: everything it does is here. */

const TYPES: Record<string, () => string> = {
  text: () => __("Text"), long_text: () => __("Long text"), rich_text: () => __("Rich text"), email: () => __("Email"), phone: () => __("Phone"),
  url: () => __("Web address"), integer: () => __("Whole number"), decimal: () => __("Decimal"), currency: () => __("Amount"), percent: () => __("Percentage"),
  date: () => __("Date"), datetime: () => __("Date and time"), time: () => __("Time"), yes_no: () => __("Yes / No"), select: () => __("Options"),
  file: () => __("File"), image: () => __("Image"), color: () => __("Color"),
};

const fieldType = (f: PlanEntity["fields"][number]) => {
  if (f.type === "link") return `→ ${f.entity}`;
  if (f.type === "table") return `${__("Table of")} ${f.entity}`;
  if (f.options) return f.options.join(" · ");
  return f.type ? TYPES[f.type]?.() ?? f.type : __("changes");
};

/** What else the plan sets in a field: all of it is what the user approves. */
const fieldDetails = (f: PlanEntity["fields"][number]) => [
  // A new field shows its asterisk; a change says which way it goes.
  !f.type && f.required !== undefined && (f.required ? __("required") : __("not required")),
  f.unique !== undefined && (f.unique ? __("unique") : !f.type && __("not unique")),
  f.read_only !== undefined && (f.read_only ? __("read only") : !f.type && __("editable")),
  !f.type && f.in_list !== undefined && (f.in_list ? __("in the list") : __("not in the list")),
  f.formula && `= ${f.formula}`,
  f.default !== undefined && `${__("default")}: ${f.default}`,
  !f.type && f.label && `${__("label")}: ${f.label}`,
  f.description,
].filter(Boolean).join(" · ");

interface CardProps { name: string; created: boolean; about?: (string | false | undefined)[]; purpose?: string; open?: boolean; children?: ReactNode }

function Card({ name, created, about = [], purpose, open, children }: CardProps) {
  return (
    <details open={open} className="rounded border border-border bg-background">
      <summary className="flex cursor-pointer flex-wrap items-center gap-x-2 gap-y-1 px-2 py-1.5 text-sm">
        <span className="min-w-0 break-words font-semibold">{name}</span>
        <span className={cn("rounded px-1.5 text-xs", created ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400")}>
          {created ? __("New") : __("Changes")}
        </span>
        <span className="text-xs text-muted-foreground">{about.filter(Boolean).join(" · ")}</span>
      </summary>
      {(purpose || children) && (
        <div className="border-t border-border px-2 py-1.5">
          {purpose && <p className="pb-1 text-xs text-muted-foreground">{purpose}</p>}
          {children}
        </div>
      )}
    </details>
  );
}

function EntityCard({ entity, open }: { entity: PlanEntity; open: boolean }) {
  return (
    <Card
      name={entity.name} created={entity.action === "create"} purpose={entity.purpose} open={open || !!entity.losses?.length}
      about={[entity.module, entity.is_child && __("Child table"), entity.is_single && __("Single record"), entity.naming_series]}
    >
      <ul className="space-y-0.5 text-xs">
        {entity.fields.map((f) => (
          <li key={f.name} className="flex flex-wrap justify-between gap-x-3" title={f.name}>
            <span className="min-w-0 break-words">{(f.type && f.label) || f.name}{f.required && <span className="text-destructive"> *</span>}</span>
            <span className="min-w-0 break-words text-right text-muted-foreground">{fieldType(f)}</span>
            {fieldDetails(f) && <span className="w-full pl-2 text-muted-foreground/80">{fieldDetails(f)}</span>}
          </li>
        ))}
      </ul>
      {entity.arrange?.map((g, i) => (
        <div key={i} className="mt-1 text-xs">
          <p className="text-muted-foreground">{g.title ? __("Placed together in \"{0}\":", [g.title]) : __("Placed together:")}</p>
          <ul>{g.rows.map((row) => <li key={row.join()} className="break-words">{row.join(" | ")}</li>)}</ul>
        </div>
      ))}
      {entity.losses?.map((l) => (
        <div key={l.field} className="mt-1 rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-xs">
          <p className="font-medium text-destructive"><span aria-hidden="true">− </span>{__("Removes {0}", [l.label])}</p>
          <p className="text-muted-foreground">
            {l.records ? __("{0} records have a value in it.", [l.records]) : __("No record has a value in it.")}
            {!!l.usages.length && ` ${__("The code uses it: {0}", [l.usages.join(", ")])}`}
          </p>
        </div>
      ))}
    </Card>
  );
}

/** What a page says, in order: enough to approve it, its design is seen once built. */
const outline = (nodes: any[]): { text: string; heading: boolean }[] => (nodes || []).flatMap((n) => {
  const d = n.data || {};
  const text = [d.title, d.text, d.label, d.description, d.items, d.value].filter((v) => typeof v === "string" && v).join(" · ").replace(/\s+/g, " ");
  return [...(text ? [{ text, heading: n.element === "heading" || !!d.title }] : []), ...outline(n.elements)];
});

function PageCard({ page, open }: { page: PlanPage; open: boolean }) {
  return (
    <Card name={page.name} created={page.action === "create"} about={[__("Page"), page.module, page.menu && `${__("menu")}: ${page.menu}`]} purpose={page.purpose} open={open}>
      <ul className="max-h-56 space-y-0.5 overflow-y-auto text-xs">
        {outline(page.elements).map((l, i) => (
          <li key={i} className={cn("line-clamp-3 break-words", l.heading ? "font-medium" : "text-muted-foreground")}>{l.text}</li>
        ))}
      </ul>
    </Card>
  );
}

const DIFF = { "+": "bg-emerald-500/15", "-": "bg-destructive/15", " ": "text-muted-foreground", "…": "text-muted-foreground" };

function CodeCard({ code }: { code: PlanCode }) {
  return (
    <Card name={code.entity} created={code.created} about={[code.file, code.server ? __("server") : __("browser")]} purpose={code.purpose} open>
      <pre className="max-h-80 overflow-auto rounded border border-border text-[11px] leading-snug">
        <code className="block w-max min-w-full">
          {code.diff?.map((l, i) => <span key={i} className={cn("block px-1.5", DIFF[l.t])}>{l.t === "…" ? "⋯" : `${l.t} ${l.s}`}</span>)}
        </code>
      </pre>
    </Card>
  );
}

/** The one entity or page it makes or changes, when it does nothing else: it can be seen in its designer (onlyChange in ai/open-design.ts). */
export const seenInDesigner = ({ apps = [], modules = [], requires = [], entities = [], pages = [], code = [], fresh }: Plan) => {
  const [only] = [...entities, ...pages];
  return !apps.length && !modules.length && !requires.length && !code.length && entities.length + pages.length === 1
    ? { name: only.name, type: pages.length ? "Page Builder" : "Entity", isNew: only.action === "create" || !!fresh } : null;
};
/** Its designer is the one open. */
export const fits = (plan: Plan, designer: InDesigner | null) => {
  const seen = seenInDesigner(plan);
  return !!seen && !!designer && seen.type === designer.type && (seen.isNew ? !designer.name : seen.name === designer.name);
};

/** `inDesigner`: what is open in the designer. */
export function PlanCard({ message, inDesigner, onDesign, onBuild, onDiscard, onRenew }: { message: Message; inDesigner: InDesigner | null; onDesign: () => void; onBuild?: () => void; onDiscard: () => void; onRenew: (text: string) => void }) {
  const { apps = [], modules = [], requires = [], entities = [], pages = [], code = [] } = message.plan;
  const open = !!onBuild && entities.length + pages.length < 4;
  const seen = seenInDesigner(message.plan);
  const here = fits(message.plan, inDesigner);
  // In the designer it goes over what is there now, saved since or not.
  const changed = !!message.changed?.length && (message.stale || !(here || message.designed));
  const saved = !!message.designed && !!message.changed?.length && !message.stale;
  const buildable = !message.changed?.length && !message.plan.unsaved && !(seen?.isNew && message.designed);
  const discard = <Button type="button" size="sm" variant="outline" onClick={onDiscard}>{__("Discard")}</Button>;
  return (
    <div className={cn("mt-2 space-y-1.5", message.discarded && "opacity-60")}>
      {apps.map((a) => <Card key={a.name} name={a.name} created about={[__("App"), a.has_website && __("with a website"), !!a.requires?.length && `${__("requires")} ${a.requires.join(", ")}`]} purpose={a.description} />)}
      {modules.map((m) => <Card key={m.name} name={m.name} created about={[__("Module"), m.app, m.label !== m.name && m.label]} />)}
      {requires.map((r) => <Card key={r.app} name={r.app} created={false} about={[__("App")]} purpose={__("Will require {0}: it uses its entities.", [r.needs.join(", ")])} open />)}
      {entities.map((e) => <EntityCard key={e.name} entity={e} open={open} />)}
      {pages.map((p) => <PageCard key={p.name} page={p} open={open} />)}
      {code.map((k) => <CodeCard key={`${k.entity}/${k.file}`} code={k} />)}
      {message.discarded && <p className="flex items-center gap-1.5 text-xs"><BanIcon className="h-3.5 w-3.5 shrink-0" /> {__("Discarded: it can't be built.")}</p>}
      {onBuild && changed && (
        <>
          <p className="flex gap-1.5 text-xs">
            <TriangleAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="min-w-0 break-words">{__("Changed after this plan was made: {0}. Building it would write over that.", [message.changed.join("; ")])}</span>
          </p>
          <div className="flex gap-1.5">
          <Button type="button" size="sm" className="min-w-0 flex-1" onClick={() => onRenew(__("Something changed after your plan: {0}. Look at it again and propose the plan up to date.", [message.changed.join("; ")]))}>
            <RefreshCwIcon className="mr-2 h-4 w-4" /> {__("Update the plan")}
          </Button>
          {discard}
          </div>
        </>
      )}
      {onBuild && saved && <p className="flex gap-1.5 text-xs"><PencilRulerIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {__("It was put in the designer, and {0} was saved after that.", [seen?.name])}</p>}
      {onBuild && !changed && !saved && (
        <>
          {/* One alone is seen before it is saved, and is easy to tell apart after. */}
          {!seen && !!message.uncommitted?.length && (
            <p className="flex gap-1.5 text-xs text-muted-foreground">
              <TriangleAlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              {__("{0} has changes without a commit. Commit them first to be able to review or undo these on their own.", [message.uncommitted.join(", ")])}
            </p>
          )}
          {message.designed && <p className="flex gap-1.5 text-xs"><PencilRulerIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {__("It was put in the designer: adjust it and save it there, or undo it.")}</p>}
          <div className="flex flex-wrap gap-1.5">
            {here && (
              <Button type="button" size="sm" variant={message.designed ? "outline" : "default"} className="min-w-fit flex-1" onClick={onDesign}>
                <EyeIcon className="mr-2 h-4 w-4" /> {message.designed ? __("See it there again") : __("See it in the designer")}
              </Button>
            )}
            {buildable && (
              <Button type="button" size="sm" variant={here ? "outline" : "default"} className={cn(!here && "min-w-0 flex-1")} title={here ? __("Saves it without passing through the designer") : undefined} onClick={onBuild}>
                <HammerIcon className="mr-2 h-4 w-4" /> {__("Build it")}
              </Button>
            )}
            {discard}
          </div>
          {seen && !here && (
            <Link to={`/desk/${seen.type}/${seen.isNew ? "create" : `update?name=${encodeURIComponent(seen.name)}`}`} variant="link" size="sm" className="h-auto w-full whitespace-normal p-0 text-xs">
              {!seen.isNew ? __("Open {0} to see it in its designer", [seen.name]) : seen.type === "Entity" ? __("Open a new entity to see it in the designer") : __("Open a new page to see it in the designer")}
            </Link>
          )}
          <p className="text-center text-xs text-muted-foreground">{__("Or write below what to change.")}</p>
        </>
      )}
    </div>
  );
}

