import { useState } from "react";
import BaseInput, { useBaseInput } from "@base-input";
import { format } from 'date-fns';
import { parseDate, isValidDate } from "@global/date-utils";

import { Calendar } from "@cn/components/ui/calendar"
import { PickerField } from "@@date/picker-field";
import TimePicker from "@@date/time-picker";
import { dateLimits } from "@@date/date-limits";
import { calendarLocale } from "@@date/calendar-locale";
import { CalendarIcon, TimerIcon } from "lucide-react";
import { Tabs as BaseTabs, TabsContent, TabsList, TabsTrigger } from "@cn/components/ui/tabs";
import { formatDateTime } from "@global/format";
import { __ } from "@global/i18n";

export default function DateTime(props?) {
  const [open, setOpen] = useState(false);
  const { renderInput, data } = useBaseInput(props);

  return renderInput(field => {
    const parsed = field.value ? parseDate(field.value) : null;
    const isValid = isValidDate(parsed);
    const baseDate = isValid ? parsed : null;
    const initialHour = isValid ? format(parsed, "HH:mm") : "00:00";

    const limits = dateLimits(data, baseDate);

    // The value is a wall time ("2026-12-02 15:00:00"): what the user picked,
    // in the business's time zone — never an instant of the browser's zone.
    const setTimeHandler = (val?) => {
      const [hours, minutes] = val.split(":").map(v => parseInt(v) || 0);
      const date = baseDate ? new Date(baseDate) : new Date();
      date.setHours(hours);
      date.setMinutes(minutes);
      date.setSeconds(0);

      field.onChange({target: { value: format(date, "yyyy-MM-dd HH:mm:ss") }});
    };

    const setDateHandler = (val?) => {
      if (!val) return;
      const newDate = parseDate(val);
      const date = baseDate ? new Date(baseDate) : new Date();
      // One call: separate setMonth/setDate overflow (Jan 31 → Feb → Mar 3).
      date.setFullYear(newDate.getFullYear(), newDate.getMonth(), newDate.getDate());

      field.onChange({target: { value: format(date, "yyyy-MM-dd HH:mm:ss") }});
    }

    const clearHandler = () => field.onChange({ target: { value: null } });

    return (
      <PickerField
        data={data}
        text={baseDate && formatDateTime(format(baseDate, "yyyy-MM-dd HH:mm:ss"))}
        placeholder={__("Pick a date & time")}
        icon={<CalendarIcon />}
        onClear={clearHandler}
        open={open}
        onOpenChange={setOpen}
      >
        <BaseTabs className="w-[280px]" defaultValue="calendar">
          <TabsList className="flex justify-between">
            <TabsTrigger className="w-full" value="calendar"><CalendarIcon /></TabsTrigger>
            <TabsTrigger className="w-full" value="time"><TimerIcon /></TabsTrigger>
          </TabsList>
          <TabsContent value="calendar">
            <Calendar
              mode="single"
              selected={baseDate ?? undefined}
              onSelect={setDateHandler}
              defaultMonth={baseDate ?? undefined}
              captionLayout="dropdown"
              {...calendarLocale()}
              {...limits}
              autoFocus
              className="w-full"
            />
          </TabsContent>
          <TabsContent value="time">
            <div className="flex flex-col flex-wrap items-start gap-2 @md:flex-row w-full">
            <TimePicker value={initialHour} handleChange={setTimeHandler} />
            </div>
          </TabsContent>
        </BaseTabs>
      </PickerField>
    )
  })
}

DateTime.metaFields = () => [
  ...BaseInput.metaFields(),
  {
    group: "form",
    elements: {
      min_date: {
        element: DATE,
        data: { description: "Earliest selectable date. Leave empty for no lower limit." },
      },
      max_date: {
        element: DATE,
        data: { description: "Latest selectable date. Leave empty for no upper limit." },
      },
      disable_past_dates: {
        element: SWITCH,
        data: { description: "Disallow picking dates before today." },
      },
      disable_future_dates: {
        element: SWITCH,
        data: { description: "Disallow picking dates after today." },
      },
    },
  },
];