// TapeRelay circuit messages between an owner's circuit and Gris's circuit. Both directions use the official
// inbox functions unchanged (makeNotice, sealNoticeBody, signNotice, submitNotice, pullInbox, verifyPulled,
// openNoticeBody). Bodies are always sealed to the recipient's encryption key, so the nodes carry them without
// being able to read them.
//
//  - Subscribe (owner -> Gris): the owner's browser signs a notice with a session that has only the "send" scope.
//    It is handed to the owner's own TapeRelay nodes. It names the files to watch by their public object hashes and
//    never carries a share link's file key (validated below).
//  - Alert (Gris -> owner): the watcher signs a notice from Gris's circuit with Gris's own developer key, which lives
//    only in the watcher's root-only env file on the droplet. The owner reads it in the TapeRelay inbox.
import { makeNotice, sealNoticeBody, signNotice, submitNotice, pullInbox, verifyPulled, openNoticeBody } from '@taperelay/client/src/inbox.mjs';
import { requireSigned } from './flag.ts';
import type { Auth, BoxKeyPair, RelayClient } from './types.ts';

const HEX64 = /^[0-9a-f]{64}$/;
export const SUBSCRIBE = 'gris/subscribe/v1';
export const UNSUBSCRIBE = 'gris/unsubscribe/v1';
export const ALERT = 'gris/alert/v1';

/** A file the owner asks Gris to watch: its envelope (encrypted) or manifest (public) hash and its object list. */
export type WatchedFile = { label: string; root: string; objects: string[] };
export type Subscription = { type: typeof SUBSCRIBE; owner: string; files: WatchedFile[] };
export type Unsubscription = { type: typeof UNSUBSCRIBE; owner: string };
export type AlertBody = { type: typeof ALERT; text: string; file: string; node: string; deleteFrom: string | null; link: string };

