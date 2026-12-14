import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dueStatus} from '../src/lib/due.ts';

test('dueStatus: overdue, due soon (today to two days out), or later', () => {
  assert.equal(dueStatus('2026-12-12', '2026-12-14').kind, 'overdue');
  assert.deepEqual(dueStatus('2026-12-14', '2026-12-14'), {kind: 'soon', label: 'Due today'});
  assert.deepEqual(dueStatus('2026-12-15', '2026-12-14'), {kind: 'soon', label: 'Due tomorrow'});
  assert.equal(dueStatus('2026-12-16', '2026-12-14').kind, 'soon');
  assert.equal(dueStatus('2026-12-17', '2026-12-14').kind, 'later');
  assert.equal(dueStatus('2027-01-01', '2026-12-31').label, 'Due tomorrow');   // across a year
});
