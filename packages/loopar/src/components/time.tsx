import { Show } from "solid-js";
import BaseInput, { useBaseInput } from "@base-input";
import { parseDate, isValidDate } from "@global/date-utils";
import loopar from "loopar";
import { cn } from "@cn/lib/utils";
import { buttonVariants } from "@cn/components/ui/button";
import { FormControl, FormDescription } from "@cn/components/ui/form";
import { Popover, PopoverContent, PopoverTrigger } from "@cn/components/ui/popover";
import { FormLabel } from "./input/index.ts";
import BaseTimePicker from "@@date/time-picker";
import { Clock } from "@@tools/icons";
import { __ } from "@global/i18n";

const toHHmm = (val?) => {
  if (!val) return "00:00";
  if (typeof val === "string" && /^\d{1,2}:\d{2}/.test(val)) return val.slice(0, 5);
  const d = parseDate(val);
  return isValidDate(d)
    ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`
    : "00:00";
};

export default function TimePicker(props?) {
  const { renderInput, data } = useBaseInput(props);

  return renderInput((field) => {
    const display = () => (field.value ? loopar.dateUtils.getTime(field.value, "DB") : null);

    // A time field holds a wall time ("HH:mm:ss"), not a Date: a Date is
    // sent as a UTC instant and the server read it as "2026-12-08T01:…".
    const setTime = (val: string) => field.onChange({ target: { value: loopar.dateUtils.getTime(val, "DB") } });

    return (
      <div class="flex flex-col">
        <FormLabel {...props} field={field} />
        <Popover placement="bottom-start">
          <FormControl>
            <PopoverTrigger
              as="button"
              type="button"
              class={cn(buttonVariants({ variant: "field" }), "w-full pl-3 text-left font-normal sm:w-[240px]", !display() && "text-muted-foreground")}
            >
              <Show when={display()} fallback={<span>{__("Pick a Time")}</span>}>{(d) => d()}</Show>
              <Clock class="ml-auto h-4 w-4 opacity-50" />
            </PopoverTrigger>
          </FormControl>
          <PopoverContent class="w-auto p-0">
            <BaseTimePicker value={toHHmm(field.value)} handleChange={setTime} />
          </PopoverContent>
        </Popover>
        <Show when={data.description}>
          <FormDescription>{data.description}</FormDescription>
        </Show>
      </div>
    );
  });
}

TimePicker.metaFields = () => BaseInput.metaFields();
