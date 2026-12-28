import { format } from "date-fns";
import type { DayPicker } from "react-day-picker";
import type { ComponentProps } from "react";
import { regional, safeLocale, formatDate } from "@global/format";
import { __ } from "@global/i18n";

/** 0 (Sunday) … 6: first day of the week where the user is. Browser only. */
export function localeWeekStart() {
  try {
    const locale = new Intl.Locale(navigator.language);
    const info = typeof (locale as any).getWeekInfo === "function" ? (locale as any).getWeekInfo() : (locale as any).weekInfo;
    return info?.firstDay ? info.firstDay % 7 : 0;
  } catch {
    return 0;
  }
}

type CalendarLocale = Pick<ComponentProps<typeof DayPicker>, "formatters" | "labels" | "weekStartsOn">;

/**
 * The calendar's texts in the active language: month and weekday names from
 * Intl (any language, no locale files to bundle), the rest from `__`.
 */
export function calendarLocale(): CalendarLocale {
  const locale = safeLocale(regional().locale);
  const named = (options: Intl.DateTimeFormatOptions) => {
    const names = new Intl.DateTimeFormat(locale, options);
    return (date: Date) => {
      const name = names.format(date).replace(/\.$/, "");
      return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
    };
  };
  const month = named({ month: "short" });
  const weekday = named({ weekday: "short" });
  const fullWeekday = named({ weekday: "long" });
  const monthYear = named({ month: "long", year: "numeric" });
  const fullDay = named({ dateStyle: "full" });

  return {
    weekStartsOn: localeWeekStart() as CalendarLocale["weekStartsOn"],
    formatters: {
      formatMonthDropdown: month,
      formatWeekdayName: (date) => Array.from(weekday(date)).slice(0, 2).join(""),
    },
    labels: {
      labelPrevious: () => __("Previous month"),
      labelNext: () => __("Next month"),
      labelMonthDropdown: () => __("Month"),
      labelYearDropdown: () => __("Year"),
      labelNav: () => __("Calendar navigation"),
      labelGrid: monthYear,
      labelWeekday: fullWeekday,
      labelDayButton: (date, modifiers) => [
        modifiers.today && __("Today"),
        fullDay(date),
        modifiers.selected && __("Selected"),
      ].filter(Boolean).join(", "),
    },
  };
}

/** A picked day as the field shows it ("December 27, 2026" / "27 de diciembre de 2026"). */
export const dayText = (date: Date) => formatDate(format(date, "yyyy-MM-dd"), "long");
