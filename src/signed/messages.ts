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
import { delegationSigner, normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { keyString } from '@taperelay/client/src/encrypted.mjs';
import { requireSigned } from './flag.ts';
import type { PaymentPayload } from './payment.ts';
import type { Auth, BoxKeyPair, RelayClient } from './types.ts';

const HEX64 = /^[0-9a-f]{64}$/;
export const SUBSCRIBE = 'gris/subscribe/v1';
export const UNSUBSCRIBE = 'gris/unsubscribe/v1';
/** The owner removes every Telegram chat linked to their circuit; watching and any plan continue. */
export const TELEGRAM_UNLINK = 'gris/telegram-unlink/v1';
export const ALERT = 'gris/alert/v1';

/** A file the owner asks Gris to watch: its envelope (encrypted) or manifest (public) hash and its object list. */
export type WatchedFile = { label: string; root: string; objects: string[] };
/** The language the owner's alerts, receipts and replies are written in. Missing means English (older pages). */
export type MsgLang = 'en' | 'zh-CN';
export const MSG_LANGS: MsgLang[] = ['en', 'zh-CN'];
export const langOrEn = (l: unknown): MsgLang => (l === 'zh-CN' ? 'zh-CN' : 'en');
export type Subscription = { type: typeof SUBSCRIBE; owner: string; files: WatchedFile[]; part?: [number, number]; tg?: string; pay?: PaymentPayload; lang?: MsgLang };
/** The Telegram link code: 32 random bytes in base64url (43 characters), inside Telegram's start-parameter rules. */
export { TG_CODE_RE as TG_CODE } from './telegram-code.ts';
import { TG_CODE_RE as TG_CODE } from './telegram-code.ts';

/**
 * Every message body stays at or under 2,000 bytes of JSON before sealing. Spike 8 (Nov 25, mainnet) found the nodes
 * refuse anything over about 2,870 bytes of text (4,096 characters once sealed): 2,800 bytes passed, 2,900 did not.
 */
export const MAX_BODY_BYTES = 2000;
export const bodyBytes = (payload: object) => new TextEncoder().encode(JSON.stringify(payload)).length;
const MAX_PARTS = 64;
export type Unsubscription = { type: typeof UNSUBSCRIBE; owner: string };
/** One complete, verified subscription message (all its parts), as the watcher's ledger sees it. */
export type SubscriptionRequest = { id: string; owner: string; createdAt: number; files: WatchedFile[]; pay?: PaymentPayload; lang?: MsgLang };
export type AlertBody = { type: typeof ALERT; text: string; file: string; node: string; deleteFrom: string | null; link: string };

/** Rejects anything that could carry a file key: only these fields, labels without "#k=", and hashes only. */
export function checkSubscription(s: unknown): Subscription {
  const bad = (why: string) => { throw Object.assign(new Error(`Not a valid subscription: ${why}`), { code: 'bad-subscription' }); };
  if (!s || typeof s !== 'object') bad('not an object');
  const o = s as Record<string, unknown>;
  const keys = Object.keys(o).sort().join();
  const base = keys.split(',').filter((k) => k !== 'part' && k !== 'tg' && k !== 'pay' && k !== 'lang').join();
  if (base !== 'files,owner,type') bad('unexpected fields');
  if (o.pay !== undefined) checkPayShape(o.pay, bad);
  if (o.tg !== undefined && (typeof o.tg !== 'string' || !TG_CODE.test(o.tg))) bad('tg must be a 43-character base64url code');
  if (o.lang !== undefined && !MSG_LANGS.includes(o.lang as MsgLang)) bad('lang must be en or zh-CN');
  if (o.part !== undefined) {
    const p = o.part as unknown[];
    if (!Array.isArray(p) || p.length !== 2 || !p.every((n) => Number.isInteger(n)) || (p[0] as number) < 1 || (p[0] as number) > (p[1] as number) || (p[1] as number) > MAX_PARTS) bad('part must be [i, n] with 1 <= i <= n <= 64');
  }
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

/** Only the x402 v2 shape, with nothing extra. The watcher checks the values against its own requirements later. */
function checkPayShape(p: unknown, bad: (why: string) => never) {
  const o = p as any, hex = (s: unknown, n: number) => typeof s === 'string' && new RegExp(`^0x[0-9a-fA-F]{${n}}$`).test(s), num = (s: unknown) => typeof s === 'string' && /^[0-9]{1,30}$/.test(s);
  if (!o || typeof o !== 'object' || Object.keys(o).sort().join() !== 'accepted,payload,resource,x402Version' || o.x402Version !== 2) bad('pay must be an x402 v2 payment payload');
  const a = o.payload?.authorization;
  if (!o.payload || Object.keys(o.payload).sort().join() !== 'authorization,signature' || !hex(o.payload.signature, 130)) bad('pay.payload must hold a 65-byte signature and an authorization');
  if (!a || Object.keys(a).sort().join() !== 'from,nonce,to,validAfter,validBefore,value' || !hex(a.from, 40) || !hex(a.to, 40) || !hex(a.nonce, 64) || !num(a.value) || !num(a.validAfter) || !num(a.validBefore)) bad('pay.payload.authorization is not an EIP-3009 authorization');
  if (!o.accepted || typeof o.accepted !== 'object' || !o.resource || typeof o.resource.url !== 'string') bad('pay.accepted and pay.resource are required');
}

type Sealing = { recipientKey: Uint8Array; ownKey: Uint8Array | BoxKeyPair };

async function sendSealed(client: RelayClient, servers: string[], auth: Auth, from: string, to: string, payload: object, seal: Sealing, now: number) {
  const body = sealNoticeBody(JSON.stringify(payload), seal.recipientKey, seal.ownKey);
  const notice = makeNotice({ from, to, kind: 'body', body, createdAt: now });
  const signed = await signNotice(auth, notice);
  const sent = await submitNotice(client, servers, auth, signed);
  return { id: signed.id as string, server: sent.server as string };
}

/**
 * Splits a subscription into parts that each fit MAX_BODY_BYTES. A file with many blocks is spread over several
 * parts (same label and root, a share of the objects each). Every part says [i, n]; the watcher only uses a
 * subscription once all n parts with the same timestamp have arrived.
 */
export function packSubscription(owner: string, files: WatchedFile[], tg?: string, pay?: PaymentPayload, lang?: MsgLang): Subscription[] {
  checkSubscription({ type: SUBSCRIBE, owner, files, ...(tg ? { tg } : {}), ...(pay ? { pay } : {}), ...(lang ? { lang } : {}) });   // the whole request must be valid before it is split
  const parts: WatchedFile[][] = [];
  let cur: WatchedFile[] = [];
  // The payment rides in part 1 only, so it counts against every part's budget (the worst case).
  const size = (fs: WatchedFile[]) => bodyBytes({ type: SUBSCRIBE, owner, files: fs, part: [MAX_PARTS, MAX_PARTS], ...(tg ? { tg } : {}), ...(pay ? { pay } : {}), ...(lang ? { lang } : {}) });
  for (const f of files) {
    let entry: WatchedFile = { label: f.label, root: f.root, objects: [] };
    cur.push(entry);
    if (size(cur) > MAX_BODY_BYTES) { cur.pop(); if (cur.length) parts.push(cur); cur = [entry]; }
    for (const h of f.objects) {
      entry.objects.push(h);
      if (size(cur) > MAX_BODY_BYTES) {
        entry.objects.pop();
        parts.push(cur);
        entry = { label: f.label, root: f.root, objects: [h] };
        cur = [entry];
      }
    }
  }
  if (cur.length) parts.push(cur);
  if (parts.length > MAX_PARTS) throw Object.assign(new Error(`Too many blocks to watch in one subscription (${parts.length} parts, at most ${MAX_PARTS}).`), { code: 'too-large' });
  // The Telegram code rides in every part, so it counts only once the whole subscription has arrived and verified.
  return parts.map((fs, i) => ({ type: SUBSCRIBE, owner, files: fs, part: [i + 1, parts.length] as [number, number], ...(tg ? { tg } : {}), ...(pay && i === 0 ? { pay } : {}), ...(lang && i === 0 ? { lang } : {}) }));
}

/** Owner -> Gris: "watch these files and tell me in my TapeRelay inbox". Signed in the owner's browser, in as many parts as needed. */
export async function subscribe(o: { client: RelayClient; servers: string[]; auth: Auth; owner: string; gris: string; files: WatchedFile[]; seal: Sealing; now: number; enabled?: boolean; tg?: string; pay?: PaymentPayload; lang?: MsgLang }) {
  requireSigned('Subscribe with my signature', o.enabled);
  const sent = [];
  for (const payload of packSubscription(o.owner, o.files, o.tg, o.pay, o.lang)) sent.push(await sendSealed(o.client, o.servers, o.auth, o.owner, o.gris, payload, o.seal, o.now));
  return { id: sent[0].id, server: sent[0].server, parts: sent.length, ids: sent.map((x) => x.id) };
}

export async function unsubscribe(o: { client: RelayClient; servers: string[]; auth: Auth; owner: string; gris: string; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Unsubscribe', o.enabled);
  return sendSealed(o.client, o.servers, o.auth, o.owner, o.gris, { type: UNSUBSCRIBE, owner: o.owner }, o.seal, o.now);
}

/** Owner -> Gris: "remove every Telegram chat linked to my circuit". Sealed and signed like a subscription. */
export async function telegramUnlink(o: { client: RelayClient; servers: string[]; auth: Auth; owner: string; gris: string; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Unlink all Telegram chats', o.enabled);
  return sendSealed(o.client, o.servers, o.auth, o.owner, o.gris, { type: TELEGRAM_UNLINK, owner: o.owner }, o.seal, o.now);
}

/** Trims an alert so its body fits MAX_BODY_BYTES: short fields are capped, then the text is cut (whole characters) with "…". */
export function fitAlert(a: Omit<AlertBody, 'type'>): AlertBody {
  const cut = (s: string, n: number) => [...String(s ?? '')].slice(0, n).join('');
  const out: AlertBody = { type: ALERT, text: String(a.text ?? ''), file: cut(a.file, 120), node: cut(a.node, 64), deleteFrom: a.deleteFrom ? cut(a.deleteFrom, 32) : null, link: cut(a.link, 200) };
  if (bodyBytes(out) <= MAX_BODY_BYTES) return out;
  const chars = [...out.text];
  let lo = 0, hi = chars.length;
  while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (bodyBytes({ ...out, text: chars.slice(0, mid).join('') + '…' }) <= MAX_BODY_BYTES) lo = mid; else hi = mid - 1; }
  return { ...out, text: chars.slice(0, lo).join('') + '…' };
}

/** Gris -> owner: one alert, as a sealed circuit message from Gris's circuit. Runs in the watcher. */
export async function sendAlert(o: { client: RelayClient; servers: string[]; auth: Auth; gris: string; owner: string; alert: Omit<AlertBody, 'type'>; seal: Sealing; now: number; enabled?: boolean }) {
  requireSigned('Alerts as circuit messages', o.enabled);
  return sendSealed(o.client, o.servers, o.auth, o.gris, o.owner, fitAlert(o.alert), o.seal, o.now);
}

/**
 * Orders servers so those that keep unread messages longest come first (from each node's /v1/info retention).
 * Spike 6: relay1 keeps unread inbox messages 3 days, relays 2 to 5 keep them 30.
 */
export function preferLongInbox(servers: string[], inboxDays: Record<string, number>): string[] {
  const days = (s: string) => inboxDays[s.slice(0, s.lastIndexOf(':'))] ?? 0;
  return servers.map((s, i) => ({ s, i })).sort((a, b) => days(b.s) - days(a.s) || a.i - b.i).map((x) => x.s);
}

export type InboxItem = { id: string; from: string; createdAt: number; status: string; accepted: boolean };

/**
 * Turns the library's "unverifiable" into something I can act on: which address signed the session that signed the
 * notice, and which address holds the circuit now. Both are public; no key or body is shown.
 */
async function explainUnverified(item: any, reason: string, holderOf: (a: string) => Promise<string | null>): Promise<string> {
  if (reason !== 'unverifiable') return reason;
  const from = String(item.notice?.from ?? '');
  const copy = Array.isArray(item.copies) && item.copies.length ? item.copies[0] : item;
  let signer: string | null = null, holder: string | null = null;
  try { signer = copy.delegation ? delegationSigner(copy.delegation, from, 'send') : null; } catch { signer = null; }
  try { holder = await holderOf(from); } catch { holder = null; }
  if (!copy.delegation) return `unverifiable: not signed by ${from}'s holder ${holder ?? '(unknown)'}, and no session delegation attached`;
  if (!signer) return 'unverifiable: the session delegation does not carry the "send" scope, or its signature does not check out';
  if (holder && signer.toLowerCase() !== holder.toLowerCase()) return `unverifiable: the session was signed by ${signer}, but ${from} is held by ${holder}. Sign with the holder's account`;
  return `unverifiable: the session was signed by ${signer} (the holder), but its time window or servers do not cover this notice`;
}

/**
 * The watcher reads Gris's inbox and rebuilds the subscriber list. A notice counts only when the library verifies
 * it (signed by the sender circuit's current holder or a valid session of it), it opens with Gris's key, and the
 * owner named inside is the circuit that signed it. The latest message per owner wins.
 */
export async function readSubscriptions(o: { client: RelayClient; servers: string[]; auth: Auth; self: string; keyPair: BoxKeyPair; holderOf: (account: string) => Promise<string | null>; cursors?: Record<string, string | null>; enabled?: boolean }) {
  requireSigned('Reading subscriptions', o.enabled);
  const self = normalizeCircuitInput(o.self) ?? o.self;   // notices say 1.2.449.tape; a caller may pass 1.2.449
  const myKey = keyString(o.keyPair.publicKey);
  const pulled = await pullInbox(o.client, o.servers, o.auth, { cursors: o.cursors ?? {} });
  // Per owner: subscription parts grouped by timestamp, and the latest unsubscribe.
  const groups = new Map<string, Map<number, { of: number; parts: Map<number, Subscription> }>>();
  const unsub = new Map<string, number>();
  // Every verified Telegram unlink. The watcher names each by its signed sender and date, so a replay (the same
  // notice again, from any relay) is applied once.
  const tgUnlinks: Array<{ id: string; owner: string; createdAt: number }> = [];
  const rejected: Array<{ id: string; reason: string }> = [];
  // One line per inbox item, for --show-subscriptions and the watcher's log: what it was and what Gris did with it.
  const items: InboxItem[] = [];
  const note = (item: any, status: string, accepted: boolean) => items.push({ id: String(item.id), from: String(item.notice?.from ?? '?'), createdAt: Number(item.notice?.createdAt ?? 0), status, accepted });
  const reject = (item: any, reason: string) => { rejected.push({ id: String(item.id), reason }); note(item, reason, false); };
  for (const item of pulled.items as any[]) {
    let v: any;
    try { v = await verifyPulled(item, { self, holderOf: o.holderOf }); } catch (e) { reject(item, 'could not verify now (chain read failed)'); continue; }
    if (!v.ok && v.reason === 'not-mine') { reject(item, `not-mine: addressed to ${String(item.notice?.to)}, but this watcher is ${self}`); continue; }
    if (!v.ok) { reject(item, await explainUnverified(item, v.reason, o.holderOf)); continue; }
    const opened = openNoticeBody(v, o.keyPair);
    let msg: any = null;
    try { msg = opened?.text ? JSON.parse(opened.text) : null; } catch { msg = null; }
    if (!opened) { reject(item, `sealed to an old key, resubscribe: it does not open with Gris's current key ${myKey}. A sealed body names no key in the clear, so the old key cannot be shown`); continue; }
    if (msg?.type === ALERT) { note(item, 'a Gris alert, not a subscription', false); continue; }
    if (!msg || msg.owner !== v.from) { reject(item, msg ? `names owner ${String(msg.owner)} but was sent by ${v.from}` : 'opens, but is not a Gris message'); continue; }
    if (msg.type === UNSUBSCRIBE) { unsub.set(v.from, Math.max(unsub.get(v.from) ?? -1, v.createdAt)); note(item, 'unsubscribe', true); continue; }
    if (msg.type === TELEGRAM_UNLINK) {
      if (Object.keys(msg).sort().join() !== 'owner,type') { reject(item, 'not a valid Telegram unlink'); continue; }
      tgUnlinks.push({ id: String(item.id), owner: v.from, createdAt: v.createdAt }); note(item, 'unlink all Telegram chats', true); continue;
    }
    if (msg.type !== SUBSCRIBE) { reject(item, 'not a Gris message'); continue; }
    let sub: Subscription;
    try { sub = checkSubscription(msg); } catch (e) { reject(item, (e as Error).message); continue; }
    const [i, of] = sub.part ?? [1, 1];
    const byTime = groups.get(v.from) ?? new Map(); groups.set(v.from, byTime);
    const g = byTime.get(v.createdAt) ?? { of, parts: new Map() }; byTime.set(v.createdAt, g);
    if (g.of !== of) { reject(item, 'parts disagree on how many there are'); continue; }
    g.parts.set(i, sub);
    note(item, `subscription part ${i} of ${of}: ${sub.files.map((f) => f.label).join(', ')}`, true);
  }
  const subscribers: Subscription[] = [];
  const offers: Array<{ code: string; owner: string; createdAt: number; files: Array<{ label: string; root: string }> }> = [];
  const waiting: string[] = [];
  // Every complete, verified subscription, oldest first: the watcher's ledger adds files from each one (the first
  // watched file of an owner is free; an extra file needs the payment carried in its part 1).
  const requests: SubscriptionRequest[] = [];
  for (const [owner, byTime] of groups) {
    for (const [createdAt, g] of [...byTime.entries()].filter(([, g]) => g.parts.size === g.of).sort((a, b) => a[0] - b[0])) {
      const fs = new Map<string, WatchedFile>();
      for (let i = 1; i <= g.of; i++) for (const f of g.parts.get(i)!.files) {
        const had = fs.get(f.root);
        if (had) had.objects.push(...f.objects.filter((h) => !had.objects.includes(h)));
        else fs.set(f.root, { label: f.label, root: f.root, objects: [...f.objects] });
      }
      requests.push({ id: `${owner}@${createdAt}`, owner, createdAt, files: [...fs.values()], ...(g.parts.get(1)!.pay ? { pay: g.parts.get(1)!.pay } : {}), ...(g.parts.get(1)!.lang ? { lang: g.parts.get(1)!.lang } : {}) });
    }
  }
  requests.sort((a, b) => a.createdAt - b.createdAt);
  for (const [owner, byTime] of groups) {
    const complete = [...byTime.entries()].filter(([, g]) => g.parts.size === g.of).sort((a, b) => b[0] - a[0]);
    if ([...byTime.entries()].some(([t, g]) => g.parts.size < g.of && t > (complete[0]?.[0] ?? -1))) waiting.push(owner);
    const latest = complete[0];
    if (!latest || (unsub.get(owner) ?? -1) >= latest[0]) continue;
    const files = new Map<string, WatchedFile>();
    for (let i = 1; i <= latest[1].of; i++) for (const f of latest[1].parts.get(i)!.files) {
      const had = files.get(f.root);
      if (had) had.objects.push(...f.objects.filter((h) => !had.objects.includes(h)));
      else files.set(f.root, { label: f.label, root: f.root, objects: [...f.objects] });
    }
    const lang = latest[1].parts.get(1)!.lang;
    subscribers.push({ type: SUBSCRIBE, owner, files: [...files.values()], ...(lang ? { lang } : {}) });
    // A Telegram code counts only from the latest complete subscription, every part verified, all parts agreeing.
    const codes = new Set([...latest[1].parts.values()].map((p) => p.tg ?? ''));
    const code = [...codes][0];
    if (codes.size === 1 && code) offers.push({ code, owner, createdAt: latest[0], files: [...files.values()].map((f) => ({ label: f.label, root: f.root })) });
  }
  return { subscribers, offers, requests, unsubscribes: Object.fromEntries(unsub), tgUnlinks: tgUnlinks.sort((a, b) => a.createdAt - b.createdAt), rejected, waiting, items, cursors: pulled.cursors as Record<string, string | null>, errors: pulled.errors as unknown[] };
}

/** Owner side: open an alert from Gris in the owner's inbox (for the dashboard's own inbox view, if wanted). */
export function openAlert(verified: unknown, keyPair: BoxKeyPair): AlertBody | null {
  const opened = openNoticeBody(verified, keyPair);
  try { const m = opened?.text ? JSON.parse(opened.text) : null; return m?.type === ALERT ? m : null; } catch { return null; }
}
