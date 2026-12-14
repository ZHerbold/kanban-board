import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paperAge} from '../src/lib/age.ts';

test('paperAge: fresh for under 3 days, aging from 3, old from 7', () => {
  const now = Date.parse('2026-12-14T12:00:00Z');
  assert.deepEqual(paperAge('2026-12-14T09:00:00Z', now), {age: 'fresh', days: 0});
  assert.equal(paperAge('2026-12-11T13:00:00Z', now).age, 'fresh');   // 2 days 23 hours
  assert.deepEqual(paperAge('2026-12-11T12:00:00Z', now), {age: 'aging', days: 3});
  assert.deepEqual(paperAge('2026-12-07T12:00:00Z', now), {age: 'old', days: 7});
});
