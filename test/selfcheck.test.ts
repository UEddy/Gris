// The watcher's self-alert rules, without the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localParts, lowBalance, summaryDue, summaryText, writeOk } from '../src/watcher/selfcheck.ts';

test('the daily summary is due once per Lagos day, from 09:00 Lagos time (08:00 UTC)', () => {
  assert.deepEqual(localParts(new Date('2026-11-30T07:59:00Z')), { day: '2026-11-30', time: '08:59' });
  assert.equal(summaryDue(new Date('2026-11-30T07:59:00Z'), null), null);
  assert.equal(summaryDue(new Date('2026-11-30T08:00:00Z'), null), '2026-11-30');
  assert.equal(summaryDue(new Date('2026-11-30T15:00:00Z'), '2026-11-30'), null, 'already sent today');
  assert.equal(summaryDue(new Date('2026-11-30T23:30:00Z'), '2026-11-30'), null, '00:30 in Lagos: a new day, but before 09:00');
  assert.equal(summaryDue(new Date('2026-12-01T08:00:00Z'), '2026-11-30'), '2026-12-01');
});

test('low balance alerts once per dip below the floor, and again after a top-up and a new dip', () => {
  const okb = (x: number) => BigInt(Math.round(x * 1e6)) * 10n ** 12n;
  let s = lowBalance(okb(0.005), 0.002, false); assert.deepEqual(s, { send: false, alerted: false });
  s = lowBalance(okb(0.0019), 0.002, s.alerted); assert.deepEqual(s, { send: true, alerted: true });
  s = lowBalance(okb(0.0018), 0.002, s.alerted); assert.deepEqual(s, { send: false, alerted: true });
  s = lowBalance(okb(0.004), 0.002, s.alerted); assert.deepEqual(s, { send: false, alerted: false });
  s = lowBalance(okb(0.001), 0.002, s.alerted); assert.deepEqual(s, { send: true, alerted: true });
});

test('a write counts only when the chain accepted it', () => {
  assert.ok(writeOk('ok') && writeOk('success') && writeOk('already recorded'));
  assert.ok(!writeOk('reverted') && !writeOk('refused: x') && !writeOk('no receipt'));
});

test('the summary counts epochs, gaps, balance and the 7-day window', () => {
  const t = summaryText({ now: new Date('2026-12-02T08:00:00Z'), batches: 70, lastEpoch: 1000 + 71, firstEpoch: 1000, firstWriteAt: '2026-11-29T10:00:00Z',
    epochSeconds: 3600, balanceWei: 3_500_000_000_000_000n, verdicts: { 'relay1.taperelay.com': 'healthy', 'relay3.taperelay.com': 'degraded' } });
  assert.match(t, /Epochs written: 70 of 72 since the first record\. Gaps: 2\./);
  assert.match(t, /Watcher balance: 0\.003500 OKB\./);
  assert.match(t, /7-day window: day 3 of 7, 4\.1 days left \(complete 2026-12-06 10:00 UTC\)\./);
  assert.match(t, /Relays not healthy: relay3 degraded\./);
  assert.match(summaryText({ now: new Date('2026-12-07T08:00:00Z'), batches: 1, lastEpoch: 1, firstEpoch: 1, firstWriteAt: '2026-11-29T10:00:00Z', epochSeconds: 3600, balanceWei: null, verdicts: {} }), /complete since 2026-12-06/);
});

test('telegram is off when the token or chat id is missing or empty, and the status never shows a value', async () => {
  const { telegramStatus, telegramSink } = await import('../src/watcher/alerts.ts');
  assert.deepEqual(telegramStatus({}), { on: false, missing: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'] });
  assert.deepEqual(telegramStatus({ TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '42' }), { on: false, missing: ['TELEGRAM_BOT_TOKEN'] });
  assert.deepEqual(telegramStatus({ TELEGRAM_BOT_TOKEN: '   ', TELEGRAM_CHAT_ID: '42' }), { on: false, missing: ['TELEGRAM_BOT_TOKEN'] });
  assert.deepEqual(telegramStatus({ TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '42' }), { on: true, missing: [] });
  assert.ok(!JSON.stringify(telegramStatus({ TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '' })).includes('secret-token'));
  assert.equal(telegramSink({ TELEGRAM_BOT_TOKEN: '', TELEGRAM_CHAT_ID: '42' }), null);
});
