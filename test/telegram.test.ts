// Per-owner Telegram alerts (@tryGrisbot): linking by deep-link code, single use, expiry, /stop, /status, rate
// limits, routing of owner against operator alerts, and getUpdates offsets across restarts. The Bot API is a fake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { telegramLinks, ownersFor, parseCommand, REPLIES, type Offer } from '../src/watcher/telegram-links.ts';
import { newLinkCode, deepLink, TG_CODE_RE } from '../src/signed/telegram-code.ts';
import { routeAlert } from '../src/watcher/relay-alerts.ts';
import { checkSubscription, packSubscription, SUBSCRIBE } from '../src/signed/messages.ts';

const T0 = 1795430000;
const OWNER = '1388.2.265.tape', OTHER = '1.2.0.tape';
const ROOT = 'a'.repeat(64), ROOT2 = 'b'.repeat(64);
const CODE = newLinkCode();

function fakeTelegram() {
  const queue: any[] = [];
  const sent: Array<{ chat: number; text: string }> = [];
  const polls: any[] = [];
  const f = (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/getUpdates')) { polls.push(body); const from = body.offset ?? 0; return new Response(JSON.stringify({ ok: true, result: queue.filter((u) => u.update_id >= from) })); }
    if (url.endsWith('/sendMessage')) { sent.push({ chat: body.chat_id, text: body.text }); return new Response(JSON.stringify({ ok: true, result: { message_id: sent.length } })); }
    return new Response(JSON.stringify({ ok: false, error_code: 404 }), { status: 404 });
  }) as typeof fetch;
  return { f, queue, sent, polls };
}
const msg = (id: number, chat: number, text: string, type = 'private') => ({ update_id: id, message: { message_id: id, date: T0, chat: { id: chat, type }, text } });

function setup(offers: Offer[], now: { t: number }, dir = mkdtempSync(join(tmpdir(), 'gris-tg-'))) {
  const tg = fakeTelegram();
  const logs: string[] = [];
  const links = telegramLinks({ token: 'test-token', dataDir: dir, fetch: tg.f, now: () => now.t, offers: () => offers, log: (l) => logs.push(l) });
  return { links, tg, logs, dir };
}
const offer = (code = CODE, createdAt = T0): Offer => ({ code, owner: OWNER, createdAt, files: [{ label: 'gris-test.txt', root: ROOT }] });

test('the code fits Telegram\'s start parameter: 43 characters of A-Z a-z 0-9 _ -, 256 random bits; the deep link names @tryGrisbot', () => {
  const seen = new Set(Array.from({ length: 200 }, () => newLinkCode()));
  assert.equal(seen.size, 200);
  for (const c of seen) { assert.ok(TG_CODE_RE.test(c) && c.length <= 64); }
  assert.equal(deepLink('abc'), 'https://t.me/tryGrisbot?start=abc');
  assert.doesNotThrow(() => checkSubscription({ type: SUBSCRIBE, owner: OWNER, files: [{ label: 'x', root: ROOT, objects: [ROOT] }], tg: CODE }));
  assert.throws(() => checkSubscription({ type: SUBSCRIBE, owner: OWNER, files: [{ label: 'x', root: ROOT, objects: [ROOT] }], tg: 'short' }), /tg must be/);
  const parts = packSubscription(OWNER, [{ label: 'big', root: ROOT, objects: Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(64, '0')) }], CODE);
  assert.ok(parts.length > 1 && parts.every((p) => p.tg === CODE), 'the code is in every part');
});

test('link happy path: /start <code> links the chat to the owner and files, stores no text, and replies without echoing', async () => {
  const now = { t: T0 + 120 };
  const { links, tg, logs, dir } = setup([offer()], now);
  const reply = await links.handle(msg(1, 42, `/start ${CODE}`));
  assert.equal(reply, REPLIES.linked(['gris-test.txt']));
  assert.deepEqual(tg.sent, [{ chat: 42, text: "Linked. You'll get Gris alerts for gris-test.txt here. Send /stop to unlink." }]);
  const file = readFileSync(join(dir, 'telegram-links.json'), 'utf8');
  assert.ok(!file.includes(CODE), 'the code itself is never stored, only its hash');
  assert.equal(statSync(join(dir, 'telegram-links.json')).mode & 0o777, 0o600);
  assert.deepEqual(links.links().map((l) => [l.chat, l.owner, l.files]), [[42, OWNER, [{ label: 'gris-test.txt', root: ROOT }]]]);
  assert.ok(logs.every((l) => !l.includes('42') && !l.includes(CODE)), 'logs name the owner and a count, never the chat or the code');
});

