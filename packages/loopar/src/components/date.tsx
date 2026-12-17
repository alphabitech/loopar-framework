import { Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import { format } from "date-fns";
import { parseDate } from "@global/date-utils";
import { cn } from "@cn/lib/utils";
import { buttonVariants } from "@cn/components/ui/button";
import { Calendar } from "@cn/components/ui/calendar";
import { FormControl, FormDescription } from "@cn/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { FormLabel } from "./input/index.ts";
import { CalendarIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { disabledDays, fieldDate, dateMetaFields } from "@@date/date-bounds";

export default function DatePicker(props?) {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => {
    const date = () => fieldDate(field.value);

    const setDate = (val?: Date) => {
      if (!val) return;
      const picked = parseDate(val);
      const next = date() ? new Date(date()!) : new Date();
      // One call: separate setMonth/setDate overflow (Jan 31 → Feb → Mar 3).
      next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      // A date field holds the picked calendar day ("yyyy-MM-dd"): a Date is
      // sent as a UTC instant, which is already the next day in the evening.
      field.onChange({ target: { value: format(next, "yyyy-MM-dd") } });
    };

    return (
      <div class="flex flex-col">
        <FormLabel {...props} field={field} />
        <Popover placement="bottom-start">
          <FormControl>
            <PopoverTrigger
              as="button"
              type="button"
              class={cn(buttonVariants({ variant: "field" }), "w-full pl-3 text-left font-normal sm:w-[240px]", !date() && "text-muted-foreground")}
            >
              <Show when={date()} fallback={<span>{__("Pick a date")}</span>}>
                {(d) => format(d(), "PPP")}
              </Show>
              <CalendarIcon class="ml-auto h-4 w-4 opacity-50" />
            </PopoverTrigger>
          </FormControl>
          <PopoverContent class="w-auto p-0">
            <Calendar mode="single" selected={date()} onSelect={setDate} disabled={disabledDays(data)} autoFocus />
          </PopoverContent>
        </Popover>
        <Show when={data.description}>
          <FormDescription>{data.description}</FormDescription>
        </Show>
      </div>
    );
  });
}

DatePicker.metaFields = () => [
  ...BaseInput.metaFields(),
  { group: "form", elements: dateMetaFields },
];
