import loopar from "loopar";
import { parseDate, isValidDate } from "@global/date-utils";
import type { DayMatcher } from "@cn/components/ui/calendar";

/** Days a date field can't take: its past/future switches and its min/max dates. */
export const disabledDays = (data: Record<string, any>): DayMatcher[] | undefined => {
  const days: DayMatcher[] = [];
  if (loopar.utils.trueValue(data.disable_past_dates)) days.push({ before: new Date() });
  if (loopar.utils.trueValue(data.disable_future_dates)) days.push({ after: new Date() });
  const minDate = data.min_date ? parseDate(data.min_date) : null;
  const maxDate = data.max_date ? parseDate(data.max_date) : null;
  if (isValidDate(minDate)) days.push({ before: minDate });
  if (isValidDate(maxDate)) days.push({ after: maxDate });
  return days.length ? days : undefined;
};

/** The field's value as a Date, or null when it holds none. */
export const fieldDate = (value: unknown): Date | null => {
  if (!value) return null;
  const parsed = parseDate(value);
  return isValidDate(parsed) ? parsed : null;
};

export const dateMetaFields = {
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
};
