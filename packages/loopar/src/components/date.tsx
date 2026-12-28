import { useState } from "react";
import BaseInput, { useBaseInput } from "@base-input";
import { format } from 'date-fns';
import { parseDate, isValidDate } from "@global/date-utils";

import { Calendar } from "@cn/components/ui/calendar"
import { PickerField } from "@@date/picker-field";
import { dateLimits } from "@@date/date-limits";
import { calendarLocale, dayText } from "@@date/calendar-locale";
import { CalendarIcon } from "lucide-react";
import { __ } from "@global/i18n";

export default function DatePicker(props?) {
  const [open, setOpen] = useState(false);
  const { renderInput, data } = useBaseInput(props);

  return renderInput(field => {
    const parsed = field.value ? parseDate(field.value) : null;
    const isValid = isValidDate(parsed);
    const fieldDate = isValid ? parsed : null;

    const limits = dateLimits(data, fieldDate);

    const setDateHandler = (val?) => {
      // A pick ends the task; clicking the selected day again keeps it.
      setOpen(false);
      if (!val) return;
      const newDate = parseDate(val);
      const date = fieldDate ? new Date(fieldDate) : new Date();
      // One call: separate setMonth/setDate overflow (Jan 31 → Feb → Mar 3).
      date.setFullYear(newDate.getFullYear(), newDate.getMonth(), newDate.getDate());

      // A date field holds the picked calendar day ("yyyy-MM-dd"): a Date is
      // sent as a UTC instant, which is already the next day in the evening.
      field.onChange({ target: { value: format(date, "yyyy-MM-dd") } });
    }

    const clearHandler = () => field.onChange({ target: { value: null } });

    return (
      <PickerField
        data={data}
        text={fieldDate && dayText(fieldDate)}
        placeholder={__("Pick a date")}
        icon={<CalendarIcon />}
        onClear={clearHandler}
        open={open}
        onOpenChange={setOpen}
      >
        <Calendar
          mode="single"
          selected={fieldDate ?? undefined}
          onSelect={setDateHandler}
          defaultMonth={fieldDate ?? undefined}
          captionLayout="dropdown"
          {...calendarLocale()}
          {...limits}
          autoFocus
        />
      </PickerField>
    )
  });
}

DatePicker.metaFields = () => [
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