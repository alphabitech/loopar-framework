import { format as Format, setHours, setMinutes, setSeconds } from 'date-fns';
import { instantToWall, wallToInstant } from './wall-time.ts';
import { regional } from './format.ts';

// 'YYYY-MM-DD' (optionally with a time, no zone): `new Date()` reads a bare
// date as UTC midnight, which west of UTC is the previous local day — every
// save of a record moved its dates one day back. Read it as a local date.
// Values with a zone (ISO 'Z' / offset) are real instants: parsed as such.
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?$/;
const localDate = (value: any) => {
  const m = typeof value === "string" && value.match(DATE_ONLY);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(value);
};

// Like `localDate` but keeps the time: 'YYYY-MM-DD', 'YYYY-MM-DD HH:mm[:ss[.ms]]'
// and 'YYYY-MM-DDTHH:mm…' without a zone are local wall-clock values. Safari
// returns Invalid Date for the space-separated form, so it is never handed to
// `new Date()`. Anything else (Date, timestamp, ISO with zone) is a real instant.
const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3})\d*)?)?)?$/;
const parseDate = (value: any) => {
  if (value instanceof Date) return new Date(value.getTime());
  const m = typeof value === "string" && value.trim().match(LOCAL_DATE_TIME);
  if (m) {
    return new Date(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0), +(m[7] || "0").padEnd(3, "0"));
  }
  return new Date(value);
};

const isValidDate = (date: unknown): date is Date => date instanceof Date && !isNaN(date.getTime());

const getDate = (date: any = new Date(), format?: string) => {
  if(!date) return null;

  if(format){
    if(typeof date !== "string" && typeof date !== "object") return null;

    date = localDate(date);
    if(isNaN(date.getTime())) return null;

    return Format(date, format === "DB" ? 'yyyy-MM-dd' : format);
  }

  return typeof date === "object" ? date : localDate(date);
}

const getDateTime = (date: any = new Date(), format?: string) => {
  if (!date) return null;

  if (format === "DB") {
    if (typeof date !== "string" && typeof date !== "object") return null;
    // A wall time (no zone) is stored as it is.
    const m = typeof date === "string" && date.trim().match(LOCAL_DATE_TIME);
    if (m) return `${m[1]}-${m[2]}-${m[3]} ${m[4] || "00"}:${m[5] || "00"}:${m[6] || "00"}`;
    // An instant (a Date, "now", an ISO with zone) is stored as the wall
    // time of the business's zone (the Company's), not the server's.
    const d = new Date(date);
    if (isNaN(d.getTime())) return null;
    return instantToWall(d, regional().timeZone);
  }

  if (format) {
    if (typeof date !== "string" && typeof date !== "object") return null;

    date = new Date(date);
    if(isNaN(date.getTime())) return null;

    return Format(date, format);
  }

  return typeof date === "object" ? date : new Date(date);
}

const getTime = (date: any = new Date(), format?: string) => {
  if(!date || date == "Invalid Date") return null;
  let time = typeof date === "string" ? new Date(date) : date;

  if(typeof date === "string"){
    if(time == "Invalid Date"){
      const [hours, minutes, seconds] = date.split(":");
    
      if(hours && minutes){
        time = new Date();
        time = setHours(time, Number(hours));
        time = setMinutes(time, Number(minutes));
        //time = setSeconds(time, "00");
      }else{
        time = null;
      }
    }
  }

  time = setSeconds(time, 0);
  
  if (format) {
    format = format === "DB" ? 'HH:mm:ss' : format;

    return Format(time, format);
  }

  return time;
}

// ---- the business's clock ---------------------------------------------------
// "Now", "today" and any schedule are the business's (the Company's time zone),
// never the server's: a server in UTC is already on tomorrow at 7 PM in New York.

/** An instant (now) as the wall time a date_time field stores: "YYYY-MM-DD HH:mm:ss". */
const businessNow = (date: Date = new Date()) => instantToWall(date, regional().timeZone);

/** The business's day: "YYYY-MM-DD". */
const businessToday = (date: Date = new Date()) => businessNow(date).slice(0, 10);

/**
 * A Date whose own fields (getHours, getDate…) are the business's: to work out
 * calendar steps. It is not an instant; back to one with businessInstant().
 */
const businessClock = (date: Date = new Date(), timeZone = regional().timeZone) => parseDate(instantToWall(date, timeZone));

/** A stored date_time (or a businessClock() Date) → the instant it stands for, or null. */
const businessInstant = (value: any, timeZone = regional().timeZone) =>
  wallToInstant(value instanceof Date ? Format(value, "yyyy-MM-dd HH:mm:ss") : value, timeZone);

export {
  businessNow,
  businessToday,
  businessClock,
  businessInstant,
  parseDate,
  isValidDate,
  getDate,
  getDateTime,
  getTime
}