import { CheckIcon, ChevronDownIcon } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@cn/components/ui/dropdown-menu";
import { cn } from "@cn/lib/utils";
import { __ } from "@global/i18n";
import type { Model } from "./assistant-store";

/** Who can answer (ai/agents.ts), as this person has them; the first, when nobody chooses. */
export interface AgentOption { key: string; title: string; description: string; /** Its own; null: the site's. */ model: Model | null; reports?: boolean; examples?: string[] }

/** Who answers from here on. */
export function AgentPicker({ agents, value, disabled, onChange }: { agents: AgentOption[]; value: AgentOption; disabled: boolean; onChange: (key: string) => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} data-agent={value.key} title={__("Who answers")} aria-label={__("Who answers: {0}", [value.title])} className="flex min-w-0 max-w-32 items-center gap-1 rounded-full px-2 py-1 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-60">
          <span className="truncate">{value.title}</span> <ChevronDownIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="z-[60] max-h-80 w-72 overflow-y-auto">
        {agents.map((a) => (
          <DropdownMenuItem key={a.key} className="items-start gap-2" onSelect={() => onChange(a.key)}>
            <CheckIcon className={cn("mt-0.5 h-4 w-4 shrink-0", a.key !== value.key && "invisible")} />
            <span className="min-w-0"><span className="block font-medium">{a.title}</span>{a.description && <span className="block whitespace-normal text-xs text-muted-foreground">{a.description}</span>}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
