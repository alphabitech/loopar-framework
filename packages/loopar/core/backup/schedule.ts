'use strict';

import { businessClock, businessInstant } from '../global/date-utils.ts';

const DAY_INDEX = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };

/**
 * The most recent moment Backup Settings asked for a backup (the
 * business's time): today's (or yesterday's) `at` for daily, the last `weekday` at `at`
 * for weekly. `settings.time_zone`: the Company's, when it is read outside its
 * tenant (the manager). A scheduled backup older than this slot means one is due.
 */
export function lastSlot(settings, now = new Date()) {
  const [h, m] = String(settings.at || '02:30').split(':').map(Number);
  const clock = businessClock(now, settings.time_zone || undefined);
  const slot = new Date(clock);
  slot.setHours(h || 0, m || 0, 0, 0);
  if (settings.frequency === 'weekly') {
    const target = DAY_INDEX[String(settings.weekday || 'sun').slice(0, 3).toLowerCase()] ?? 0;
    slot.setDate(slot.getDate() - ((slot.getDay() - target + 7) % 7));
    if (slot > clock) slot.setDate(slot.getDate() - 7);
  } else if (slot > clock) {
    slot.setDate(slot.getDate() - 1);
  }
  return businessInstant(slot, settings.time_zone || undefined);
}
