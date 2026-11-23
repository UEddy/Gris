import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packageExpiry, overQuota, expiryOverQuota, unrecorded, containerInvalid, soonest, retentionOf, daysLeft, RECYCLE_BIN_DAYS } from '../src/engine/countdown.ts';
import { RETENTION } from './fakes.ts';

const DAY = 86400;
const NOW = 1_800_000_000; // 2027-01-15

test('package expiry: future, past and none', () => {
  const c = packageExpiry(NOW + 10 * DAY, NOW)!;
  assert.equal(c.rule, 'package-expiry');
  assert.equal(c.at, NOW + 10 * DAY);
  assert.match(c.text, /\(10 days\)/);
  assert.match(packageExpiry(NOW - DAY, NOW)!.text, /expired/);
  assert.equal(packageExpiry(0, NOW), null);
});

test('over quota: records go 90 days after going over, bytes 30 days after that', () => {
  const known = overQuota(11, 10, NOW, RETENTION, NOW - 20 * DAY)!;
  assert.equal(known.at, NOW + 70 * DAY);
  assert.equal(known.bytesDeletedBy, NOW + 100 * DAY);
  assert.equal(known.estimated, false);
  const guess = overQuota(11, 10, NOW, RETENTION)!;
  assert.equal(guess.at, NOW + 90 * DAY);
  assert.equal(guess.estimated, true);
  assert.match(guess.text, /at the latest/);
  assert.equal(overQuota(10, 10, NOW, RETENTION), null);
});

test('package expiry that leaves usage above the free amount starts the 90-day clock at expiry', () => {
  const c = expiryOverQuota(6, 5, NOW + 5 * DAY, RETENTION)!;
  assert.equal(c.at, NOW + 95 * DAY);
  assert.equal(c.bytesDeletedBy, NOW + 125 * DAY);
  assert.equal(expiryOverQuota(5, 5, NOW + 5 * DAY, RETENTION), null);
  assert.equal(expiryOverQuota(6, 5, 0, RETENTION), null);
});

test('unrecorded: developer-key release adds the 7-day recycle bin; wallet release does not', () => {
  const dev = unrecorded(RETENTION, { releasedAt: NOW, by: 'developer-key', firstSeen: NOW });
  assert.deepEqual(dev.map((x) => x.rule), ['recycle-bin-end', 'unrecorded-deletion']);
  assert.equal(dev[0].at, NOW + RECYCLE_BIN_DAYS * DAY);
  assert.equal(dev[1].at, NOW + 37 * DAY); // "about 37 days in total" (guide section 7)
  const wallet = unrecorded(RETENTION, { releasedAt: NOW, by: 'wallet', firstSeen: NOW });
  assert.equal(wallet.length, 1);
  assert.equal(wallet[0].at, NOW + 30 * DAY);
  const unknown = unrecorded(RETENTION, { firstSeen: NOW });
  assert.equal(unknown[0].estimated, true);
  assert.match(unknown[0].text, /or sooner/);
});

test('container not valid: all records go after 90 days', () => {
  const c = containerInvalid(NOW, RETENTION);
  assert.equal(c.at, NOW + 90 * DAY);
  assert.equal(c.bytesDeletedBy, NOW + 120 * DAY);
});

test('soonest sorts and drops nulls; daysLeft rounds up', () => {
  const a = packageExpiry(NOW + 9 * DAY, NOW), b = containerInvalid(NOW, RETENTION);
  assert.deepEqual(soonest([b, null, a]).map((x) => x.rule), ['package-expiry', 'container-invalid-removal']);
  assert.equal(daysLeft(NOW + DAY + 1, NOW), 2);
});

test('retentionOf reads /v1/info and falls back to the guide values', () => {
  assert.deepEqual(retentionOf({ retention: { afterLastReferenceDays: 10, afterNotOkDays: 20, afterOverQuotaDays: 30, inboxDays: 40, uploadDays: 50 } }), { afterLastReferenceDays: 10, afterNotOkDays: 20, afterOverQuotaDays: 30, inboxDays: 40, uploadDays: 50 });
  assert.deepEqual(retentionOf(null), RETENTION);
  assert.equal(retentionOf({ retention: { afterOverQuotaDays: -1 } }).afterOverQuotaDays, 90);
});