test('expired code: 30 minutes after the subscription\'s date it links nothing', async () => {
  const now = { t: T0 + 30 * 60 + 1 };
  const { links } = setup([offer()], now);
  assert.equal(await links.handle(msg(1, 42, `/start ${CODE}`)), REPLIES.expired);
  assert.equal(links.links().length, 0);
});

test('a subscription dated in the future does not stretch its code: the 30 minutes start when the watcher first sees it', async () => {
  const now = { t: T0 };
  const { links } = setup([offer(CODE, T0 + 86400)], now);
  now.t = T0 + 10; assert.equal(await links.handle(msg(1, 42, `/start ${'Q'.repeat(43)}`)), REPLIES.unknown);
  // first sight of the real code at T0 + 20 ...
  const s2 = setup([offer(CODE, T0 + 86400)], now);
  now.t = T0 + 20; await s2.links.handle(msg(1, 7, '/status'));
  now.t = T0 + 31 * 60; assert.equal(await s2.links.handle(msg(2, 7, `/start ${CODE}`)), REPLIES.linked(['gris-test.txt']));
});

test('reused code: single use, a second chat gets "already used" and is not linked', async () => {
  const now = { t: T0 + 60 };
  const { links } = setup([offer()], now);
  await links.handle(msg(1, 42, `/start ${CODE}`));
  now.t += 10;
  assert.equal(await links.handle(msg(2, 99, `/start ${CODE}`)), REPLIES.used);
  assert.deepEqual(links.links().map((l) => l.chat), [42]);
});

test('/stop unlinks the chat, /status lists what it gets, and anything else is ignored', async () => {
  const now = { t: T0 + 60 };
  const { links, tg } = setup([offer()], now);
  await links.handle(msg(1, 42, `/start ${CODE}`));
  now.t += 10; assert.match(String(await links.handle(msg(2, 42, '/status'))), /gris-test\.txt \(1388\.2\.265\)/);
  now.t += 10; assert.equal(await links.handle(msg(3, 42, 'hello <b>there</b>')), null);
  now.t += 10; assert.equal(await links.handle(msg(4, 42, `/start ${CODE}`, 'group')), null, 'groups are ignored');
  now.t += 10; assert.equal(await links.handle(msg(5, 42, '/stop')), REPLIES.stopped);
  assert.equal(links.links().length, 0);
  now.t += 10; assert.equal(await links.handle(msg(6, 42, '/stop')), REPLIES.notLinked);
  assert.ok(tg.sent.every((m) => !m.text.includes('hello') && !m.text.includes('<b>')), 'never echoes what a user typed');
  assert.deepEqual(parseCommand('/start@tryGrisbot abc'), { cmd: 'start', arg: 'abc' });
  assert.equal(parseCommand('/help'), null);
});

test('replies are rate-limited per chat: one every 3 seconds, at most 20 an hour', async () => {
  const now = { t: T0 + 60 };
  const { links, tg } = setup([], now);
  assert.equal(await links.handle(msg(1, 42, '/status')), REPLIES.notLinked);
  assert.equal(await links.handle(msg(2, 42, '/status')), null, 'too soon');
  assert.equal(await links.handle(msg(3, 43, '/status')), REPLIES.notLinked, 'another chat is not held back');
  for (let i = 0; i < 40; i++) { now.t += 4; await links.handle(msg(10 + i, 42, '/status')); }
  assert.equal(tg.sent.filter((m) => m.chat === 42).length, 20);
});

