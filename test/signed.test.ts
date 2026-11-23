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
import { subscribe, unsubscribe, sendAlert, readSubscriptions, checkSubscription, openAlert, SUBSCRIBE } from '../src/signed/messages.ts';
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

test('the one flag is off, and every signed feature refuses while it is', async () => {
  assert.equal(SIGNED_FEATURES, false);
  const relay = new MockRelay();
  const auth = { account: OWNER, sign: async () => '0x' } as Auth;
  const k = boxKeys();
  await assert.rejects(startOwnerSession({ wallet: OWNER_WALLET, account: OWNER, servers: S, scopes: SCOPES.listing, now: NOW }), { code: 'not-enabled' });
  await assert.rejects(ownerListing(relay, auth, S, []), { code: 'not-enabled' });
  assert.throws(() => ownerRecordSource(relay, auth), { code: 'not-enabled' });
  await assert.rejects(repairFile(relay, auth, {}, []), { code: 'not-enabled' });
  await assert.rejects(subscribe({ client: relay, servers: S, auth, owner: OWNER, gris: GRIS, files: [], seal: { recipientKey: k.publicKey, ownKey: k }, now: NOW }), { code: 'not-enabled' });
  await assert.rejects(sendAlert({ client: relay, servers: S, auth, gris: GRIS, owner: OWNER, alert: { text: 'x', file: 'f', node: 'relay2', deleteFrom: null, link: '' }, seal: { recipientKey: k.publicKey, ownKey: k }, now: NOW }), { code: 'not-enabled' });
  await assert.rejects(readSubscriptions({ client: relay, servers: S, auth, self: GRIS, keyPair: k, holderOf }), { code: 'not-enabled' });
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
  assert.equal(read.rejected[0].reason, 'unverifiable');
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
  await assert.rejects(sendAlert({ client: relay, servers: S, auth: grisSend.auth(), gris: GRIS, owner: OWNER, alert: { text: 'x'.repeat(601), file: '', node: '', deleteFrom: null, link: '' }, seal: { recipientKey: ownerBox.publicKey, ownKey: grisBox }, now: NOW, ...ON }), { code: 'too-large' });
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

  const off = relaySink(deps);                       // default: the real flag, which is off
  assert.equal(await off.refresh(), 0);
  await off({ at: '', kind: 'copies', text: 'file.pdf lost a copy: 2 healthy copies left (was 3).' });
  assert.equal(relay.inboxes.get(OWNER), undefined);

  const on = relaySink(deps, ON);
  assert.equal(await on.refresh(), 1);
  await on({ at: '', kind: 'copies', text: 'other.zip lost a copy: 1 healthy copy left (was 2).' });
  await on({ at: '', kind: 'gap', text: 'The watcher missed 1 epoch(s).' });
  assert.equal(relay.inboxes.get(OWNER), undefined, 'not this owner\'s file, and gaps are not sent');
  await on({ at: '', kind: 'copies', text: 'file.pdf lost a copy: 2 healthy copies left (was 3).' });
  await on({ at: '', kind: 'cutoff-proposed', text: 'A cutoff was proposed for relay2.' });
  assert.equal(relay.inboxes.get(OWNER)!.length, 2);
  assert.deepEqual(logs, [`circuit message sent to ${OWNER}`, `circuit message sent to ${OWNER}`]);
  assert.deepEqual(routeAlert({ at: '', kind: 'mismatch', text: '' }, [{ type: SUBSCRIBE, owner: OWNER, files: [] }]), []);
});
