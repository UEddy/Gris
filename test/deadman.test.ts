// scripts/deadman.mjs: the dead-watcher verdict, without the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
// @ts-ignore: plain JavaScript module
import { deadVerdict } from '../scripts/deadman.mjs';

const SC = '0x' + '4'.repeat(40);
test('alive within 2 hours, an alert after, and an alert when nothing was ever written', () => {
  const now = 2_000_000_000;
  assert.equal(deadVerdict({ batches: 10, lastEpoch: 5, writtenAt: now - 2 * 3600 }, now, 2, SC), null);
  assert.match(deadVerdict({ batches: 10, lastEpoch: 5, writtenAt: now - 2 * 3600 - 60 }, now, 2, SC), /no epoch written for 2\.0 hours/);
  assert.match(deadVerdict({ batches: 10, lastEpoch: 5, writtenAt: now - 26 * 3600 }, now, 2, SC), /26\.0 hours \(last epoch 5, .*10 in total\)/);
  assert.match(deadVerdict({ batches: 0, lastEpoch: 0, writtenAt: 0 }, now, 2, SC), /has no epoch written yet/);
});
