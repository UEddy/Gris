// The signed features, run against an in-memory TapeRelay mock. The listing, repair and message logic is the official
// library code, unchanged; only the network is fake. Wallets here sign with Anvil's well-known public test keys,
// which hold nothing and are printed in every Foundry install. Session and encryption keys are made in memory by the
// library and thrown away when the test ends.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { keyWallet } from '@taperelay/client/src/wallet.mjs';
import { publicKeyOf } from '@taperelay/client/src/sealedbox.mjs';
import { noticeIdOf, verifyPulled } from '@taperelay/client/src/inbox.mjs';
import { SIGNED_FEATURES } from '../src/signed/flag.ts';
import { startOwnerSession, SCOPES } from '../src/signed/session.ts';
import { ownerListing, ownerRecordSource, repairFile, describeRepair } from '../src/signed/owner.ts';
import { subscribe, unsubscribe, telegramUnlink, sendAlert, readSubscriptions, checkSubscription, openAlert, SUBSCRIBE, TELEGRAM_UNLINK } from '../src/signed/messages.ts';
import type { Auth, RelayClient } from '../src/signed/types.ts';

const ON = { enabled: true };
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
const hexKey = (h: string) => Uint8Array.from(Buffer.from(h, 'hex'));
// Anvil public test accounts #3 and #4 (no funds, keys published by Foundry).
const OWNER_WALLET = keyWallet(hexKey('7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6'));
const GRIS_WALLET = keyWallet(hexKey('47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a'));
const OWNER = '1388.2.265.tape';
const GRIS = '1.2.900.tape';
const S = ['relay1.taperelay.com:443', 'relay2.taperelay.com:443', 'relay5.taperelay.com:443'];
const NOW = 1795430000;
const boxKeys = () => { const secretKey = new Uint8Array(randomBytes(32)); return { secretKey, publicKey: publicKeyOf(secretKey) }; };

class MockRelay implements RelayClient {
  bytes = new Map<string, Map<string, Uint8Array>>();
  records = new Map<string, Map<string, Set<string>>>();
  inboxes = new Map<string, any[]>();
  wire: string[] = [];          // every request body that reached a node, as text
  hosts = new Set<string>();    // every server contacted

  private rec(s: string, account: string) {
    const a = this.records.get(s) ?? new Map(); this.records.set(s, a);
    const r = a.get(account) ?? new Set<string>(); a.set(account, r); return r;
  }
  store(s: string, account: string, b: Uint8Array) { const m = this.bytes.get(s) ?? new Map(); m.set(sha(b), b); this.bytes.set(s, m); this.rec(s, account).add(sha(b)); return sha(b); }
  private scope(auth: Auth, need: string) { if (auth.sessionKey && !auth.scopes?.includes(need)) throw Object.assign(new Error('scope'), { code: 'delegation-invalid' }); }

  async list(s: string, auth: Auth, { cursor, limit }: { cursor?: string; limit: number }) {
    this.hosts.add(s); this.scope(auth, 'objects');
    const all = [...this.rec(s, auth.account)].sort();
    const start = cursor ? Number(cursor.slice(1)) : 0;
    const items = all.slice(start, start + limit).map((sha256) => ({ sha256 }));
    return { items, next: start + limit < all.length ? `p${start + limit}` : null };
  }
  async claim(s: string, auth: Auth, objects: string[]) {
    this.hosts.add(s); this.scope(auth, 'objects');
    const have = this.bytes.get(s) ?? new Map();
    const missing = objects.filter((h) => !have.has(h));
    for (const h of objects) if (have.has(h)) this.rec(s, auth.account).add(h);
    return { claimed: objects.filter((h) => have.has(h)), missing };
  }
  async getObject(s: string, h: string) { this.hosts.add(s); const b = this.bytes.get(s)?.get(h); if (!b) throw Object.assign(new Error('nf'), { code: 'not-found' }); return b; }
  async upload(s: string, auth: Auth, b: Uint8Array) { this.hosts.add(s); this.scope(auth, 'objects'); this.store(s, auth.account, b); return { sha256: sha(b) }; }
  async submitNotice(s: string, auth: Auth, body: Uint8Array) {
    this.hosts.add(s); this.scope(auth, 'send');
    const text = new TextDecoder().decode(body); this.wire.push(text);
    const signed = JSON.parse(text);
    const id = noticeIdOf(signed.notice);
    const box = this.inboxes.get(signed.notice.to) ?? []; this.inboxes.set(signed.notice.to, box);
    box.push({ id, ...signed, receivedAt: signed.notice.createdAt, read: false });
    return { id };
  }
  async inbox(s: string, auth: Auth, { cursor }: { cursor?: string; limit: number }) {
    this.hosts.add(s); this.scope(auth, 'inbox');
    return cursor ? { items: [], next: null } : { items: this.inboxes.get(auth.account) ?? [], next: null };
  }
}

const holderOf = async (a: string) => (a === OWNER ? OWNER_WALLET.address : a === GRIS ? GRIS_WALLET.address : null);

function fileOn(relay: MockRelay, servers: string[], n = 3) {
  const blocks = Array.from({ length: n }, (_, i) => new Uint8Array(randomBytes(1024 + i)));
  for (const s of servers) for (const b of blocks) relay.store(s, OWNER, b);
  return blocks.map(sha);
}

