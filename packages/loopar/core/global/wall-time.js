/**
 * Wall times and instants.
 *
 * `date_time` fields hold a wall time with no zone ("2026-12-02 15:00:00"):
 * what the user typed, meant in the business's time zone (the Company's
 * `time_zone`). Code that compares one with "now", sends it to another system
 * (a calendar feed, an email, a token's expiry) or writes "now" into one must
 * convert in that zone, never in the server's: a server in UTC and a company
 * in Atlanta are five hours apart.
 *
 *   const tz = await siteTimeZone();                  // core/server/i18n.ts
 *   wallToInstant("2026-12-02 15:00:00", tz)          // → Date 20:00Z (EST)
 *   instantToWall(new Date(), tz)                     // → "2026-12-02 14:31:05"
 *   formatInZone(date, tz, { timeStyle: "short" })    // → "3:00 PM EST"
 *
 * Pure Intl: usable on the server and in the browser.
 */

const WALL_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?/;

/** The server's own zone: the fallback when the Company has none. */
export const serverTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

const validZone = (timeZone) => {
  if (!timeZone) return serverTimeZone();
  try { new Intl.DateTimeFormat("en-US", { timeZone }); return timeZone; } catch { return serverTimeZone(); }
};

/** The wall-clock parts of `date` in `timeZone`. */
function partsIn(date, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(date).map((p) => [p.type, p.value]));
  return {
    y: Number(parts.year), m: Number(parts.month), d: Number(parts.day),
    h: Number(parts.hour) % 24, mi: Number(parts.minute), s: Number(parts.second),
  };
}

/** Minutes `timeZone` is ahead of UTC at instant `date` (EST → -300). */
function offsetMinutes(date, timeZone) {
  const p = partsIn(date, timeZone);
  return (Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000) / 60_000;
}

/**
 * A wall time (`"YYYY-MM-DD HH:mm[:ss]"`, a bare date = midnight) in
 * `timeZone` → the instant (Date). ISO strings with a zone (`Z`, `±hh:mm`)
 * and Dates are instants already and pass through. Null when unreadable.
 */
export function wallToInstant(value, timeZone) {
  if (value == null || value === "") return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  const text = String(value).trim();
  if (/(Z|[+-]\d{2}:?\d{2})$/i.test(text) && text.includes("T")) {
    const d = new Date(text);
    return isNaN(d.getTime()) ? null : d;
  }
  const m = WALL_RE.exec(text);
  if (!m) return null;
  const zone = validZone(timeZone);
  const [y, mo, d, h = 0, mi = 0, s = 0] = m.slice(1).map((v) => Number(v || 0));
  const asUtc = Date.UTC(y, mo - 1, d, h, mi, s);
  // The zone's offset at that moment; once more around a DST change.
  let instant = asUtc - offsetMinutes(new Date(asUtc), zone) * 60_000;
  instant = asUtc - offsetMinutes(new Date(instant), zone) * 60_000;
  return new Date(instant);
}

/** An instant → its wall time in `timeZone`, as stored: "YYYY-MM-DD HH:mm:ss". */
export function instantToWall(date = new Date(), timeZone) {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return null;
  const p = partsIn(d, validZone(timeZone));
  const pad = (n) => String(n).padStart(2, "0");
  return `${p.y}-${pad(p.m)}-${pad(p.d)} ${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}`;
}

/** An instant as text in `timeZone` (Intl options; default: full date, short time and the zone). */
export function formatInZone(date, timeZone, options = null, locale = "en-US") {
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat(locale, {
    timeZone: validZone(timeZone),
    ...(options || { dateStyle: "full", timeStyle: "short" }),
  }).format(d) + (options ? "" : ` ${zoneName(d, timeZone, locale)}`);
}

/** Short name of the zone at that instant ("EST", "GMT-6"). */
export function zoneName(date, timeZone, locale = "en-US") {
  const part = new Intl.DateTimeFormat(locale, { timeZone: validZone(timeZone), timeZoneName: "short" })
    .formatToParts(date instanceof Date ? date : new Date(date)).find((p) => p.type === "timeZoneName");
  return part?.value || "";
}
