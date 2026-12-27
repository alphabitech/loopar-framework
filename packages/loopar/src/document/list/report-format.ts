import { bucketDays } from "@global/date-buckets";
import { filterKey, RANGE_SEPARATOR } from "@global/list-filters";
import { formatNumber, formatCurrency, regional, safeLocale } from "@global/format";
import { __ } from "@global/i18n";

/** How reports write their groups and figures: the list's report view and the data reports. */

// Labels are functions: translated on render, in the page's language.
export const GRAIN_LABEL = {
  day: () => __("Day"), week: () => __("Week"), month: () => __("Month"), quarter: () => __("Quarter"), year: () => __("Year"),
};

/** A time bucket (global/date-buckets.ts) as people read it. */
export function bucketLabel(key?, grain?) {
  const locale = safeLocale(regional().locale);
  const text = (day?, options?) => new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`));
  try {
    if (grain === "year") return key;
    if (grain === "quarter") { const [year, quarter] = key.split("-Q"); return `Q${quarter} ${year}`; }
    if (grain === "month") return text(`${key}-01`, { month: "short", year: "numeric" });
    if (grain === "week") return __("Week of {0}", [text(key, { month: "short", day: "numeric", year: "numeric" })]);
    return text(key, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return key;
  }
}

/** What a group key reads as: its label, its time bucket, or the key itself; null when empty. */
export function groupText(group?, key?, label?) {
  if (key === "" || key === null || key === undefined) return null;
  if (label !== null && label !== undefined && label !== "") return String(label);
  return group.grain ? bucketLabel(key, group.grain) : String(key);
}

export const formatValue = (value?, format?) => {
  if (value === null || value === undefined) return "—";
  if (format === "percent") return `${formatNumber(Number(value) * 100, { maximumFractionDigits: 1 })}%`;
  return format === "currency" ? formatCurrency(value) : formatNumber(value, { maximumFractionDigits: 2 });
};

/** The list filter that selects the records of one group. */
export function groupFilter(group?, key?) {
  if (key === "") return [filterKey(group.field, "empty"), "1"];
  if (group.grain) {
    const days = bucketDays(key, group.grain);
    return days ? [filterKey(group.field, "between"), days.join(RANGE_SEPARATOR)] : null;
  }
  return [filterKey(group.field, "eq"), key];
}
