import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallToInstant, instantToWall, formatInZone } from '../../packages/loopar/core/global/wall-time.ts';

const NY = 'America/New_York';

test('a wall time is read in the given zone, not the server\'s', () => {
  assert.equal(wallToInstant('2026-12-02 15:00:00', NY).toISOString(), '2026-12-02T20:00:00.000Z');
  assert.equal(wallToInstant('2026-07-04 09:30', NY).toISOString(), '2026-07-04T13:30:00.000Z');
  assert.equal(wallToInstant('2026-12-02 15:00:00', 'America/Tegucigalpa').toISOString(), '2026-12-02T21:00:00.000Z');
});

test('instants pass through; unreadable values are null', () => {
  assert.equal(wallToInstant('2026-12-02T20:00:00.000Z', NY).toISOString(), '2026-12-02T20:00:00.000Z');
  assert.equal(wallToInstant('not a date', NY), null);
  assert.equal(wallToInstant('', NY), null);
});

test('an instant becomes the wall time of the zone', () => {
  const instant = new Date('2026-12-02T20:00:00Z');
  assert.equal(instantToWall(instant, NY), '2026-12-02 15:00:00');
  assert.equal(instantToWall(instant, 'UTC'), '2026-12-02 20:00:00');
});

test('round trip across daylight saving changes', () => {
  for (const wall of ['2026-03-08 12:00:00', '2026-11-01 12:00:00', '2026-06-15 08:45:00']) {
    assert.equal(instantToWall(wallToInstant(wall, NY), NY), wall);
  }
});

test('formatted with the zone name', () => {
  assert.match(formatInZone(new Date('2026-12-02T20:00:00Z'), NY), /3:00 PM EST$/);
});
