// Alerts as TapeRelay circuit messages from Gris's circuit, to every owner who subscribed with their signature.
// Off unless SIGNED_FEATURES is true AND the watcher's env file has all three of:
//   TAPERELAY_KEY       Gris's own developer key (trk1_...), made in the TapeRelay console by the holder of Gris's
//                       circuit, with the "send" and "inbox" scopes only. It lives only in /etc/gris/watcher.env.
//   GRIS_CIRCUIT        Gris's circuit name, for example 1.2.900
//   GRIS_BOX_SECRET     the secret half of the encryption key published in Gris's discovery file (64 hex)
// None of these is ever logged; errors name the variable, never its value.
import { createClient } from '@taperelay/client';
import { developerKeyAuth, serversOfKey } from '@taperelay/client/src/devkey.mjs';
import { publicKeyOf } from '@taperelay/client/src/sealedbox.mjs';
import { normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { SIGNED_FEATURES } from '../signed/flag.ts';
import { openAlert, preferLongInbox, readSubscriptions, sendAlert, type InboxItem, type Subscription } from '../signed/messages.ts';
import { pullInbox, verifyPulled } from '@taperelay/client/src/inbox.mjs';
import { holderReader, recipientKeyOf } from '../signed/identity.ts';
import type { Auth, BoxKeyPair, RelayClient } from '../signed/types.ts';
import type { Rpc } from '../engine/chain.ts';
import { nodeInfo } from '../engine/http.ts';
import { nodesOf } from '../engine/node-deps.ts';
import type { Alert, AlertSink } from './alerts.ts';
import type { FileRef } from '../engine/types.ts';
import { ownersFor, TO_OWNER, type Offer } from './telegram-links.ts';
import { M, textFor } from '../i18n/messages.ts';
import type { MsgLang } from '../signed/messages.ts';
import type { WatchLedger } from './ledger.ts';

/**
 * Which subscribers an alert concerns. File alerts go to the owners of that file; node alerts to owners whose app
 * uses that node (or whose nodes could not be read); cutoff alerts to every owner. Operator alerts (failed or missed
 * epochs, low gas, the daily summary, mismatches) go to no owner: they stay in my own log and on TELEGRAM_CHAT_ID.
 * The same routing feeds the TapeRelay inbox and the owner's linked Telegram chats.
 */
export function routeAlert(a: Alert, subs: Subscription[], ownerNodes: Map<string, string[]> = new Map()): Subscription[] {
  const owners = new Set(ownersFor(a, subs, ownerNodes));
  return subs.filter((s) => owners.has(s.owner));
}

export type RelayDeps = {
  client: RelayClient; servers: string[]; auth: Auth; gris: string; keyPair: BoxKeyPair;
  holderOf: (account: string) => Promise<string | null>; recipientKeyOf: (account: string) => Promise<Uint8Array>;
  link: string; now: () => number; log: (line: string) => void;
  nodesOf?: (circuit: string) => Promise<string[]>;   // the hosts an owner's app uses, for routing node alerts
  inboxDays?: () => Promise<Record<string, number>>;   // host -> days unread messages are kept, from /v1/info
};

/**
 * Called for each verified owner message that removes Telegram chats: an unlink (gris/telegram-unlink/v1) or an
 * unsubscribe (gris/unsubscribe/v1). `id` names the message, so the callee applies each one once.
 */
export type OwnerUnlink = (u: { kind: 'unlink' | 'unsubscribe'; owner: string; signedAt: number; id: string }) => Promise<void>;

/** The sink itself, with everything injected so it is tested against the mock nodes. */
export type RelaySink = AlertSink & { refresh(): Promise<number>; subscribers(): Subscription[]; offers(): Offer[]; ownerNodes(): Map<string, string[]>; useLedger(l: WatchLedger): void; useTelegram(f: OwnerUnlink): void; langOf(owner: string): MsgLang; sendTest(): Promise<number>; inboxAlerts(): Promise<Array<{ from: string; at: number; text: string }>>; inspect(): Promise<InboxItem[]> };

export function relaySink(d: RelayDeps, opts: { enabled?: boolean } = {}): RelaySink {
  const enabled = opts.enabled ?? SIGNED_FEATURES;
  let subs: Subscription[] = [];
  let offers: Offer[] = [];
  let ledger: WatchLedger | null = null;
  let onUnlink: OwnerUnlink | null = null;
  const ownerNodes = new Map<string, string[]>();
  let ordered = false;
  const loggedRejects = new Set<string>();
  /** An owner's language: the ledger's record of their latest subscription, else the subscription itself; English by default. */
  const langOf = (owner: string): MsgLang => ledger ? ledger.langOf(owner) : (subs.find((s) => s.owner === owner)?.lang ?? 'en');
  const sink = (async (a: Alert) => {
    if (!enabled) return;
    const targets = TO_OWNER.has(a.kind) ? (a.owner ? [{ type: 'gris/subscribe/v1' as const, owner: a.owner, files: [] }] : []) : routeAlert(a, subs, ownerNodes);
    for (const s of targets) {
      try {
        const recipientKey = await d.recipientKeyOf(s.owner);
        const file = s.files.find((f) => f.root === a.file)?.label ?? '';
        await sendAlert({ client: d.client, servers: d.servers, auth: d.auth, gris: d.gris, owner: s.owner, alert: { text: textFor(a, langOf(s.owner)), file, node: '', deleteFrom: null, link: d.link }, seal: { recipientKey, ownKey: d.keyPair }, now: d.now(), enabled });
        d.log(`circuit message sent to ${s.owner}`);
      } catch (e) { d.log(`circuit message to ${s.owner} failed: ${(e as { code?: string }).code ?? 'error'}`); }
    }
  }) as RelaySink;
  sink.subscribers = () => subs;
  sink.useLedger = (l) => { ledger = l; };
  sink.useTelegram = (f) => { onUnlink = f; };
  sink.langOf = langOf;
  sink.offers = () => offers;
  sink.ownerNodes = () => ownerNodes;
  /** Read only: the whole inbox, one line per item, with what Gris did with it. */
  sink.inspect = async () => (await readSubscriptions({ client: d.client, servers: d.servers, auth: d.auth, self: d.gris, keyPair: d.keyPair, holderOf: d.holderOf, enabled })).items;
  /** Alerts that landed in Gris's own inbox, opened with Gris's key: proof of delivery when Gris subscribes to its own file. */
  sink.inboxAlerts = async () => {
    const pulled = await pullInbox(d.client, d.servers, d.auth, {});
    const out: Array<{ from: string; at: number; text: string }> = [];
    for (const item of pulled.items as any[]) {
      let v: any; try { v = await verifyPulled(item, { self: d.gris, holderOf: d.holderOf }); } catch { continue; }
      if (!v.ok) continue;
      const a = openAlert(v, d.keyPair);
      if (a) out.push({ from: v.from, at: v.createdAt, text: a.text });
    }
    return out.sort((x, y) => y.at - x.at);
  };
  /** One labelled test message to every subscriber, to prove delivery end to end. Returns how many were sent. */
  sink.sendTest = async () => {
    let n = 0;
    for (const s of subs) {
      const recipientKey = await d.recipientKeyOf(s.owner);
      const text = M.relayTest[langOf(s.owner) === 'zh-CN' ? 'zh' : 'en'](s.files.map((f) => f.label));
      await sendAlert({ client: d.client, servers: d.servers, auth: d.auth, gris: d.gris, owner: s.owner, alert: { text, file: '', node: '', deleteFrom: null, link: d.link }, seal: { recipientKey, ownKey: d.keyPair }, now: d.now(), enabled });
      d.log(`test message sent to ${s.owner}`); n++;
    }
    return n;
  };
  sink.refresh = async () => {
    if (!enabled) return 0;
    // Spike 6: relay1 keeps unread messages 3 days, relays 2 to 5 keep 30. Submit through the longest-keeping first.
    if (!ordered && d.inboxDays) { try { d.servers = preferLongInbox(d.servers, await d.inboxDays()); } catch { /* keep the key's order */ } ordered = true; }
    // The whole inbox every round (it holds at most 30 days), so an unsubscribe or a late part always counts.
    const r = await readSubscriptions({ client: d.client, servers: d.servers, auth: d.auth, self: d.gris, keyPair: d.keyPair, holderOf: d.holderOf, enabled });
    offers = r.offers;
    // With the ledger (the live watcher), every verified subscription adds files to it, and what Gris checks comes
    // from it; without one (tests of the old flow), the latest subscription per owner is the list.
    if (ledger) { await ledger.ingest(r.requests, r.unsubscribes); subs = ledger.subscribers(); } else subs = r.subscribers;
    // Owner-signed removals of Telegram chats. Watching and plans are not touched by an unlink; an unsubscribe has
    // already stopped the watching above and keeps any paid plan until its date.
    if (onUnlink) {
      const todo = [
        ...Object.entries(r.unsubscribes as Record<string, number>).map(([owner, at]) => ({ kind: 'unsubscribe' as const, owner, signedAt: at, id: `unsubscribe:${owner}:${at}` })),
        ...r.tgUnlinks.map((u) => ({ kind: 'unlink' as const, owner: u.owner, signedAt: u.createdAt, id: `unlink:${u.owner}:${u.createdAt}` })),
      ].sort((x, y) => x.signedAt - y.signedAt);
      for (const u of todo) { try { await onUnlink(u); } catch { d.log(`telegram: an unlink for ${u.owner} could not be applied`); } }
    }
    if (d.nodesOf) for (const s of subs) { try { ownerNodes.set(s.owner, (await d.nodesOf(s.owner)).map((h) => h.replace(/:\d+$/, ''))); } catch { ownerNodes.delete(s.owner); } }
    // Each rejected item once per watcher run: id, sender and reason only (never a body or a key).
    // --show-subscriptions lists them all again whenever I ask.
    const fresh = r.items.filter((i) => !i.accepted && i.status !== 'a Gris alert, not a subscription' && !loggedRejects.has(i.id));
    for (const x of fresh) { loggedRejects.add(x.id); d.log(`subscription ${x.id.slice(0, 16)}… from ${x.from} rejected: ${x.status}`); }
    if (r.waiting.length) d.log(`waiting for the rest of a subscription from ${r.waiting.join(', ')}`);
    return subs.length;
  };
  return sink;
}

/** Builds the sink from the env file, or returns null (flag off, or a variable missing). */
export function relaySinkFromEnv(env: NodeJS.ProcessEnv, rpc: Rpc, log: (line: string) => void): RelaySink | null {
  if (!SIGNED_FEATURES) return null;
  const missing = ['TAPERELAY_KEY', 'GRIS_CIRCUIT', 'GRIS_BOX_SECRET'].filter((k) => !env[k]);
  if (missing.length) { log(`circuit-message alerts are off: ${missing.join(', ')} not set`); return null; }
  if (!/^[0-9a-f]{64}$/.test(env.GRIS_BOX_SECRET!)) { log('circuit-message alerts are off: GRIS_BOX_SECRET is not 64 hex characters'); return null; }
  // Notices are addressed to the full circuit name (1.2.449.tape). The env file may say 1.2.449, so normalise it:
  // comparing the short form with a notice's "to" made every message "not-mine" until Nov 26.
  const gris = normalizeCircuitInput(env.GRIS_CIRCUIT!);
  if (!gris) { log(`circuit-message alerts are off: GRIS_CIRCUIT (${env.GRIS_CIRCUIT}) is not a circuit name like 1.2.449`); return null; }
  const secretKey = Uint8Array.from(Buffer.from(env.GRIS_BOX_SECRET!, 'hex'));
  return relaySink({
    client: createClient(), servers: serversOfKey(env.TAPERELAY_KEY), auth: developerKeyAuth(env.TAPERELAY_KEY), gris,
    keyPair: { secretKey, publicKey: publicKeyOf(secretKey) }, holderOf: holderReader(rpc), recipientKeyOf: (a) => recipientKeyOf(rpc, a),
    link: env.GRIS_DASHBOARD_URL ?? '', now: () => Math.floor(Date.now() / 1000), log,
    nodesOf: async (c) => (await nodesOf(c)).map(String),
    inboxDays: async () => {
      const out: Record<string, number> = {};
      for (const s of serversOfKey(env.TAPERELAY_KEY)) {
        const host = s.slice(0, s.lastIndexOf(':'));
        const ni = await nodeInfo(fetch, host);
        const days = Number(ni.info?.retention?.inboxDays);
        if (Number.isFinite(days)) out[host] = days;
      }
      return out;
    },
  });
}

/**
 * Subscribed files as FileRefs for the epoch's keyless checks, within a budget of objects per epoch. They are used
 * for alerts only, never for the on-chain grade: otherwise anyone could pull a node's grade down by subscribing a
 * file that is deliberately missing from it.
 */
/** Objects checked per epoch for subscribed files (GRIS_MAX_OBJECTS overrides). Sized by scripts/bench-epoch.mjs. */
export const MAX_SUBSCRIBED_OBJECTS = 6000;
/** Subscribed files checked at the same time (each file's own requests run 8 at a time inside checkFile). */
export const FILE_CONCURRENCY = 6;

/** Runs `check` over the files with at most `concurrency` at once; one failure never stops the rest. */
export async function checkSubscribed<T>(refs: FileRef[], check: (r: FileRef) => Promise<T>, concurrency = FILE_CONCURRENCY): Promise<Array<{ ref: FileRef; ok: true; value: T } | { ref: FileRef; ok: false; error: string }>> {
  const out: Array<{ ref: FileRef; ok: true; value: T } | { ref: FileRef; ok: false; error: string }> = new Array(refs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, refs.length) }, async () => {
    while (next < refs.length) {
      const i = next++;
      try { out[i] = { ref: refs[i], ok: true, value: await check(refs[i]) }; }
      catch (e) { out[i] = { ref: refs[i], ok: false, error: String((e as Error)?.message ?? e).slice(0, 200) }; }
    }
  }));
  return out;
}
export async function subscribedRefs(subs: Subscription[], nodesOfCircuit: (c: string) => Promise<string[]>, budget = MAX_SUBSCRIBED_OBJECTS) {
  const refs: FileRef[] = [];
  const skipped: string[] = [];
  let used = 0;
  for (const s of subs) {
    let servers: string[];
    try { servers = await nodesOfCircuit(s.owner); } catch { skipped.push(`${s.owner} (its nodes could not be read)`); continue; }
    for (const f of s.files) {
      if (used + f.objects.length > budget) { skipped.push(`${f.label} of ${s.owner} (over the ${budget}-object budget this epoch)`); continue; }
      used += f.objects.length;
      refs.push({ id: f.root, kind: 'encrypted', source: 'listing', name: f.label, size: null, circuit: s.owner, servers, objects: f.objects.map((hash) => ({ hash, role: 'chunk' as const })) });
    }
  }
  return { refs, skipped };
}