test('the switch is on since the spikes passed, and every signed feature refuses when it is off', async () => {
  assert.equal(SIGNED_FEATURES, true);
  const OFF = { enabled: false };
  const relay = new MockRelay();
  const auth = { account: OWNER, sign: async () => '0x' } as Auth;
  const k = boxKeys();
  await assert.rejects(startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.listing, now: NOW, ...OFF }), { code: 'not-enabled' });
  await assert.rejects(ownerListing(relay, auth, S, [], OFF), { code: 'not-enabled' });
  assert.throws(() => ownerRecordSource(relay, auth, OFF), { code: 'not-enabled' });
  await assert.rejects(repairFile(relay, auth, {}, [], OFF), { code: 'not-enabled' });
  await assert.rejects(subscribe({ client: relay, servers: S, auth, owner: OWNER, gris: GRIS, files: [], seal: { recipientKey: k.publicKey, ownKey: k }, now: NOW, ...OFF }), { code: 'not-enabled' });
  await assert.rejects(sendAlert({ client: relay, servers: S, auth, gris: GRIS, owner: OWNER, alert: { text: 'x', file: 'f', node: 'relay2', deleteFrom: null, link: '' }, seal: { recipientKey: k.publicKey, ownKey: k }, now: NOW, ...OFF }), { code: 'not-enabled' });
  await assert.rejects(readSubscriptions({ client: relay, servers: S, auth, self: GRIS, keyPair: k, holderOf, ...OFF }), { code: 'not-enabled' });
  assert.equal(relay.hosts.size, 0, 'nothing reached a node');
});

test('the session key stays in memory: toJSON has only public parts, and end() drops it', async () => {
  const s = await startOwnerSession({ wallet: OWNER_WALLET, account: '1388.2.265', servers: S, scopes: SCOPES.listing, now: NOW, ...ON });
  assert.equal(s.account, OWNER);
  assert.deepEqual(s.scopes, ['objects']);
  assert.equal(s.expires - NOW, 3600);
  const shown = JSON.stringify(s);
  assert.deepEqual(Object.keys(JSON.parse(shown)).sort(), ['account', 'expires', 'scopes', 'sessionKey']);
  assert.ok(!/privateKey|secret/i.test(shown));
  assert.equal(typeof s.auth().sign, 'function');
  s.end();
  assert.throws(() => s.auth(), { code: 'session-ended' });
});

test('owner listing finds the block a node no longer records, and repair claims it back without moving bytes', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  relay.records.get(S[1])!.get(OWNER)!.delete(objects[1]);        // relay2 dropped the record; the bytes are still there
  const s = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.repair, now: NOW, ...ON });
  const report = await ownerListing(relay, s.auth(), S, objects, ON);
  assert.deepEqual(report[S[0]].missing, []);
  assert.deepEqual(report[S[1]].missing, [objects[1]]);
  const r = await repairFile(relay, s.auth(), report, objects, ON);
  assert.equal(r.complete, true);
  assert.deepEqual(r.lines.find((l) => l.server === S[1]), { server: S[1], claimed: 1, copied: 0, failed: 0 });
  const lines = describeRepair(r, (x) => x.split('.')[0]);
  assert.equal(lines[1], 'relay2: 1 claimed back.');
  assert.equal(lines.at(-1), 'Checked again: every node now has every block recorded.');
});

test('when a node lost the bytes too, repair copies them from another node and the hash still matches', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  relay.records.get(S[2])!.get(OWNER)!.delete(objects[0]);
  relay.bytes.get(S[2])!.delete(objects[0]);
  const s = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.repair, now: NOW, ...ON });
  const r = await repairFile(relay, s.auth(), await ownerListing(relay, s.auth(), S, objects, ON), objects, ON);
  assert.equal(r.complete, true);
  assert.deepEqual(r.lines.find((l) => l.server === S[2]), { server: S[2], claimed: 0, copied: 1, failed: 0 });
  assert.equal(sha(relay.bytes.get(S[2])!.get(objects[0])!), objects[0]);
});

test('repair says so plainly when no node has the bytes, and the listing source plugs into the engine', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  for (const s of S) { relay.records.get(s)!.get(OWNER)!.delete(objects[2]); relay.bytes.get(s)!.delete(objects[2]); }
  const s = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.repair, now: NOW, ...ON });
  const r = await repairFile(relay, s.auth(), await ownerListing(relay, s.auth(), S, objects, ON), objects, ON);
  assert.equal(r.complete, false);
  assert.match(describeRepair(r).at(-1)!, /still missing/);
  await assert.rejects(repairFile(relay, s.auth(), {}, objects, ON), { code: 'no-listing' });
  const src = ownerRecordSource(relay, s.auth(), ON);
  const ans = await src.recordedOn(S, objects);
  const first = ans[S[0]];
  assert.ok(first.ok);
  assert.equal(first.ok && first.recorded.size, 2);
});

