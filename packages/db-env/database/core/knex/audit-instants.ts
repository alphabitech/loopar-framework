/**
 * The columns the database's clock writes (`now()`): when a row was created,
 * changed and deleted. They are instants, not wall times of the business as
 * the date_time fields are, so they are read as such in every engine.
 */
const AUDIT_INSTANTS = new Set(['__created_at__', '__updated_at__', '__deleted_at__']);

export const isAuditInstant = (column: string) => AUDIT_INSTANTS.has(column);

/** SQLite's CURRENT_TIMESTAMP: UTC, without saying so. */
const SQLITE_NOW = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

export const sqliteInstant = (value: unknown) =>
  typeof value === 'string' && SQLITE_NOW.test(value) ? `${value.replace(' ', 'T')}Z` : value;