test('getUpdates offset: saved after each update, used after a restart, and nothing is handled twice', async () => {
  const now = { t: T0 + 60 };
  const dir = mkdtempSync(join(tmpdir(), 'gris-tg-'));
  const a = setup([offer()], now, dir);
  a.tg.queue.push(msg(500, 42, `/start ${CODE}`), msg(501, 42, '/status'));
  assert.equal(await a.links.pollOnce(0), 2);
  assert.equal(a.links.offset(), 502);
  assert.deepEqual(a.tg.polls[0].allowed_updates, ['message']);
  // Restart: a new instance on the same data dir asks from 502, so 500 and 501 are not handled again.
  const b = setup([offer()], now, dir);
  b.tg.queue.push(msg(500, 42, `/start ${CODE}`), msg(501, 42, '/status'), msg(502, 77, '/status'));
  now.t += 10;
  assert.equal(await b.links.pollOnce(0), 1);
  assert.equal(b.tg.polls[0].offset, 502);
  assert.deepEqual(b.tg.sent.map((m) => m.chat), [77]);
  assert.equal(b.links.links().length, 1, 'the link made before the restart is still there');
  // A week with no updates: Telegram may pick a lower random update_id, so the offset is left out.
  now.t += 7 * 86400;
  await b.links.pollOnce(0);
  assert.equal(b.tg.polls[1].offset, undefined);
});

test('routing: owner alerts go to the linked chats of that owner (and file); operator alerts never do', async () => {
  const now = { t: T0 + 60 };
  const { links, tg } = setup([offer(), { code: newLinkCode(), owner: OTHER, createdAt: T0, files: [{ label: 'other.pdf', root: ROOT2 }] }], now);
  await links.handle(msg(1, 42, `/start ${CODE}`));
  tg.sent.length = 0;
  const subs = [{ type: SUBSCRIBE, owner: OWNER, files: [{ label: 'gris-test.txt', root: ROOT, objects: [] }] }, { type: SUBSCRIBE, owner: OTHER, files: [{ label: 'other.pdf', root: ROOT2, objects: [] }] }] as any;
  const nodes = new Map([[OWNER, ['relay1.taperelay.com', 'relay2.taperelay.com']], [OTHER, ['relay3.taperelay.com']]]);
  const sink = links.sink((a) => ownersFor(a, subs, nodes));
  const at = new Date().toISOString();
  await sink({ at, kind: 'record', file: ROOT, text: 'gris-test.txt: relay2 no longer records 3 of its 3 blocks.' });
  await sink({ at, kind: 'copies', file: ROOT2, text: 'other.pdf lost a copy.' });
  await sink({ at, kind: 'verdict', node: 'relay2.taperelay.com', text: 'relay2.taperelay.com is now degraded (was healthy).' });
  await sink({ at, kind: 'verdict', node: 'relay3.taperelay.com', text: 'relay3.taperelay.com is now degraded (was healthy).' });
  for (const kind of ['write-failed', 'gap', 'low-balance', 'daily-summary', 'mismatch', 'deadman']) await sink({ at, kind, text: `operator ${kind}` });
  assert.deepEqual(tg.sent.map((m) => m.text), ['Gris: gris-test.txt: relay2 no longer records 3 of its 3 blocks.', 'Gris: relay2.taperelay.com is now degraded (was healthy).']);
  // The TapeRelay inbox uses the same routing.
  assert.deepEqual(routeAlert({ at, kind: 'verdict', node: 'relay3.taperelay.com', text: '' }, subs, nodes).map((s: any) => s.owner), [OTHER]);
  assert.deepEqual(routeAlert({ at, kind: 'daily-summary', text: '' }, subs, nodes), []);
});

test('a chat that blocked the bot is unlinked on the next send', async () => {
  const now = { t: T0 + 60 };
  const dir = mkdtempSync(join(tmpdir(), 'gris-tg-'));
  const ok = setup([offer()], now, dir);
  await ok.links.handle(msg(1, 42, `/start ${CODE}`));
  const blocked = (async () => new Response(JSON.stringify({ ok: false, error_code: 403, description: 'Forbidden: bot was blocked by the user' }), { status: 403 })) as typeof fetch;
  const logs: string[] = [];
  const l2 = telegramLinks({ token: 't', dataDir: dir, fetch: blocked, now: () => now.t, offers: () => [], log: (x) => logs.push(x) });
  await l2.sink(() => [OWNER])({ at: '', kind: 'record', file: ROOT, text: 'x' });
  assert.equal(l2.links().length, 0);
  assert.match(logs.join('\n'), /blocked the bot, 1 link\(s\) removed/);
});