test('subscribe: the owner signs in the browser, the body is sealed, and the watcher rebuilds the subscriber list', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys(), ownerBox = boxKeys();
  const owner = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  const files = [{ label: 'file.pdf', root: objects[0], objects }];
  const sent = await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, files, seal: { recipientKey: grisBox.publicKey, ownKey: ownerBox }, now: NOW, ...ON });
  assert.equal(sent.server, S[0]);
  assert.equal(relay.wire.length, 1);
  assert.ok(!relay.wire[0].includes('file.pdf') && !relay.wire[0].includes(objects[1]), 'the nodes only see a sealed body');
  assert.ok([...relay.hosts].every((h) => S.includes(h)), 'only the TapeRelay nodes were contacted');

  const grisSession = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON });
  const read = await readSubscriptions({ client: relay, servers: S, auth: grisSession.auth(), self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(read.subscribers, [{ type: SUBSCRIBE, owner: OWNER, files }]);
  assert.deepEqual(read.rejected, []);

  await unsubscribe({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, seal: { recipientKey: grisBox.publicKey, ownKey: ownerBox }, now: NOW + 60, ...ON });
  const after = await readSubscriptions({ client: relay, servers: S, auth: grisSession.auth(), self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(after.subscribers, []);
});

test('a subscription signed by someone who does not hold the circuit is rejected', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys();
  const forger = await startOwnerSession({ wallet: GRIS_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: forger.auth(), owner: OWNER, gris: GRIS, files: [{ label: 'x', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  const grisSession = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON });
  const read = await readSubscriptions({ client: relay, servers: S, auth: grisSession.auth(), self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(read.subscribers, []);
  assert.match(read.rejected[0].reason, /^unverifiable: the session was signed by .*, but 1388\.2\.265\.tape is held by /);
});

test('a subscription can never carry a share link key', () => {
  const ok = { type: SUBSCRIBE, owner: OWNER, files: [{ label: 'file.pdf', root: 'a'.repeat(64), objects: ['b'.repeat(64)] }] };
  assert.doesNotThrow(() => checkSubscription(ok));
  assert.throws(() => checkSubscription({ ...ok, files: [{ ...ok.files[0], label: 'https://tapekit.org/s/x#k=AbCdEf' }] }), { code: 'bad-subscription' });
  assert.throws(() => checkSubscription({ ...ok, files: [{ ...ok.files[0], key: 'secret' }] }), { code: 'bad-subscription' });
  assert.throws(() => checkSubscription({ ...ok, link: 'x' }), { code: 'bad-subscription' });
  assert.throws(() => checkSubscription({ ...ok, files: [{ ...ok.files[0], root: 'not-a-hash' }] }), { code: 'bad-subscription' });
});

test('an alert goes from Gris\'s circuit to the owner as a sealed circuit message the owner can open and verify', async () => {
  const relay = new MockRelay();
  const ownerBox = boxKeys(), grisBox = boxKeys();
  const grisSend = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['send'], now: NOW, ...ON });
  const text = 'relay2 will delete its copy of file.pdf in 30 days. Repair now.';
  await sendAlert({ client: relay, servers: S, auth: grisSend.auth(), gris: GRIS, owner: OWNER, alert: { text, file: 'file.pdf', node: 'relay2', deleteFrom: '2026-12-23', link: 'https://gris.example/#/check' }, seal: { recipientKey: ownerBox.publicKey, ownKey: grisBox }, now: NOW, ...ON });
  assert.ok(!relay.wire[0].includes('relay2 will delete'), 'the alert text is sealed on the wire');
  const item = relay.inboxes.get(OWNER)![0];
  const v = await verifyPulled({ ...item, copies: [item] }, { self: OWNER, holderOf });
  assert.equal(v.ok, true);
  assert.equal(v.from, GRIS);
  assert.equal(openAlert(v, ownerBox)?.text, text);
  assert.equal(openAlert(v, boxKeys()), null, 'nobody else can open it');
  // A very long alert is trimmed to fit, not refused: it still seals, sends and opens.
  await sendAlert({ client: relay, servers: S, auth: grisSend.auth(), gris: GRIS, owner: OWNER, alert: { text: 'x'.repeat(9000), file: 'f', node: 'relay2', deleteFrom: null, link: '' }, seal: { recipientKey: ownerBox.publicKey, ownKey: grisBox }, now: NOW + 1, ...ON });
  const long = relay.inboxes.get(OWNER)!.at(-1);
  const lv = await verifyPulled({ ...long, copies: [long] }, { self: OWNER, holderOf });
  assert.ok(openAlert(lv, ownerBox)!.text.endsWith('…'));
});

test('signed code has no storage and no network calls of its own: everything goes through the injected TapeRelay client', () => {
  const dir = new URL('../src/signed/', import.meta.url);
  for (const f of readdirSync(dir)) {
    const src = readFileSync(new URL(f, dir), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    assert.ok(!/localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\s*\(|XMLHttpRequest|sendBeacon|console\.log/.test(src), `${f} must not store or send anything itself`);
  }
});

test('the watcher sink routes each alert to the right subscribers and sends nothing while the flag is off', async () => {
  const { relaySink, routeAlert } = await import('../src/watcher/relay-alerts.ts');
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys(), ownerBox = boxKeys();
  const owner = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, files: [{ label: 'file.pdf', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: ownerBox }, now: NOW, ...ON });
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['send', 'inbox'], now: NOW, ...ON })).auth();
  const logs: string[] = [];
  const deps = { client: relay, servers: S, auth: grisAuth, gris: GRIS, keyPair: grisBox, holderOf, recipientKeyOf: async () => ownerBox.publicKey, link: '', now: () => NOW + 5, log: (l: string) => logs.push(l) };

  const off = relaySink(deps, { enabled: false });
  assert.equal(await off.refresh(), 0);
  await off({ at: '', kind: 'copies', text: 'file.pdf lost a copy: 2 healthy copies left (was 3).', file: objects[0] });
  assert.equal(relay.inboxes.get(OWNER), undefined);

  const on = relaySink(deps, ON);
  assert.equal(await on.refresh(), 1);
  await on({ at: '', kind: 'copies', text: 'other.zip lost a copy: 1 healthy copy left (was 2).', file: 'f'.repeat(64) });
  await on({ at: '', kind: 'gap', text: 'The watcher missed 1 epoch(s).' });
  assert.equal(relay.inboxes.get(OWNER), undefined, 'not this owner\'s file, and gaps are not sent');
  await on({ at: '', kind: 'copies', text: 'file.pdf lost a copy: 2 healthy copies left (was 3).', file: objects[0] });
  await on({ at: '', kind: 'cutoff-proposed', text: 'A cutoff was proposed for relay2.' });
  assert.equal(relay.inboxes.get(OWNER)!.length, 2);
  assert.deepEqual(logs, [`circuit message sent to ${OWNER}`, `circuit message sent to ${OWNER}`]);
  assert.deepEqual(routeAlert({ at: '', kind: 'mismatch', text: '' }, [{ type: SUBSCRIBE, owner: OWNER, files: [] }]), []);
});

test('every alert body stays at or under 2,000 bytes, well under the 2,870 the nodes accept, and still seals', async () => {
  const { fitAlert, bodyBytes, MAX_BODY_BYTES } = await import('../src/signed/messages.ts');
  const { sealNoticeBody } = await import('@taperelay/client/src/inbox.mjs');
  const k = boxKeys();
  assert.equal(MAX_BODY_BYTES, 2000);
  for (const text of ['relay2 will delete its copy of file.pdf in 30 days.', 'x'.repeat(5000), '文件'.repeat(3000), '🗂️'.repeat(2000)]) {
    const a = fitAlert({ text, file: 'f'.repeat(500), node: 'relay2', deleteFrom: '2026-12-23', link: 'https://1-2-449.tapekit.org/' + 'p'.repeat(500) });
    assert.ok(bodyBytes(a) <= MAX_BODY_BYTES, `${bodyBytes(a)} bytes`);
    assert.ok(a.file.length <= 120 && [...a.link].length <= 200);
    if (text.length < 100) assert.equal(a.text, text);
    else assert.ok(a.text.endsWith('…') && !a.text.includes('�'));
    assert.doesNotThrow(() => sealNoticeBody(JSON.stringify(a), k.publicKey, k));
  }
});

test('a subscription for a large file is sent in parts under the limit, and the watcher only uses it once every part is in', async () => {
  const { packSubscription, bodyBytes, MAX_BODY_BYTES } = await import('../src/signed/messages.ts');
  const relay = new MockRelay();
  const hashes = Array.from({ length: 200 }, (_, i) => createHash('sha256').update(`block ${i}`).digest('hex'));
  const files = [{ label: 'big.mp4', root: hashes[0], objects: hashes }, { label: 'small.pdf', root: 'c'.repeat(64), objects: ['d'.repeat(64)] }];
  const parts = packSubscription(OWNER, files);
  assert.ok(parts.length >= 7, `${parts.length} parts`);
  for (const p of parts) assert.ok(bodyBytes(p) <= MAX_BODY_BYTES);
  assert.deepEqual(parts.map((p) => p.part), parts.map((_, i) => [i + 1, parts.length]));

  const grisBox = boxKeys();
  const owner = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  const sent = await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, files, seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  assert.equal(sent.parts, parts.length);
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON })).auth();

  // One part has not arrived yet: nobody is subscribed, and the owner is reported as waiting.
  const box = relay.inboxes.get(GRIS)!;
  const held = box.splice(2, 1);
  let r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(r.subscribers, []);
  assert.deepEqual(r.waiting, [OWNER]);

  // It arrives: the whole subscription, with every block of both files, rebuilt in order.
  box.push(...held);
  r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.equal(r.subscribers.length, 1);
  const big = r.subscribers[0].files.find((f) => f.label === 'big.mp4')!;
  assert.deepEqual([...big.objects].sort(), [...hashes].sort());
  assert.equal(r.subscribers[0].files.length, 2);
});

