import type { ReactNode } from "react";
import { XIcon } from "lucide-react";
import { cn } from "@cn/lib/utils";
import { Button } from "@cn/components/ui/button";
import { FormControl, FormDescription, FormLabel } from "@cn/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { __ } from "@global/i18n";

interface PickerFieldProps {
  data: Record<string, any>;
  /** The value as text; empty when the field has none. */
  text?: string | null;
  placeholder: string;
  icon: ReactNode;
  onClear: () => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The picker, shown in the popover. */
  children: ReactNode;
}

/** Field of the date, time and date-time elements: the value, a button to clear it and the picker in a popover. */
export function PickerField({ data, text, placeholder, icon, onClear, open, onOpenChange, children }: PickerFieldProps) {
  return (
    <div className="flex flex-col">
      <FormLabel>{data.label}</FormLabel>
      <Popover open={open} onOpenChange={onOpenChange}>
        <div className="relative w-full sm:max-w-[240px]">
          <PopoverTrigger asChild>
            <FormControl>
              <Button
                variant="field"
                className={cn("w-full pl-3 text-left font-normal", !text && "text-muted-foreground")}
              >
                <span className={cn("min-w-0 flex-1 truncate", text && "pr-6")}>{text || placeholder}</span>
                <span className="ml-auto shrink-0 opacity-50 [&>svg]:h-4 [&>svg]:w-4">{icon}</span>
              </Button>
            </FormControl>
          </PopoverTrigger>
          {/* Laid over the field: a button can't nest in another one. */}
          {text && (
            <button
              type="button"
              title={__("Clear")}
              aria-label={`${__("Clear")} ${data.label || ""}`.trim()}
              onClick={() => {
                onOpenChange(false);
                onClear();
              }}
              className={cn(
                "absolute right-9 top-1/2 z-10 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded",
                "text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                "outline-none focus-visible:ring-2 focus-visible:ring-ring"
              )}
            >
              <XIcon className="h-4 w-4" />
            </button>
          )}
        </div>
        <PopoverContent className="w-auto p-0" align="start">
          {children}
        </PopoverContent>
      </Popover>
      <FormDescription>
        {data.description}
      </FormDescription>
    </div>
  );
}
