import {test} from 'node:test';
import assert from 'node:assert/strict';
import {laneOf, moveItem} from '../src/lib/reorder.ts';

const lanes = {todo: ['a', 'b', 'c'], doing: [], done: ['d']};

test('reorders inside a lane', () => {
  assert.deepEqual(moveItem(lanes, 'c', 'todo', 0).todo, ['c', 'a', 'b']);
});

test('moves across lanes, including into an empty lane', () => {
  const next = moveItem(lanes, 'b', 'doing', 0);
  assert.deepEqual(next, {todo: ['a', 'c'], doing: ['b'], done: ['d']});
  assert.deepEqual(moveItem(lanes, 'a', 'done', 99).done, ['d', 'a']);
});

test('unknown card or lane changes nothing; laneOf finds lanes and cards', () => {
  assert.equal(moveItem(lanes, 'zz', 'todo', 0), lanes);
  assert.equal(moveItem(lanes, 'a', 'nope', 0), lanes);
  assert.equal(laneOf(lanes, 'd'), 'done');
  assert.equal(laneOf(lanes, 'doing'), 'doing');
});