test('alerts go out through the nodes that keep unread messages longest first (relay1 keeps them 3 days, the others 30)', async () => {
  const { preferLongInbox } = await import('../src/signed/messages.ts');
  const days = { 'relay1.taperelay.com': 3, 'relay2.taperelay.com': 30, 'relay5.taperelay.com': 30 };
  assert.deepEqual(preferLongInbox(S, days), [S[1], S[2], S[0]]);
  assert.deepEqual(preferLongInbox(S, {}), S, 'no retention known: keep the given order');
});

test('subscribed files: copy alerts go only to the owner of that exact file, and checks stay within the object budget', async () => {
  const { routeAlert, subscribedRefs } = await import('../src/watcher/relay-alerts.ts');
  const a = { type: SUBSCRIBE, owner: OWNER, files: [{ label: 'file.pdf', root: 'a'.repeat(64), objects: ['1'.repeat(64), '2'.repeat(64)] }] } as any;
  const b = { type: SUBSCRIBE, owner: '1.2.7.tape', files: [{ label: 'file.pdf', root: 'b'.repeat(64), objects: Array.from({ length: 1999 }, (_, i) => createHash('sha256').update(String(i)).digest('hex')) }] } as any;
  assert.deepEqual(routeAlert({ at: '', kind: 'copies', text: 'file.pdf lost a copy', file: 'a'.repeat(64) }, [a, b]), [a], 'same name, different file: only the right owner');
  assert.deepEqual(routeAlert({ at: '', kind: 'copies', text: 'file.pdf lost a copy' }, [a, b]), [], 'no file id: nobody');
  assert.deepEqual(routeAlert({ at: '', kind: 'verdict', text: 'relay2 is degraded' }, [a, b]), [a, b]);
  const { refs, skipped } = await subscribedRefs([a, b], async (c) => (c === OWNER ? S : ['relay3.taperelay.com:443']), 2000);
  assert.deepEqual(refs.map((r) => r.id), ['a'.repeat(64)]);
  assert.equal(refs[0].servers, S);
  assert.match(skipped[0], /over the 2000-object budget/);
});

test('self-subscription (owner == Gris, as in Block 4.9): delivered to its own inbox, verified, opened and accepted; a Gris alert there is not mistaken for one', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys();
  // The holder of Gris's circuit signs a "send" session in the browser and subscribes Gris to its own file.
  const owner = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: GRIS, gris: GRIS, files: [{ label: 'gris-test.txt', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  // The watcher (Gris's own inbox key) also sends Gris an alert, as --send-test-alert does when owner == Gris.
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['send', 'inbox'], now: NOW, ...ON })).auth();
  await sendAlert({ client: relay, servers: S, auth: grisAuth, gris: GRIS, owner: GRIS, alert: { text: 'test', file: '', node: '', deleteFrom: null, link: '' }, seal: { recipientKey: grisBox.publicKey, ownKey: grisBox }, now: NOW + 1, ...ON });
  assert.equal(relay.inboxes.get(GRIS)!.length, 2, 'the node delivered both messages the app sent to itself');

  const r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(r.subscribers.map((x) => x.owner), [GRIS]);
  assert.deepEqual(r.rejected, []);
  assert.equal(r.items.length, 2);
  assert.ok(r.items.every((x) => x.from === GRIS));
  assert.ok(r.items.some((x) => x.accepted && x.status === 'subscription part 1 of 1: gris-test.txt'));
  assert.ok(r.items.some((x) => !x.accepted && x.status === 'a Gris alert, not a subscription'));
});

