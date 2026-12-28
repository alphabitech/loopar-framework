import loopar from "loopar";
import { parseDate, isValidDate } from "@global/date-utils";

/** Years the year picker offers before and after today when the field has no limit. */
const YEARS_BACK = 100;
const YEARS_AHEAD = 50;

/**
 * What a date field lets the user reach, from its min_date / max_date /
 * disable_past_dates / disable_future_dates: the days that can't be picked and
 * the months the calendar navigates (the range of its month and year pickers).
 * The month of `value` is always reachable, even when the limits leave it out.
 */
export function dateLimits(data: Record<string, any>, value: Date | null = null) {
  const today = new Date();
  const from: Date[] = [];
  const to: Date[] = [];

  if (loopar.utils.trueValue(data.disable_past_dates)) from.push(today);
  if (loopar.utils.trueValue(data.disable_future_dates)) to.push(today);
  const minDate = data.min_date ? parseDate(data.min_date) : null;
  const maxDate = data.max_date ? parseDate(data.max_date) : null;
  if (isValidDate(minDate)) from.push(minDate);
  if (isValidDate(maxDate)) to.push(maxDate);

  const disabled = [...from.map(before => ({ before })), ...to.map(after => ({ after }))];

  const year = today.getFullYear();
  const times = (dates: Date[]) => dates.map(date => date.getTime());
  let startMonth = from.length ? new Date(Math.max(...times(from))) : new Date(year - YEARS_BACK, 0, 1);
  let endMonth = to.length ? new Date(Math.min(...times(to))) : new Date(year + YEARS_AHEAD, 11, 1);
  // A limit beyond the default range (e.g. a min_date 60 years ahead).
  if (startMonth > endMonth) {
    if (to.length) startMonth = new Date(endMonth.getFullYear() - YEARS_BACK, 0, 1);
    else endMonth = new Date(startMonth.getFullYear() + YEARS_AHEAD, 11, 1);
  }
  if (value && value < startMonth) startMonth = value;
  if (value && value > endMonth) endMonth = value;

  return { disabled: disabled.length ? disabled : undefined, startMonth, endMonth };
}
