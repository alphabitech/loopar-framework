'use strict';

import { BaseDocument, loopar } from 'loopar';
import { multipleValues } from 'loopar/core/global/element-definition';
import { CALENDAR, DEFAULT_CALENDAR, REMINDER_MINUTES, toDateTime, addMinutes } from '../../calendar.ts';
import type { FieldsOf } from 'loopar/core/global/definition-types';
import type entityDefinition from './event.def.ts';

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');
const truthy = (value) => [1, '1', true, 'true'].includes(value);
const REPEATS = ['None', 'Daily', 'Weekly', 'Monthly', 'Yearly'];
const REMINDERS = ['None', ...Object.keys(REMINDER_MINUTES)];
/** What the managing record writes: nobody else changes these on a managed event. */
const MANAGED_FIELDS = [
  'title', 'location', 'description', 'contact_name', 'contact_email', 'assigned_to',
  'document', 'document_name', 'conference_url', 'managed_by', 'managed_by_name',
];
const WHEN_FIELDS = ['starts_at', 'ends_at', 'all_day'];
/** Same stored value? Date-times, switches and user lists compare by meaning, not by shape. */
function same(field, a, b) {
  if (field === 'starts_at' || field === 'ends_at') return toDateTime(a) === toDateTime(b);
  if (field === 'all_day') return truthy(a) === truthy(b);
  if (field === 'assigned_to') return JSON.stringify(multipleValues(a).map(String).sort()) === JSON.stringify(multipleValues(b).map(String).sort());
  return clean(a) === clean(b);
}

/**
 * Event: something that happens at a time — a visit, a meeting, a class, a
 * delivery. It belongs to a Calendar (its color) and may be related to any
 * record through `document` / `document_name` (the record it was scheduled
 * from; see ../../calendar.ts).
 *
 * Times are wall-clock (`YYYY-MM-DD HH:mm:ss`). An all-day event keeps
 * midnight on both ends, and its end is the last day it covers.
 *
 * `repeat` (+ `repeat_interval`, `repeat_days`, `repeat_until`) makes it
 * recurring: one record, drawn once per repetition by the calendar.
 *
 * `assigned_to` are the users it is for; `reminder` emails them before each
 * occurrence (job "event-reminders"), and `reminded_for` keeps the start of
 * the last occurrence already reminded.
 *
 * A managed event (`source` "Managed") belongs to another record — a
 * meeting — named by `managed_by` / `managed_by_name`. That record writes it
 * (`Event.manage(...)`, flag `__FROM_MANAGER__`); anyone else only moves it,
 * and moving it reschedules the record: its class answers
 * `rescheduleFromEvent({ starts_at, ends_at, all_day }, user)`.
 */
/** The entity's fields, read by TypeScript from its definition (event.def.ts). */
export default interface Event extends FieldsOf<typeof entityDefinition> {}

export default class Event extends BaseDocument {
  /** Saved by the calendar manager / a booking, not by hand. */
  declare __FROM_MANAGER__?: boolean;
  declare __FROM_BOOKING__?: boolean;
  constructor(props) {
    super(props);
  }

  /**
   * Creates or updates the event `name` on behalf of the record it belongs to
   * (`managed_by` / `managed_by_name` in `values`). Returns the event.
   */
  static async manage(name, values) {
    const exists = name && await loopar.db.getValue('Event', 'name', name, { ifNotFound: null });
    const event = exists ? await loopar.getDocument('Event', name) : await loopar.newDocument('Event', {});
    Object.assign(event, values);
    event.__FROM_MANAGER__ = true;
    await event.save({ validate: false });
    return event;
  }