test('a session signed by an account that does not hold the circuit is rejected with both addresses named, and the page refuses before signing', async () => {
  const { assertHolder } = await import('../src/signed/session.ts');
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys();
  const wrong = await startOwnerSession({ wallet: OWNER_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: wrong.auth(), owner: GRIS, gris: GRIS, files: [{ label: 'gris-test.txt', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON })).auth();
  const r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(r.subscribers, []);
  assert.match(r.rejected[0].reason, new RegExp(`signed by ${OWNER_WALLET.address}, but 1\\.2\\.900\\.tape is held by ${GRIS_WALLET.address}`, 'i'));

  assert.doesNotThrow(() => assertHolder(GRIS, GRIS_WALLET.address.toLowerCase(), GRIS_WALLET.address));
  assert.throws(() => assertHolder(GRIS, GRIS_WALLET.address, OWNER_WALLET.address), { code: 'not-holder', message: /does not hold 1\.2\.900; .* does\. .*Nothing was signed or sent/ });
  assert.throws(() => assertHolder(GRIS, null, OWNER_WALLET.address), { code: 'holder-unknown' });
});

test('a message sealed to an old key is reported as such, not silently dropped', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const oldKey = boxKeys(), newKey = boxKeys();
  const owner = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: GRIS, gris: GRIS, files: [{ label: 'x', root: objects[0], objects }], seal: { recipientKey: oldKey.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON })).auth();
  const r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: GRIS, keyPair: newKey, holderOf, ...ON });
  assert.match(r.rejected[0].reason, /sealed to an old key, resubscribe: it does not open with Gris's current key x25519:/);
});

test('regression (Nov 26): the watcher is given its circuit as 1.2.900 (short form) and still accepts notices addressed to 1.2.900.tape', async () => {
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys();
  const owner = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  // The page passes the short name from config.json ("grisCircuit": "1.2.449" on mainnet); makeNotice writes the full name.
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: GRIS, gris: '1.2.900', files: [{ label: 'gris-test.txt', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  assert.equal(relay.inboxes.get(GRIS)!.length, 1);
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON })).auth();
  const r = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: '1.2.900', keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(r.rejected, []);
  assert.deepEqual(r.subscribers.map((x) => x.owner), [GRIS]);
  // A notice for some other circuit says so plainly, with both names.
  const other = await readSubscriptions({ client: relay, servers: S, auth: grisAuth, self: '1.2.901', keyPair: grisBox, holderOf, ...ON });
  assert.equal(other.rejected[0].reason, 'not-mine: addressed to 1.2.900.tape, but this watcher is 1.2.901.tape');
});

test('the watcher logs each rejected inbox message once per run, not every round', async () => {
  const { relaySink } = await import('../src/watcher/relay-alerts.ts');
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const oldKey = boxKeys(), grisBox = boxKeys();
  const owner = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: GRIS, gris: GRIS, files: [{ label: 'old.txt', root: objects[0], objects }], seal: { recipientKey: oldKey.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['send', 'inbox'], now: NOW, ...ON })).auth();
  const logs: string[] = [];
  const sink = relaySink({ client: relay, servers: S, auth: grisAuth, gris: GRIS, keyPair: grisBox, holderOf, recipientKeyOf: async () => grisBox.publicKey, link: '', now: () => NOW, log: (l) => logs.push(l) }, ON);
  await sink.refresh(); await sink.refresh(); await sink.refresh();
  assert.equal(logs.filter((l) => /rejected: sealed to an old key/.test(l)).length, 1);
  // A new rejected message in a later round is logged when it first appears.
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: GRIS, gris: GRIS, files: [{ label: 'old2.txt', root: objects[0], objects }], seal: { recipientKey: oldKey.publicKey, ownKey: boxKeys() }, now: NOW + 60, ...ON });
  await sink.refresh(); await sink.refresh();
  assert.equal(logs.filter((l) => /rejected: sealed to an old key/.test(l)).length, 2);
  // --show-subscriptions still lists every item, every time.
  assert.equal((await sink.inspect()).length, 2);
});

test('regression (Nov 27): the signed listing and repair refuse a client without list(); the real TapeStore client has it, the plain TapeRelay client does not', async () => {
  const { createClient } = await import('@taperelay/client');
  const { createStoreClient } = await import('@tapestore/client');
  assert.equal(typeof (createClient() as any).list, 'undefined');
  assert.equal(typeof (createStoreClient() as any).list, 'function');
  assert.equal(typeof (createStoreClient() as any).claim, 'function');
  assert.equal(typeof (createStoreClient() as any).release, 'function');
  const auth = { account: OWNER, sign: async () => '0x' } as Auth;
  await assert.rejects(ownerListing(createClient() as any, auth, S, [], ON), { code: 'no-list' });
  await assert.rejects(repairFile(createClient() as any, auth, { [S[0]]: { missing: [] } }, [], ON), { code: 'no-list' });
  assert.throws(() => ownerRecordSource(createClient() as any, auth, ON), { code: 'no-list' });
});

