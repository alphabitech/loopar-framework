import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@cn/components/ui/dropdown-menu";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import type { Model } from "./assistant-store";

/** The model that answers, in the title. Before a conversation starts it can be another one; after, its provider is the one that was told. */
export function ModelName({ model, models, included, open, busy, note, onChange }: { model: Model; /** Those that can be chosen. */ models: Model[]; /** The AI of the plan is one more. */ included: boolean; open: boolean; busy: boolean; /** What it receives. */ note: string; onChange: (name: string) => void }) {
  const name = model.included ? __("Of your plan") : model.name;
  const options = [...(included ? [{ key: "", title: __("AI of your plan"), provider: null as string | null }] : []), ...models.map((m) => ({ key: m.name, title: m.name, provider: m.provider && m.provider !== m.name ? m.provider : null }))];
  if (!open || options.length < 2) return <span className="flex max-w-full items-center pl-1.5 font-normal text-muted-foreground" title={note}><span className="truncate">{name}</span></span>;
  const chosen = model.included ? "" : model.name;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={busy} data-model={chosen} title={note} aria-label={`${__("Answered by")}: ${name}`} className="flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 font-normal text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-60">
          <span className="truncate">{name}</span> <ChevronDownIcon className="h-3.5 w-3.5 shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="z-[60] max-h-80 w-64 overflow-y-auto">
        {options.map((o) => (
          <DropdownMenuItem key={o.key} className="items-start gap-2" onSelect={() => onChange(o.key)}>
            <CheckIcon className={cn("mt-0.5 h-4 w-4 shrink-0", o.key !== chosen && "invisible")} />
            <span className="min-w-0"><span className="block truncate font-medium">{o.title}</span>{o.provider && <span className="block truncate text-xs text-muted-foreground">{o.provider}</span>}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{__("For the whole conversation. Start another one to change it.")}</DropdownMenuLabel>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
