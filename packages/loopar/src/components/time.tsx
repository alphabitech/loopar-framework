import { useState } from "react";
import BaseInput, { useBaseInput } from "@base-input";
import { parseDate, isValidDate } from "@global/date-utils";
import loopar from "loopar";

import { PickerField } from "@@date/picker-field";
import BaseTimePicker from "@@date/time-picker";

import { Clock } from "lucide-react";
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
  const [open, setOpen] = useState(false);
  const { renderInput, data={} } = useBaseInput(props);

  return renderInput(field => {
    const initialHour = toHHmm(field.value);
    const display = field.value ? loopar.dateUtils.getTime(field.value, "DB") : null;

    // A time field holds a wall time ("HH:mm:ss"), not a Date: a Date is
    // sent as a UTC instant and the server read it as "2026-12-08T01:…".
    const setTimeHandler = (val?) => {
      const result = loopar.dateUtils.getTime(val, "DB");
      field.onChange({ target: { value: result } });
    };

    const clearHandler = () => field.onChange({ target: { value: null } });

    return (
      <PickerField
        data={data}
        text={display}
        placeholder={__("Pick a Time")}
        icon={<Clock />}
        onClear={clearHandler}
        open={open}
        onOpenChange={setOpen}
      >
        <BaseTimePicker value={initialHour} handleChange={setTimeHandler}/>
      </PickerField>
    )
  })
}

TimePicker.metaFields = () => BaseInput.metaFields();