test('Telegram: the code rides inside the sealed subscription; a verified one offers it, a forged one never does and never links', async () => {
  const { telegramLinks } = await import('../src/watcher/telegram-links.ts');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const relay = new MockRelay();
  const objects = fileOn(relay, S);
  const grisBox = boxKeys();
  const code = 'A'.repeat(20) + 'b_-'.repeat(7) + 'zz';          // 43 base64url characters
  const forgedCode = 'Z'.repeat(43);
  const owner = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await subscribe({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, files: [{ label: 'gris-test.txt', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, tg: code, ...ON });
  assert.ok(!relay.wire.join('').includes(code), 'the nodes never see the code: it is inside the sealed body');
  // A forger signs for the same circuit without holding it, with a code of their own.
  const forger = await startOwnerSession({ wallet: GRIS_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW + 10, ...ON });
  await subscribe({ client: relay, servers: S, auth: forger.auth(), owner: OWNER, gris: GRIS, files: [{ label: 'x', root: objects[0], objects }], seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW + 10, tg: forgedCode, ...ON });
  const grisSession = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON });
  const read = await readSubscriptions({ client: relay, servers: S, auth: grisSession.auth(), self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(read.offers.map((o) => [o.code, o.owner, o.createdAt]), [[code, OWNER, NOW]]);
  assert.equal(read.rejected.length, 1);

  const sent: Array<{ chat: number; text: string }> = [];
  const fakeTg = (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/sendMessage')) sent.push({ chat: body.chat_id, text: body.text });
    return new Response(JSON.stringify({ ok: true, result: url.endsWith('/getUpdates') ? [] : {} }));
  }) as typeof fetch;
  const links = telegramLinks({ token: 'test-token', dataDir: mkdtempSync(join(tmpdir(), 'gris-tg-')), fetch: fakeTg, now: () => NOW + 60, offers: () => read.offers, log: () => {} });
  const msg = (chat: number, text: string, id: number) => ({ update_id: id, message: { chat: { id: chat, type: 'private' }, text, date: NOW } });
  assert.equal(await links.handle(msg(500, `/start ${forgedCode}`, 1)), 'This link was not found in a signed Gris subscription. If you just subscribed, wait a minute and tap the link again.');
  assert.equal(links.links().length, 0, 'a code from a subscription that failed verification never links');
  assert.match(String(await links.handle(msg(600, `/start ${code}`, 2))), /^Linked\. You'll get Gris alerts for gris-test\.txt here\. Send \/stop to unlink\.$/);
  assert.deepEqual(links.links().map((l) => [l.chat, l.owner, l.files[0].root]), [[600, OWNER, objects[0]]]);
});

// ---------- Telegram unlink (gris/telegram-unlink/v1) and unsubscribe removing chats ----------

/** A fake Bot API: records every sendMessage; getUpdates returns nothing. */
function fakeBot() {
  const sent: Array<{ chat: number; text: string }> = [];
  const f = (async (url: string, init: any) => {
    const body = JSON.parse(init.body);
    if (url.endsWith('/sendMessage')) { sent.push({ chat: body.chat_id, text: body.text }); return new Response(JSON.stringify({ ok: true, result: {} })); }
    return new Response(JSON.stringify({ ok: true, result: [] }));
  }) as typeof fetch;
  return { f, sent };
}

/**
 * The live wiring (as in main.ts): the relay sink reads Gris's inbox into the ledger, links come from verified codes,
 * and unlinks or unsubscribes go to unlinkHandler. Owner A is 1388.2.265, owner B is 1.2.900 (Gris's own circuit
 * subscribing to its own file, which the real watcher allows).
 */
async function unlinkWorld() {
  const { relaySink } = await import('../src/watcher/relay-alerts.ts');
  const { telegramLinks, unlinkHandler, ownersFor } = await import('../src/watcher/telegram-links.ts');
  const { watchLedger } = await import('../src/watcher/ledger.ts');
  const { newLinkCode } = await import('../src/signed/telegram-code.ts');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const relay = new MockRelay();
  const objA = fileOn(relay, S), objB = fileOn(relay, S, 2);
  const grisBox = boxKeys();
  const now = { t: NOW };
  const logs: string[] = [];
  const grisAuth = (await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['send', 'inbox'], now: NOW, ...ON })).auth();
  const sink = relaySink({ client: relay, servers: S, auth: grisAuth, gris: GRIS, keyPair: grisBox, holderOf, recipientKeyOf: async () => grisBox.publicKey, link: '', now: () => now.t, log: (l) => logs.push(l) }, ON);
  const dir = mkdtempSync(join(tmpdir(), 'gris-unlink-'));
  // Billing messages go through the same alert path as in main.ts (to that owner only, in their language).
  const ledger = watchLedger({ dataDir: dir, now: () => now.t, pay: null, payOff: 'not set up on this watcher', maxFiles: 2000, notify: (o, t, f, z) => alert('billing', t, f, undefined, o, z), log: () => {} });
  sink.useLedger(ledger);
  const bot = fakeBot();
  const links = telegramLinks({ token: 't', dataDir: dir, fetch: bot.f, now: () => now.t, offers: () => sink.offers(), refreshOffers: () => sink.refresh(), langOf: (o) => sink.langOf(o), log: (l) => logs.push(l) });
  // What the watcher raises, by kind and owner (the real alert() also sends it through every sink).
  const raised: Array<{ kind: string; text: string; owner?: string }> = [];
  const alert = async (kind: string, text: string, file?: string, node?: string, owner?: string, zh?: string) => {
    if (kind !== 'billing') raised.push({ kind, text, owner });
    await sink({ at: '', kind, text, ...(file ? { file } : {}), ...(owner ? { owner } : {}), ...(zh ? { zh } : {}) });
  };
  sink.useTelegram(unlinkHandler(links, alert));
  const tgSink = links.sink((a) => ownersFor(a, sink.subscribers(), sink.ownerNodes()));
  const A = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  const B = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  const seal = { recipientKey: grisBox.publicKey, ownKey: boxKeys() };
  let upd = 0;
  /** The owner subscribes with a fresh code, then `chat` taps the link. */
  const linkChat = async (who: 'A' | 'B', chat: number, lang?: 'en' | 'zh-CN', tgLang = 'en') => {
    const code = newLinkCode();
    const [auth, owner, files] = who === 'A' ? [A.auth(), OWNER, [{ label: 'a.txt', root: objA[0], objects: objA }]] : [B.auth(), GRIS, [{ label: 'b.txt', root: objB[0], objects: objB }]];
    await subscribe({ client: relay, servers: S, auth, owner, gris: GRIS, files, seal, now: now.t, tg: code, ...(lang ? { lang } : {}), ...ON });
    await sink.refresh();
    const reply = await links.handle({ update_id: ++upd, message: { chat: { id: chat, type: 'private' }, from: { language_code: tgLang }, text: `/start ${code}` } });
    assert.match(String(reply), tgLang.startsWith('zh') ? /^已绑定。/ : /^Linked\./);
    now.t += 5;
  };
  const chatsOf = (owner: string) => links.links().filter((l) => l.owner === owner).map((l) => l.chat).sort();
  return { relay, sink, links, ledger, bot, logs, raised, now, A, B, seal, linkChat, chatsOf, tgSink, objA, objB, grisAuth, grisBox, alert };
}

