import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";

/** What is left of the AI of the plan (ai/ai-included.ts). */
export interface Included { percent: number; spent: boolean; trial: boolean; renews: string | null; more: number | null }

const day = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "long" }); };

/** The bar of what was used of it: what each answer took, not how many there were. */
export function AssistantIncluded({ included }: { included: Included }) {
  const { percent, spent, trial, renews, more } = included;
  const notes = [
    spent && (trial ? __("A plan that includes it lets you go on.") : __("A bigger plan lets you go on.")),
    !spent && more !== null && __("At your pace, about {0} more questions", [more.toLocaleString()]),
    renews && __("Starts again on {0}", [day(renews)]),
  ].filter(Boolean);
  return (
    <div className="px-1 pb-2 text-xs text-muted-foreground">
      <p className="flex justify-between gap-2 pb-1">
        <span>{trial ? __("AI to try") : __("AI of your plan")}</span>
        <span className={cn("tabular-nums", percent >= 80 && "font-medium text-foreground")}>{__("{0}% used", [percent])}</span>
      </p>
      <div role="progressbar" aria-label={__("AI used")} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-[width]", spent ? "bg-red-500" : percent >= 80 ? "bg-amber-500" : "bg-primary")} style={{ width: `${percent}%` }} />
      </div>
      {!!notes.length && <p className="pt-1">{notes.join(" · ")}</p>}
    </div>
  );
}
