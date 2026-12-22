import { ChevronDownIcon } from "lucide-react";
import { cn } from "@cn/lib/utils";
import { DynamicIcon } from "@icon-input";
import { __ } from "@global/i18n";

/** An `aside` section with more rows than this is not short: it goes with the main ones. */
const ASIDE_MAX = 8;

const CARD = "min-w-0 rounded-xl border bg-card p-2";
const ROWS = "grid gap-x-3 [grid-template-columns:repeat(auto-fill,minmax(min(100%,14rem),1fr))]";

function Heading({ section }: Record<string, any>) {
  return (
    <>
      {section.icon && (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <DynamicIcon className="h-4 w-4" icon={{ value: section.icon }} />
        </span>
      )}
      <span className="min-w-0 truncate">{__(section.title)}</span>
      <span className="rounded-full bg-muted px-1.5 text-xs font-normal tabular-nums text-muted-foreground">{section.rows.length}</span>
    </>
  );
}

const headingClass = "flex items-center gap-2 px-2 py-1.5 text-sm font-semibold text-foreground";

/** Rough height of stacked cards, in rows, with their rows in `columns`. */
const heightOf = (sections, columns) => sections.reduce((sum, s) => sum + Math.ceil(s.rows.length / columns) + 1.5, 0);

/** Width a section asks for before growing: the more rows, the more columns (up to 4). */
const basisOf = (section) => `min(100%, ${Math.min(4, Math.ceil(section.rows.length / 5)) * 15}rem)`;

function SectionCard({ section, renderRow, className = "", order }: Record<string, any>) {
  return (
    <section className={cn(CARD, className)} style={{ "--basis": basisOf(section), order }}>
      {section.title && <h3 className={cn("mb-1", headingClass)}><Heading section={section} /></h3>}
      <div className={ROWS}>{section.rows.map(renderRow)}</div>
    </section>
  );
}

/**
 * The sections of a grid view as cards, dashboard style: the main ones take
 * the width, with their rows in columns, and the short ones (`aside`) stack
 * beside them (or all share the rows, when there is little to stand beside). On a narrow screen they follow each other in their own order.
 * The folded ones close the page.
 */
export function SectionCards({ sections, renderRow }: Record<string, any>) {
  const open = sections.filter((s) => !s.collapsed);
  const folded = sections.filter((s) => s.collapsed);
  const aside = open.filter((s) => s.aside && s.rows.length <= ASIDE_MAX);
  const main = open.filter((s) => !aside.includes(s));
  // Beside few records a column of short cards would hang alone: then all go in one flow.
  const beside = main.length > 0 && aside.length > 0 && heightOf(aside, 1) <= heightOf(main, 4) + 2;

  const cards = (list, className = "") => list.map((section) => (
    <SectionCard key={section.key} section={section} renderRow={renderRow} order={open.indexOf(section)} className={cn("flex-[1_1_var(--basis)]", className)} />
  ));

  return (
    <div className="flex flex-col gap-4">
      {beside ? (
        <div className="flex flex-wrap gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start">
          <div className="contents lg:flex lg:flex-wrap lg:gap-4">{cards(main)}</div>
          <div className="contents lg:flex lg:flex-col lg:gap-4">{cards(aside, "lg:flex-none")}</div>
        </div>
      ) : open.length > 0 && (
        <div className="flex flex-wrap gap-4">{cards(open)}</div>
      )}
      {folded.map((section) => (
        <details key={section.key} className={cn(CARD, "group/section [&_summary::-webkit-details-marker]:hidden")}>
          <summary className={cn(headingClass, "cursor-pointer list-none")}>
            <Heading section={section} />
            <ChevronDownIcon className="ml-auto h-4 w-4 text-muted-foreground transition-transform group-open/section:rotate-180" />
          </summary>
          <div className={cn("pt-1", ROWS)}>{section.rows.map(renderRow)}</div>
        </details>
      ))}
    </div>
  );
}