test('Telegram unlink: a verified unlink is read with its signer and date; a forged one and one naming another owner are refused', async () => {
  const relay = new MockRelay();
  const grisBox = boxKeys();
  const owner = await startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW, ...ON });
  await telegramUnlink({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, ...ON });
  assert.ok(!relay.wire[0].includes(TELEGRAM_UNLINK), 'the message type is inside the sealed body');
  // A forger signs as the owner's circuit without holding it.
  const forger = await startOwnerSession({ wallet: GRIS_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: NOW + 10, ...ON });
  await telegramUnlink({ client: relay, servers: S, auth: forger.auth(), owner: OWNER, gris: GRIS, seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW + 10, ...ON });
  // Gris's own circuit, signed correctly, naming another owner inside the body.
  const other = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: SCOPES.subscribe, now: NOW + 20, ...ON });
  const { makeNotice, sealNoticeBody, signNotice, submitNotice } = await import('@taperelay/client/src/inbox.mjs');
  const body = sealNoticeBody(JSON.stringify({ type: TELEGRAM_UNLINK, owner: OWNER }), grisBox.publicKey, boxKeys());
  await submitNotice(relay, S, other.auth(), await signNotice(other.auth(), makeNotice({ from: GRIS, to: GRIS, kind: 'body', body, createdAt: NOW + 20 })));
  const grisSession = await startOwnerSession({ wallet: GRIS_WALLET, account: GRIS, servers: S, scopes: ['inbox'], now: NOW, ...ON });
  const read = await readSubscriptions({ client: relay, servers: S, auth: grisSession.auth(), self: GRIS, keyPair: grisBox, holderOf, ...ON });
  assert.deepEqual(read.tgUnlinks.map((u) => [u.owner, u.createdAt]), [[OWNER, NOW]]);
  assert.equal(read.rejected.length, 2);
  const why = read.rejected.map((r) => r.reason).sort();
  assert.match(why[0], /^names owner 1388\.2\.265\.tape but was sent by 1\.2\.900\.tape$/);
  assert.match(why[1], /^unverifiable: the session was signed by .*, but 1388\.2\.265\.tape is held by /);
  // Unsigned: the flag off refuses to send at all.
  await assert.rejects(telegramUnlink({ client: relay, servers: S, auth: owner.auth(), owner: OWNER, gris: GRIS, seal: { recipientKey: grisBox.publicKey, ownKey: boxKeys() }, now: NOW, enabled: false }));
});

