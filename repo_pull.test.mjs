import assert from 'node:assert/strict';
import { test } from 'node:test';
import { countPullStatuses, normalizeAutoPull, pullDue } from './repo_pull.mjs';

test('auto pull accepts only the fixed intervals', () => {
  assert.deepEqual(normalizeAutoPull({ enabled: true, intervalMinutes: 360 }),
    { enabled: true, intervalMinutes: 360 });
  assert.deepEqual(normalizeAutoPull({}), { enabled: false, intervalMinutes: 60 });
  assert.throws(() => normalizeAutoPull({ enabled: true, intervalMinutes: 5 }), /Chu kỳ/);
  assert.throws(() => normalizeAutoPull([]), /không hợp lệ/);
});

test('pullDue respects enabled flag and elapsed time', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  const hourly = { enabled: true, intervalMinutes: 60 };
  assert.equal(pullDue({ enabled: false, intervalMinutes: 60 }, null, now), false);
  assert.equal(pullDue(hourly, null, now), true);
  assert.equal(pullDue(hourly, '2026-12-10T09:30:00Z', now), false);
  assert.equal(pullDue(hourly, '2026-12-10T08:59:00Z', now), true);
});

test('countPullStatuses counts updated and skipped repos', () => {
  assert.deepEqual(countPullStatuses([
    { refresh: { status: 'updated' } },
    { refresh: { status: 'skipped' } },
    { refresh: { status: 'skipped' } },
    {},
    { refresh: { status: 'up_to_date' } },
  ]), { updated: 1, up_to_date: 1, skipped: 2 });
});
