// Fewer, better alerts (src/watcher/quiet.ts). The first test replays Dec 11 from the operator chat: relay5 flipping
// between healthy and degraded every hour or two, and the two whitepapers dipping to 2 of 3 copies with it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quietEpoch, digestLines, resetDigest, type QuietState } from '../src/watcher/quiet.ts';

const R5 = 'relay5.taperelay.com', R1 = 'relay1.taperelay.com';
const labels = { en: 'TapeRelay whitepaper (English)', zh: 'TapeRelay whitepaper (Chinese)' };
const expected = { en: 3, zh: 3 };
function run(epochs: Array<{ r5: string; r1?: string; en?: number; zh?: number }>, start = 1000, from?: QuietState) {
  let s = from;
  const sent: string[][] = [];
  epochs.forEach((x, i) => {
    const r = quietEpoch(s, start + i, { verdicts: { [R1]: x.r1 ?? 'healthy', [R5]: x.r5 }, copies: { en: x.en ?? 3, zh: x.zh ?? 3 }, expected, labels });
    s = r.next; sent.push(r.send.map((a) => a.text));
  });
  return { s: s!, sent, all: sent.flat() };
}

test('Dec 11 replayed: relay5 flapping all day sends one "unstable" message instead of about 12; the rest goes to the daily summary', () => {
  // Hour by hour, as in the screenshot: degraded and healthy alternating, the whitepapers at 2 of 3 while degraded.
  const day = ['healthy', 'degraded', 'healthy', 'degraded', 'degraded', 'healthy', 'degraded', 'healthy', 'healthy', 'degraded', 'healthy', 'degraded', 'healthy', 'degraded', 'healthy', 'healthy', 'degraded', 'healthy', 'degraded', 'healthy', 'degraded', 'healthy', 'healthy', 'healthy'];
  const { s, all } = run(day.map((r5) => ({ r5, zh: r5 === 'degraded' ? 2 : 3, en: r5 === 'degraded' ? 2 : 3 })));
  assert.deepEqual(all, ['relay5.taperelay.com is unstable: its grade changed 4 times in the last 6 hours. Gris will not send each change. You will hear again only if it goes down or a file drops below 2 healthy copies; the rest is in the daily summary.']);
  const lines = digestLines(s.digest);
  assert.match(lines[0], /^Grade changes since the last summary: relay5 \d+ \(worst degraded, flagged unstable\)\.$/);
  assert.equal(lines[1], 'Files that lost a copy: TapeRelay whitepaper (English) (down to 2 of 3); TapeRelay whitepaper (Chinese) (down to 2 of 3).');
  assert.deepEqual(digestLines(resetDigest(s).digest), ['Since the last summary: no grade changes and no lost copies.']);
});

test('a single wobble (one epoch degraded) and a long degraded spell send nothing; both are in the digest', () => {
  assert.deepEqual(run([{ r5: 'healthy' }, { r5: 'degraded' }, { r5: 'healthy' }, { r5: 'healthy' }]).all, []);
  const long = run([{ r5: 'healthy' }, ...Array(10).fill({ r5: 'degraded' })]);
  assert.deepEqual(long.all, []);
  assert.match(digestLines(long.s.digest)[0], /relay5 1 \(worst degraded\)/);
});

test('down is sent at once, once; the all-clear is sent once it has held 2 epochs; nothing else in between', () => {
  const r = run([{ r5: 'healthy' }, { r5: 'degraded' }, { r5: 'down' }, { r5: 'down' }, { r5: 'degraded' }, { r5: 'degraded' }, { r5: 'healthy' }, { r5: 'healthy' }]);
  assert.deepEqual(r.sent, [[], [], ['relay5.taperelay.com is now down (was healthy).'], [], [], ['relay5.taperelay.com is now degraded (was down).'], [], []]);
  // A node first seen down is said at once.
  assert.deepEqual(run([{ r5: 'down' }]).all, ['relay5.taperelay.com is down.']);
});

test('a flapping node that then goes down still says so, once; it stays quiet again until steady for 6 epochs', () => {
  const r = run([{ r5: 'healthy' }, { r5: 'degraded' }, { r5: 'healthy' }, { r5: 'degraded' }, { r5: 'healthy' }, { r5: 'down' }, { r5: 'degraded' }, { r5: 'down' }]);
  assert.deepEqual(r.all.map((t) => t.split(':')[0]), ['relay5.taperelay.com is unstable', 'relay5.taperelay.com is now down (was healthy).']);
  // Steady for 6 epochs, then flapping again: a new "unstable" message.
  const steady = run(Array(7).fill({ r5: 'healthy' }), 2000, r.s);
  const again = run([{ r5: 'degraded' }, { r5: 'healthy' }, { r5: 'degraded' }, { r5: 'healthy' }], 2007, steady.s);
  assert.equal(steady.all.filter((t) => /unstable/.test(t)).length, 0);
  assert.equal(again.all.filter((t) => /unstable/.test(t)).length, 1);
});

test('copies: 3 to 2 waits for the digest; below 2 is sent at once, again if it gets worse, and once when it is back', () => {
  const r = run([{ r5: 'healthy' }, { r5: 'healthy', zh: 2 }, { r5: 'healthy', zh: 1 }, { r5: 'healthy', zh: 1 }, { r5: 'healthy', zh: 0 }, { r5: 'healthy', zh: 2 }, { r5: 'healthy', zh: 3 }]);
  assert.deepEqual(r.sent, [[], [], ['TapeRelay whitepaper (Chinese) has only 1 healthy copy.'], [], ['TapeRelay whitepaper (Chinese) has no healthy copy.'], ['TapeRelay whitepaper (Chinese) is back to 2 of 3 healthy copies.'], []]);
  assert.equal(digestLines(r.s.digest)[0], 'Files that lost a copy: TapeRelay whitepaper (Chinese) (down to 0 of 3).');
});

test('every message also has its Chinese text, for owners who chose zh-CN', () => {
  const s = quietEpoch(undefined, 1, { verdicts: { [R5]: 'down' }, copies: { zh: 1 }, expected, labels });
  assert.deepEqual(s.send.map((a) => a.zh), ['relay5.taperelay.com 的评级为宕机。', 'TapeRelay whitepaper (Chinese) 只剩 1 个健康副本。']);
  const back = quietEpoch(s.next, 2, { verdicts: { [R5]: 'down' }, copies: { zh: 3 }, expected, labels });
  assert.equal(back.send[0].zh, 'TapeRelay whitepaper (Chinese) 已恢复到 3 个副本中 3 个健康。');
});
