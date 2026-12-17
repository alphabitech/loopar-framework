import { Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import { format } from "date-fns";
import { parseDate } from "@global/date-utils";
import { cn } from "@cn/lib/utils";
import { buttonVariants } from "@cn/components/ui/button";
import { Calendar } from "@cn/components/ui/calendar";
import { FormControl, FormDescription } from "@cn/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@cn/components/ui/tabs";
import { FormLabel } from "./input/index.ts";
import TimePicker from "@@date/time-picker";
import { CalendarIcon, TimerIcon } from "@@tools/icons";
import { __ } from "@global/i18n";
import { disabledDays, fieldDate, dateMetaFields } from "@@date/date-bounds";

export default function DateTime(props?) {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => {
    const date = () => fieldDate(field.value);
    const hour = () => (date() ? format(date()!, "HH:mm") : "00:00");

    // The value is a wall time ("2026-12-02 15:00:00"): what the user picked,
    // in the business's time zone — never an instant of the browser's zone.
    const write = (next: Date) => field.onChange({ target: { value: format(next, "yyyy-MM-dd HH:mm:ss") } });

    const setTime = (val: string) => {
      const [hours, minutes] = val.split(":").map((v) => parseInt(v) || 0);
      const next = date() ? new Date(date()!) : new Date();
      next.setHours(hours, minutes, 0);
      write(next);
    };

    const setDate = (val?: Date) => {
      if (!val) return;
      const picked = parseDate(val);
      const next = date() ? new Date(date()!) : new Date();
      // One call: separate setMonth/setDate overflow (Jan 31 → Feb → Mar 3).
      next.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
      write(next);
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
              <Show when={date()} fallback={<span>{__("Pick a date & time")}</span>}>
                {(d) => format(d(), "PPP HH:mm")}
              </Show>
              <CalendarIcon class="ml-auto h-4 w-4 opacity-50" />
            </PopoverTrigger>
          </FormControl>
          <PopoverContent class="w-auto p-0">
            <Tabs class="w-[280px]" defaultValue="calendar">
              <TabsList class="flex justify-between">
                <TabsTrigger class="w-full" value="calendar"><CalendarIcon /></TabsTrigger>
                <TabsTrigger class="w-full" value="time"><TimerIcon /></TabsTrigger>
              </TabsList>
              <TabsContent value="calendar">
                <Calendar mode="single" selected={date()} onSelect={setDate} disabled={disabledDays(data)} autoFocus class="w-full" />
              </TabsContent>
              <TabsContent value="time">
                <div class="flex w-full flex-col flex-wrap items-start gap-2 @md:flex-row">
                  <TimePicker value={hour()} handleChange={setTime} />
                </div>
              </TabsContent>
            </Tabs>
          </PopoverContent>
        </Popover>
        <Show when={data.description}>
          <FormDescription>{data.description}</FormDescription>
        </Show>
      </div>
    );
  });
}

DateTime.metaFields = () => [
  ...BaseInput.metaFields(),
  { group: "form", elements: dateMetaFields },
];