test('Telegram unlink: removes every chat of that owner and no other owner\'s, says goodbye once per chat, replies over TapeRelay, and keeps watching', async () => {
  const w = await unlinkWorld();
  await w.linkChat('A', 101);           // the owner's own chat
  await w.linkChat('A', 102);           // a chat that opened a forwarded link
  await w.linkChat('B', 102);           // the same chat is also linked by owner B
  await w.linkChat('B', 103);
  assert.deepEqual(w.chatsOf(OWNER), [101, 102]);
  assert.deepEqual(w.chatsOf(GRIS), [102, 103]);
  w.bot.sent.length = 0;
  await telegramUnlink({ client: w.relay, servers: S, auth: w.A.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh();
  assert.deepEqual(w.chatsOf(OWNER), [], 'every chat of owner A is unlinked');
  assert.deepEqual(w.chatsOf(GRIS), [102, 103], 'owner B keeps both chats, including the shared one');
  assert.deepEqual(w.bot.sent.sort((x, y) => x.chat - y.chat), [101, 102].map((chat) => ({ chat, text: 'This chat was unlinked by the owner of 1388.2.265.' })));
  assert.deepEqual(w.raised, [{ kind: 'account', text: 'Unlinked 2 Telegram chat(s). Watching continues.', owner: OWNER }]);
  assert.ok(w.logs.includes('telegram: 2 chat(s) unlinked by owner 1388.2.265.tape'));
  assert.ok(w.logs.includes(`circuit message sent to ${OWNER}`), 'the reply went to owner A over TapeRelay');
  assert.ok(!w.logs.some((l) => /\b10[123]\b/.test(l)), 'no log line names a chat id');
  assert.deepEqual(w.sink.subscribers().map((s) => s.owner).sort(), [GRIS, OWNER].sort(), 'watching continues for owner A');
});

test('Telegram unlink: a replayed unlink is applied once, and a later link from a new subscription survives it', async () => {
  const w = await unlinkWorld();
  await w.linkChat('A', 101);
  await telegramUnlink({ client: w.relay, servers: S, auth: w.A.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh();
  w.now.t += 5;
  // The same notice again, as a relay could deliver it twice, and the hourly re-reads of the whole inbox.
  const box = w.relay.inboxes.get(GRIS)!;
  box.push({ ...box[box.length - 1] });
  await w.sink.refresh(); await w.sink.refresh();
  assert.equal(w.raised.length, 1, 'one reply, not one per read');
  // The owner subscribes again and links a chat; reading the old unlink again does not remove it.
  await w.linkChat('A', 104);
  await w.sink.refresh();
  assert.deepEqual(w.chatsOf(OWNER), [104]);
  assert.equal(w.raised.length, 1);
  assert.equal(w.bot.sent.filter((m) => /unlinked by the owner/.test(m.text)).length, 1);
});

test('Telegram unlink: routing after an unlink sends owner A\'s file alerts to no chat, owner B\'s still to B\'s chats', async () => {
  const w = await unlinkWorld();
  await w.linkChat('A', 101);
  await w.linkChat('B', 102);
  await telegramUnlink({ client: w.relay, servers: S, auth: w.A.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh();
  w.bot.sent.length = 0;
  await w.tgSink({ at: '', kind: 'copies', text: 'a.txt lost a copy', file: w.objA[0] });
  await w.tgSink({ at: '', kind: 'copies', text: 'b.txt lost a copy', file: w.objB[0] });
  await w.tgSink({ at: '', kind: 'billing', text: 'A plan note', owner: OWNER });
  await w.tgSink({ at: '', kind: 'account', text: 'B account note', owner: GRIS });
  await w.tgSink({ at: '', kind: 'write-failed', text: 'operator only' });
  assert.deepEqual(w.bot.sent, [{ chat: 102, text: 'Gris: b.txt lost a copy' }, { chat: 102, text: 'Gris: B account note' }]);
});

test('Telegram unlink: a forged unlink removes nothing', async () => {
  const w = await unlinkWorld();
  await w.linkChat('A', 101);
  const forger = await startOwnerSession({ wallet: GRIS_WALLET, account: OWNER, servers: S, scopes: SCOPES.subscribe, now: w.now.t, ...ON });
  await telegramUnlink({ client: w.relay, servers: S, auth: forger.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh();
  assert.deepEqual(w.chatsOf(OWNER), [101]);
  assert.deepEqual(w.raised, []);
});

test('unsubscribe removes every Telegram chat of that owner with the same goodbye, stops watching, and sends no unlink reply', async () => {
  const w = await unlinkWorld();
  await w.linkChat('A', 101);
  await w.linkChat('A', 102);
  await w.linkChat('B', 103);
  w.bot.sent.length = 0;
  await unsubscribe({ client: w.relay, servers: S, auth: w.A.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh(); await w.sink.refresh();
  assert.deepEqual(w.chatsOf(OWNER), []);
  assert.deepEqual(w.chatsOf(GRIS), [103]);
  assert.deepEqual(w.bot.sent.map((m) => m.chat).sort(), [101, 102]);
  assert.ok(w.bot.sent.every((m) => m.text === 'This chat was unlinked by the owner of 1388.2.265.'));
  assert.deepEqual(w.sink.subscribers().map((s) => s.owner), [GRIS], 'owner A is no longer watched');
  assert.deepEqual(w.raised, []);
});

test('zh-CN end to end: the subscription carries lang; that owner gets alerts, receipts, unlink replies and Telegram in Chinese; an old subscription stays English', async () => {
  const { both } = await import('../src/i18n/messages.ts');
  const w = await unlinkWorld();
  await w.linkChat('A', 201, 'zh-CN', 'zh-hans');   // owner A chose Chinese on the site; their Telegram is in Chinese too
  await w.linkChat('B', 202);                         // owner B's page sent no lang (an older page): English
  assert.equal(w.sink.langOf(OWNER), 'zh-CN');
  assert.equal(w.sink.langOf(GRIS), 'en');
  assert.deepEqual(w.sink.subscribers().map((s) => [s.owner, s.lang ?? null]).sort(), [[GRIS, null], [OWNER, 'zh-CN']].sort());
  // The ledger's own message on the free file went out in each owner's language.
  const opened = async (owner: string) => Promise.all(w.relay.inboxes.get(owner)!.map(async (it) => openAlert(await verifyPulled({ ...it, copies: [it] }, { self: owner, holderOf }), w.grisBox)?.text ?? null));
  assert.ok((await opened(OWNER)).includes('正在监测 a.txt。这是你的免费文件。额外文件每个 2 USD₮0（30 天），或支付 20 USD₮0 监测此应用最多 100 个文件。'));
  assert.ok((await opened(GRIS)).includes('Watching b.txt. This is your free file. Extra files cost 2 USD₮0 for 30 days each, or 20 USD₮0 for up to 100 files of this app.'));
  // A copy alert for each owner's file: the TapeRelay message and the linked chat each in that owner's language.
  w.bot.sent.length = 0;
  for (const [file, label] of [[w.objA[0], 'a.txt'], [w.objB[0], 'b.txt']]) {
    const m = both('copiesLost', label, 1, 3);
    const a = { at: '', kind: 'copies', text: m.en, zh: m.zh, file };
    await w.sink(a); await w.tgSink(a);
  }
  assert.equal((await opened(OWNER)).at(-1), 'a.txt 丢失了一个副本：还剩 1 个健康副本（原为 3 个）。');
  assert.equal((await opened(GRIS)).at(-1), 'b.txt lost a copy: 1 healthy copy left (was 3).');
  assert.deepEqual(w.bot.sent, [{ chat: 201, text: 'Gris：a.txt 丢失了一个副本：还剩 1 个健康副本（原为 3 个）。' }, { chat: 202, text: 'Gris: b.txt lost a copy: 1 healthy copy left (was 3).' }]);
  // The bot answers in the sender's Telegram language, whatever the owner chose.
  w.bot.sent.length = 0;
  await w.links.handle({ update_id: 900, message: { chat: { id: 201, type: 'private' }, from: { language_code: 'zh-hans' }, text: '/status' } });
  await w.links.handle({ update_id: 901, message: { chat: { id: 202, type: 'private' }, from: { language_code: 'en' }, text: '/status' } });
  assert.deepEqual(w.bot.sent.map((m) => m.text), ['此聊天会收到以下文件的 Gris 提醒：\na.txt（1388.2.265）\n发送 /stop 可解除绑定。', 'This chat gets Gris alerts for:\nb.txt (1.2.900)\nSend /stop to unlink.']);
  // A signed unlink from owner A: goodbye and reply in Chinese.
  w.bot.sent.length = 0;
  await telegramUnlink({ client: w.relay, servers: S, auth: w.A.auth(), owner: OWNER, gris: GRIS, seal: w.seal, now: w.now.t, ...ON });
  await w.sink.refresh();
  assert.deepEqual(w.bot.sent, [{ chat: 201, text: '此聊天已被 1388.2.265 的所有者解除绑定。' }]);
  assert.equal((await opened(OWNER)).at(-1), '已解除 1 个 Telegram 聊天的绑定。监测照常继续。');
  assert.ok(w.logs.includes('telegram: 1 chat(s) unlinked by owner 1388.2.265.tape'), 'logs stay English');
});