  /**
   * A managed event changed by someone other than its record: only its time
   * may change, and that reschedules the record first (it says no when the
   * user may not, or when it can't move).
   */
  async #guardManaged(stored) {
    const changed = MANAGED_FIELDS.filter((f) => f in this && !same(f, this[f], stored[f]));
    if (changed.length) {
      loopar.throw({ status: 409, title: 'Event', message: `This event is kept by ${stored.managed_by} ${stored.managed_by_name}: change it there.` });
    }
    const moved = WHEN_FIELDS.some((f) => !same(f, this[f], stored[f]));
    if (!moved) return;
    const manager = await loopar.getDocument(stored.managed_by, stored.managed_by_name, null, { ifNotFound: null }).catch(() => null);
    if (!manager || typeof manager.rescheduleFromEvent !== 'function') {
      loopar.throw({ status: 409, title: 'Event', message: `This event is kept by ${stored.managed_by} ${stored.managed_by_name}: change it there.` });
    }
    await manager.rescheduleFromEvent({ starts_at: this.starts_at, ends_at: this.ends_at, all_day: this.all_day }, loopar.auth?.user?.());
  }

  /** The calendar also needs who keeps a managed event (it asks before moving the record). */
  async calendarRows(options: Record<string, any> = {}) {
    const result = await super.calendarRows(options);
    const managed = (result?.rows || []).filter((r) => r.source === 'Managed').map((r) => r.name);
    if (managed.length) {
      const owners = await loopar.db.query('Event').whereIn('name', managed).select('name', 'managed_by', 'managed_by_name', 'conference_url');
      const byName = new Map<string, Record<string, any>>(owners.map((o) => [o.name, o]));
      for (const row of result.rows) Object.assign(row, byName.get(row.name) ? { ...byName.get(row.name), name: row.name } : {});
    }
    return result;
  }

  async beforeSave() {
    // A managed event: its record writes it; anyone else may only move it (which moves the record).
    const stored = this.__IS_NEW__ ? null
      : await loopar.db.getRow('Event', this.__DOCUMENT_NAME__ || this.name, ['source', 'managed_by', 'managed_by_name', ...MANAGED_FIELDS, ...WHEN_FIELDS]);
    const managed = this.__FROM_MANAGER__ === true || (stored?.source === 'Managed' && !!stored.managed_by);

    this.title = clean(this.title);
    if (!this.title) loopar.throw('The event needs a title.');

    let start = toDateTime(this.starts_at);
    if (!start) loopar.throw('The event needs a start.');
    let end = toDateTime(this.ends_at);

    this.all_day = truthy(this.all_day) ? 1 : 0;
    if (this.all_day) {
      start = `${start.slice(0, 10)} 00:00:00`;
      end = `${(end && end > start ? end : start).slice(0, 10)} 00:00:00`;
    } else {
      if (end && end < start) loopar.throw('"Ends" must be after "Starts".');
      if (!end || end === start) end = addMinutes(start, 60);
    }
    this.starts_at = start;
    this.ends_at = end;

    // Recurrence: without a frequency the event happens once and keeps no leftovers.
    this.repeat = REPEATS.includes(this.repeat) ? this.repeat : 'None';
    if (this.repeat === 'None') {
      this.repeat_interval = 1;
      this.repeat_days = '[]';
      this.repeat_until = null;
    } else {
      this.repeat_interval = Math.min(999, Math.max(1, parseInt(this.repeat_interval, 10) || 1));
      if (this.repeat !== 'Weekly') this.repeat_days = '[]';
      const until = toDateTime(this.repeat_until);
      if (until && until.slice(0, 10) < start.slice(0, 10)) loopar.throw('"Until" must be on or after the start.');
      this.repeat_until = until ? until.slice(0, 10) : null;
    }

    if (managed && this.__FROM_MANAGER__ !== true) await this.#guardManaged(stored);

    this.reminder = REMINDERS.includes(this.reminder) ? this.reminder : 'None';
    // Where the event came from: only the booking flow says "Booking" (../../calendar.ts).
    // The form can't change it: a new event is a booking only when the flow says
    // so, and a stored one keeps what it was.
    const booked = this.__IS_NEW__ ? this.__FROM_BOOKING__ === true : stored?.source === 'Booking';
    this.source = managed ? 'Managed' : (booked ? 'Booking' : 'Manual');
    if (!managed) {
      this.managed_by = null;
      this.managed_by_name = null;
    }
    this.conference_url = clean(this.conference_url) || null;
    if (this.conference_url && !/^https?:\/\//i.test(this.conference_url)) loopar.throw('"Video call link" must start with http:// or https://.');

    this.calendar = clean(this.calendar) || null;
    if (!this.calendar && await loopar.db.getRow(CALENDAR, DEFAULT_CALENDAR, ['name'])) this.calendar = DEFAULT_CALENDAR;

    this.document = clean(this.document) || null;
    this.document_name = clean(this.document_name) || null;
    if (this.document && !loopar.getRef(this.document)) loopar.throw(`${this.document} is not an entity of this site.`);
  }
}