/** Rejects anything that could carry a file key: only these fields, labels without "#k=", and hashes only. */
export function checkSubscription(s: unknown): Subscription {
  const bad = (why: string) => { throw Object.assign(new Error(`Not a valid subscription: ${why}`), { code: 'bad-subscription' }); };
  if (!s || typeof s !== 'object') bad('not an object');
  const o = s as Record<string, unknown>;
  if (Object.keys(o).sort().join() !== 'files,owner,type') bad('unexpected fields');
  if (o.type !== SUBSCRIBE || typeof o.owner !== 'string') bad('wrong type or owner');
  if (!Array.isArray(o.files) || o.files.length < 1 || o.files.length > 16) bad('1 to 16 files');
  for (const f of o.files as unknown[]) {
    const x = f as Record<string, unknown>;
    if (!x || Object.keys(x).sort().join() !== 'label,objects,root') bad('unexpected file fields');
    if (typeof x.label !== 'string' || x.label.length > 80 || /#k=|k=[A-Za-z0-9_-]{20,}/.test(x.label)) bad('a label must be a short name, never a link with a key');
    if (typeof x.root !== 'string' || !HEX64.test(x.root)) bad('root must be a 64-hex object hash');
    if (!Array.isArray(x.objects) || x.objects.length > 2000 || !x.objects.every((h) => typeof h === 'string' && HEX64.test(h))) bad('objects must be 64-hex hashes');
  }
  return o as Subscription;
}

type Sealing = { recipientKey: Uint8Array; ownKey: Uint8Array | BoxKeyPair };

async function sendSealed(client: RelayClient, servers: string[], auth: Auth, from: string, to: string, payload: object, seal: Sealing, now: number) {
  const body = sealNoticeBody(JSON.stringify(payload), seal.recipientKey, seal.ownKey);
  const notice = makeNotice({ from, to, kind: 'body', body, createdAt: now });
  const signed = await signNotice(auth, notice);
  const sent = await submitNotice(client, servers, auth, signed);
  return { id: signed.id as string, server: sent.server as string };
}

/** Owner -> Gris: "watch these files and tell me in my TapeRelay inbox". Signed in the owner's browser. */
export async function subscribe(o: { client: RelayClient; servers: string[]; auth: Auth; owner: string; gris: string; files: WatchedFile[]; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Subscribe with my signature', o.enabled);
  const payload = checkSubscription({ type: SUBSCRIBE, owner: o.owner, files: o.files });
  return sendSealed(o.client, o.servers, o.auth, o.owner, o.gris, payload, o.seal, o.now);
}

export async function unsubscribe(o: { client: RelayClient; servers: string[]; auth: Auth; owner: string; gris: string; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Unsubscribe', o.enabled);
  return sendSealed(o.client, o.servers, o.auth, o.owner, o.gris, { type: UNSUBSCRIBE, owner: o.owner }, o.seal, o.now);
}

/** Gris -> owner: one alert, as a sealed circuit message from Gris's circuit. Runs in the watcher. */
export async function sendAlert(o: { client: RelayClient; servers: string[]; auth: Auth; gris: string; owner: string; alert: Omit<AlertBody, 'type'>; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Alerts as circuit messages', o.enabled);
  if (o.alert.text.length > 600) throw Object.assign(new Error('Alert text is too long for one message'), { code: 'too-large' });
  return sendSealed(o.client, o.servers, o.auth, o.gris, o.owner, { type: ALERT, ...o.alert }, o.seal, o.now);
}

/**
 * The watcher reads Gris's inbox and rebuilds the subscriber list. A notice counts only when the library verifies
 * it (signed by the sender circuit's current holder or a valid session of it), it opens with Gris's key, and the
 * owner named inside is the circuit that signed it. The latest message per owner wins.
 */
export async function readSubscriptions(o: { client: RelayClient; servers: string[]; auth: Auth; self: string; keyPair: BoxKeyPair; holderOf: (account: string) => Promise<string | null>; cursors?: Record<string, string | null>; enabled?: boolean }) {
  requireSigned('Reading subscriptions', o.enabled);
  const pulled = await pullInbox(o.client, o.servers, o.auth, { cursors: o.cursors ?? {} });
  const latest = new Map<string, { at: number; sub: Subscription | null }>();
  const rejected: Array<{ id: string; reason: string }> = [];
  for (const item of pulled.items as any[]) {
    let v: any;
    try { v = await verifyPulled(item, { self: o.self, holderOf: o.holderOf }); } catch (e) { rejected.push({ id: item.id, reason: 'could not verify now' }); continue; }
    if (!v.ok) { rejected.push({ id: item.id, reason: v.reason }); continue; }
    const opened = openNoticeBody(v, o.keyPair);
    let msg: any = null;
    try { msg = opened?.text ? JSON.parse(opened.text) : null; } catch { msg = null; }
    if (!msg || msg.owner !== v.from) { rejected.push({ id: v.id, reason: 'body does not open or names another owner' }); continue; }
    let sub: Subscription | null = null;
    if (msg.type === SUBSCRIBE) { try { sub = checkSubscription(msg); } catch (e) { rejected.push({ id: v.id, reason: (e as Error).message }); continue; } }
    else if (msg.type !== UNSUBSCRIBE) { rejected.push({ id: v.id, reason: 'not a Gris message' }); continue; }
    const had = latest.get(v.from);
    if (!had || v.createdAt >= had.at) latest.set(v.from, { at: v.createdAt, sub });
  }
  const subscribers = [...latest.values()].map((x) => x.sub).filter((x): x is Subscription => x !== null);
  return { subscribers, rejected, cursors: pulled.cursors as Record<string, string | null>, errors: pulled.errors as unknown[] };
}

/** Owner side: open an alert from Gris in the owner's inbox (for the dashboard's own inbox view, if wanted). */
export function openAlert(verified: unknown, keyPair: BoxKeyPair): AlertBody | null {
  const opened = openNoticeBody(verified, keyPair);
  try { const m = opened?.text ? JSON.parse(opened.text) : null; return m?.type === ALERT ? m : null; } catch { return null; }
}
