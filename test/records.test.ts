// src/watcher/records.ts: dropped-record alerts on Gris's own files, without the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ownRecordSource, recordAlerts } from '../src/watcher/records.ts';

const objs = ['a', 'b', 'c'].map((x) => x.repeat(64));
const report = (unrec: Record<string, string[]>) => ({
  file: { id: 'f'.repeat(64), name: 'gris-test.txt', objects: objs.map((hash) => ({ hash, role: 'chunk' })) },
  cells: ['relay1.taperelay.com', 'relay2.taperelay.com', 'relay5.taperelay.com'].flatMap((host) => objs.map((object) => ({ host, object, state: (unrec[host] ?? []).includes(object) ? 'unrecorded' : 'ok' }))),
}) as any;
const labels = { ['f'.repeat(64)]: 'gris-test.txt' };

test('a node that stops recording blocks gives one alert with the countdown, then one when it records them again', () => {
  let r = recordAlerts({}, [report({})], labels, 'https://1-2-449.tapekit.org/');
  assert.deepEqual(r.alerts, []);
  r = recordAlerts(r.next, [report({ 'relay2.taperelay.com': objs })], labels, 'https://1-2-449.tapekit.org/');
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].file, 'f'.repeat(64));
  assert.equal(r.alerts[0].text, 'gris-test.txt: relay2 no longer records 3 of its 3 blocks. That copy will be deleted about 30 days after the release unless it is repaired. Repair with one signature: https://1-2-449.tapekit.org/.');
  const again = recordAlerts(r.next, [report({ 'relay2.taperelay.com': objs })], labels, '');
  assert.deepEqual(again.alerts, [], 'no repeat while the gap stays');
  const back = recordAlerts(again.next, [report({})], labels, '');
  assert.deepEqual(back.alerts.map((a) => a.text), ['gris-test.txt: relay2 records all 3 blocks again. The deletion countdown on relay2 is gone.']);
  assert.deepEqual(back.next, {});
});

test('the record key is used only if it is for Gris\'s circuit, has only the objects scope, and has not expired', () => {
  assert.equal(ownRecordSource({}, '1.2.449').source, null);
  assert.match(ownRecordSource({}, '1.2.449').why, /off \(no GRIS_RECORDS_KEY\)/);
  assert.match(ownRecordSource({ GRIS_RECORDS_KEY: 'not-a-key' }, '1.2.449').why, /not a TapeRelay developer key/);
  assert.ok(!ownRecordSource({ GRIS_RECORDS_KEY: 'trk1_secretsecret' }, '1.2.449').why.includes('secretsecret'));
});
