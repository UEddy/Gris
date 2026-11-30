// Per-owner Telegram alerts through @tryGrisbot: one signature and one tap.
//
// The owner ticks "Also alert me on Telegram" when subscribing. The dashboard puts a random one-time code inside the
// sealed, signed subscription and opens https://t.me/tryGrisbot?start=<code>. Telegram sends the bot "/start <code>".
// The watcher reads that with getUpdates (long polling: no webhook, no open port), finds the code in an accepted,
// signature-verified subscription, and links that chat to the owner's circuit and files.
//
// What is stored (data dir, telegram-links.json, mode 0600): chat ids, owner circuit names, file labels and root
// hashes, the getUpdates offset, and SHA-256 hashes of codes already used or seen. Never a share-link key, never a
// message text. Logs say "linked" / "unlinked" with the owner and a count, never a chat id or a chat's contents.
//
// The owner can remove every chat linked to their circuit with one signed message (gris/telegram-unlink/v1), and an
// unsubscribe (gris/unsubscribe/v1) does the same. That closes the forwarded-link gap: whoever opened a forwarded
// link first is removed by the owner's own signature, without needing that chat's /stop.
//
// Telegram details used here (core.telegram.org, checked Nov 28):
//  - deep link https://t.me/<bot username>?start=<parameter>; the bot receives "/start <parameter>"; the parameter is
//    up to 64 characters from A-Z, a-z, 0-9, _ and - (base64url fits);
//  - getUpdates(offset, timeout, allowed_updates): an update is confirmed once getUpdates is called with an offset
//    higher than its update_id; updates are kept at most 24 hours; it does not work while a webhook is set; after a
//    week with no updates the next update_id is chosen at random;
//  - sendMessage(chat_id, text): text is 1 to 4096 characters; link_preview_options { is_disabled: true };
//  - about one message per second per chat; on 429 the response carries parameters.retry_after.
import { createHash, timingSafeEqual } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Alert, AlertSink } from './alerts.ts';

import { BOT_USERNAME, TG_CODE_RE as CODE_RE, deepLink } from '../signed/telegram-code.ts';
export { BOT_USERNAME, CODE_RE, deepLink };
export const CODE_TTL_S = 30 * 60;
/** A subscription dated more than this far in the future is treated as dated now (the date is the owner's to set). */
const FUTURE_SLACK_S = 5 * 60;
const MAX_LINKS_PER_CHAT = 16;

export type Offer = { code: string; owner: string; createdAt: number; files: Array<{ label: string; root: string }> };
/** subAt: the date of the signed subscription the link came from (links made before Nov 30 have only linkedAt). */
export type ChatLink = { chat: number; owner: string; files: Array<{ label: string; root: string }>; linkedAt: number; subAt?: number };
/** applied: ids of owner unlinks and unsubscribes already applied, so a message read again is applied once. */
type Store = { offset: number; lastUpdateAt: number; links: ChatLink[]; used: string[]; seen: Record<string, number>; applied: string[] };
const MAX_APPLIED = 5000;

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

export type TelegramDeps = {
  token: string;
  dataDir: string;
  fetch: typeof fetch;
  api?: string;                                  // https://api.telegram.org, or a local mock in tests
  now: () => number;                             // unix seconds
  offers: () => Offer[];                         // codes from accepted, verified subscriptions (relay-alerts)
  refreshOffers?: () => Promise<unknown>;        // re-read Gris's inbox when a code is not known yet
  log: (line: string) => void;
};

export const REPLIES = {
  linked: (files: string[]) => `Linked. You'll get Gris alerts for ${files.join(', ')} here. Send /stop to unlink.`,
  help: 'To link this chat, subscribe on the Gris dashboard with "Also alert me on Telegram" ticked, then tap Open in Telegram.',
  unknown: 'This link was not found in a signed Gris subscription. If you just subscribed, wait a minute and tap the link again.',
  expired: 'This link has expired (links last 30 minutes). Subscribe again on the Gris dashboard to get a new one.',
  used: 'This link was already used. Subscribe again on the Gris dashboard to get a new one.',
  stopped: 'Unlinked. This chat will get no more Gris alerts. Your TapeRelay inbox alerts are not changed.',
  notLinked: 'This chat is not linked to any Gris subscription.',
  unlinkedByOwner: (owner: string) => `This chat was unlinked by the owner of ${owner.replace(/\.tape$/, '')}.`,
  status: (links: ChatLink[]) => `This chat gets Gris alerts for:\n${links.map((l) => `${l.files.map((f) => f.label).join(', ')} (${l.owner.replace(/\.tape$/, '')})`).join('\n')}\nSend /stop to unlink.`,
} as const;

/** Parses a command addressed to the bot. Anything that is not one of the three commands is ignored (null). */
export function parseCommand(text: unknown): { cmd: 'start' | 'stop' | 'status'; arg: string | null } | null {
  if (typeof text !== 'string' || text.length > 200) return null;
  const m = /^\/(start|stop|status)(?:@tryGrisbot)?(?:\s+(\S+))?\s*$/i.exec(text.trim());
  return m ? { cmd: m[1].toLowerCase() as 'start' | 'stop' | 'status', arg: m[2] ?? null } : null;
}

export function telegramLinks(d: TelegramDeps) {
  const api = `${d.api ?? 'https://api.telegram.org'}/bot${d.token}`;
  const path = join(d.dataDir, 'telegram-links.json');
  const load = (): Store => {
    try { const s = JSON.parse(readFileSync(path, 'utf8')); return { offset: Number(s.offset) || 0, lastUpdateAt: Number(s.lastUpdateAt) || 0, links: Array.isArray(s.links) ? s.links : [], used: Array.isArray(s.used) ? s.used : [], seen: s.seen && typeof s.seen === 'object' ? s.seen : {}, applied: Array.isArray(s.applied) ? s.applied : [] }; }
    catch { return { offset: 0, lastUpdateAt: 0, links: [], used: [], seen: {}, applied: [] }; }
  };
  let store = load();
  const save = () => {
    mkdirSync(dirname(path), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(store, null, 2) + '\n', { mode: 0o600 });
    renameSync(tmp, path);
    try { chmodSync(path, 0o600); } catch { /* not every file system has modes */ }
  };
  if (!existsSync(path)) save();

  // Replies per chat: at most one every 3 seconds and 20 an hour. Extra commands are dropped without a reply.
  const replyLog = new Map<number, number[]>();
  const mayReply = (chat: number) => {
    const t = d.now(), h = (replyLog.get(chat) ?? []).filter((x) => t - x < 3600);
    if (h.length >= 20 || (h.length && t - h[h.length - 1] < 3)) { replyLog.set(chat, h); return false; }
    h.push(t); replyLog.set(chat, h); return true;
  };

  async function call(method: string, body: object): Promise<any> {
    const r = await d.fetch(`${api}/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(method === 'getUpdates' ? 70_000 : 15_000) });
    const j: any = await r.json().catch(() => ({ ok: false, description: `HTTP ${r.status}` }));
    if (!j.ok) throw Object.assign(new Error(`telegram ${method}: ${j.error_code ?? r.status}`), { code: j.error_code ?? r.status, retryAfter: j.parameters?.retry_after });
    return j.result;
  }

  /** One message to one chat. A chat that blocked the bot (403) is unlinked. Never logs the text or the chat id. */
  async function send(chat: number, text: string): Promise<boolean> {
    const payload = { chat_id: chat, text: text.slice(0, 4096), link_preview_options: { is_disabled: true } };
    for (let i = 0; i < 2; i++) {
      try { await call('sendMessage', payload); return true; } catch (e) {
        const err = e as { code?: number; retryAfter?: number };
        if (err.code === 429 && i === 0) { await new Promise((r) => setTimeout(r, Math.min(30, err.retryAfter ?? 1) * 1000)); continue; }
        if (err.code === 403) { const n = store.links.filter((l) => l.chat === chat).length; store.links = store.links.filter((l) => l.chat !== chat); save(); d.log(`telegram: a chat blocked the bot, ${n} link(s) removed`); }
        else d.log(`telegram: send failed (${err.code ?? 'error'})`);
        return false;
      }
    }
    return false;
  }

  let lastRefresh = 0;
  const findOffer = (code: string) => {
    const want = Buffer.from(sha(code), 'hex');
    return d.offers().find((o) => CODE_RE.test(o.code) && timingSafeEqual(Buffer.from(sha(o.code), 'hex'), want)) ?? null;
  };

  /** Handles one update. Returns the reply sent, or null (ignored, or rate-limited). */
  async function handle(u: any): Promise<string | null> {
    const m = u?.message;
    if (!m || m.chat?.type !== 'private' || typeof m.chat?.id !== 'number') return null;
    const c = parseCommand(m.text);
    if (!c) return null;
    const chat = m.chat.id as number;
    const reply = async (text: string) => (mayReply(chat) && (await send(chat, text)) ? text : null);
    if (c.cmd === 'stop') {
      const mine = store.links.filter((l) => l.chat === chat);
      if (!mine.length) return reply(REPLIES.notLinked);
      store.links = store.links.filter((l) => l.chat !== chat); save();
      d.log(`telegram: a chat unlinked from ${mine.map((l) => l.owner).join(', ')}`);
      return reply(REPLIES.stopped);
    }
    if (c.cmd === 'status') {
      const mine = store.links.filter((l) => l.chat === chat);
      return reply(mine.length ? REPLIES.status(mine) : REPLIES.notLinked);
    }
    // /start
    if (!c.arg) return reply(REPLIES.help);
    if (!CODE_RE.test(c.arg)) return reply(REPLIES.unknown);
    const h = sha(c.arg);
    if (store.used.includes(h)) return reply(REPLIES.used);
    let offer = findOffer(c.arg);
    if (!offer && d.refreshOffers && d.now() - lastRefresh >= 20) {
      lastRefresh = d.now();
      try { await d.refreshOffers(); } catch { /* the hourly read tries again */ }
      offer = findOffer(c.arg);
    }
    if (!offer) return reply(REPLIES.unknown);
    // The code expires 30 minutes after the subscription's own date, or after the watcher first saw it if the
    // subscription is dated in the future (the owner's browser sets that date).
    const firstSeen = store.seen[h] ?? (store.seen[h] = d.now());
    const born = offer.createdAt > d.now() + FUTURE_SLACK_S ? firstSeen : Math.min(offer.createdAt, firstSeen);
    if (d.now() > born + CODE_TTL_S) { save(); return reply(REPLIES.expired); }
    store.used.push(h);
    store.links = store.links.filter((l) => !(l.chat === chat && l.owner === offer!.owner));
    if (store.links.filter((l) => l.chat === chat).length >= MAX_LINKS_PER_CHAT) { save(); return reply(REPLIES.unknown); }
    store.links.push({ chat, owner: offer.owner, files: offer.files.map((f) => ({ label: f.label, root: f.root })), linkedAt: d.now(), subAt: Math.min(offer.createdAt, d.now()) });
    save();
    d.log(`telegram: a chat linked to ${offer.owner} (${offer.files.length} file${offer.files.length === 1 ? '' : 's'})`);
    return reply(REPLIES.linked(offer.files.map((f) => f.label)));
  }

  /** One long poll. The offset is saved after each update, so a restart never handles an update twice. */
  async function pollOnce(timeout = 50): Promise<number> {
    // After a week with no updates Telegram picks the next update_id at random, so it can be lower than the saved
    // offset. Past 6 days the offset is left out: getUpdates then returns the earliest unconfirmed updates.
    const stale = !store.lastUpdateAt || d.now() - store.lastUpdateAt > 6 * 86400;
    const updates: any[] = await call('getUpdates', { ...(stale ? {} : { offset: store.offset }), timeout, allowed_updates: ['message'] });
    for (const u of updates) {
      if (typeof u.update_id !== 'number') continue;
      try { await handle(u); } catch { d.log('telegram: an update could not be handled'); }
      store.offset = stale ? u.update_id + 1 : Math.max(store.offset, u.update_id + 1);
      store.lastUpdateAt = d.now();
      save();
    }
    return updates.length;
  }

  let running = false;
  /** Long polling until stop(). Errors back off 5 to 60 seconds; nothing listens on a port. */
  function start() {
    if (running) return;
    running = true;
    void (async () => {
      let wait = 5;
      while (running) {
        try { await pollOnce(); wait = 5; } catch (e) {
          const err = e as { code?: number; retryAfter?: number };
          if (err.code === 409) d.log('telegram: getUpdates refused (409): a webhook is set or another watcher is polling this bot');
          else if (err.code === 401) { d.log('telegram: the bot token was refused (401); link polling stopped'); running = false; break; }
          await new Promise((r) => setTimeout(r, (err.retryAfter ?? wait) * 1000));
          wait = Math.min(60, wait * 2);
        }
      }
    })();
  }

  /**
   * The sink for owner alerts. `owners` says which subscribers an alert concerns (the same routing as the inbox
   * messages). A file alert goes only to chats linked for that file; a node alert to every chat linked to the owner.
   */
  function sink(owners: (a: Alert) => string[]): AlertSink {
    return async (a: Alert) => {
      const who = new Set(owners(a));
      if (!who.size) return;
      const chats = new Set<number>();
      for (const l of store.links) {
        if (!who.has(l.owner)) continue;
        if (a.file && !TO_OWNER.has(a.kind) && !l.files.some((f) => f.root === a.file)) continue;
        chats.add(l.chat);
      }
      for (const chat of chats) await send(chat, `Gris: ${a.text}`);
      if (chats.size) d.log(`telegram: ${a.kind} alert sent to ${chats.size} linked chat(s)`);
    };
  }

  /**
   * The owner's signed unlink or unsubscribe: removes every chat linked to `owner` from a subscription signed at or
   * before `signedAt` (a later subscription the owner linked again stays). Each removed chat gets one last message.
   * `id` names the signed message; one already applied returns null and changes nothing. Other owners' links in the
   * same chat are kept. The log names the owner and a count, never a chat id.
   */
  async function unlinkOwner(owner: string, signedAt: number, id: string): Promise<number | null> {
    if (store.applied.includes(id)) return null;
    const gone = store.links.filter((l) => l.owner === owner && (l.subAt ?? l.linkedAt) <= signedAt);
    store.links = store.links.filter((l) => !gone.includes(l));
    store.applied.push(id);
    if (store.applied.length > MAX_APPLIED) store.applied = store.applied.slice(-MAX_APPLIED);
    save();
    const chats = [...new Set(gone.map((l) => l.chat))];
    d.log(`telegram: ${chats.length} chat(s) unlinked by owner ${owner}`);
    for (const chat of chats) await send(chat, REPLIES.unlinkedByOwner(owner));
    return chats.length;
  }

  /** A labelled test message to every linked chat (pc-day end-to-end test). */
  async function sendTest(): Promise<number> {
    let n = 0;
    for (const l of store.links) if (await send(l.chat, `Gris: test alert. This chat is linked for ${l.files.map((f) => f.label).join(', ')}. Real alerts arrive like this one when a watched file loses a copy or a record, or a node it uses is in trouble.`)) n++;
    return n;
  }

  return { handle, pollOnce, start, stop: () => { running = false; }, sink, sendTest, unlinkOwner, links: () => store.links, offset: () => store.offset, reload: () => { store = load(); } };
}
export type TelegramLinks = ReturnType<typeof telegramLinks>;

/** The owner's reply over TapeRelay after a signed unlink. */
export const unlinkReply = (n: number) => `Unlinked ${n} Telegram chat(s). Watching continues.`;

/**
 * What the watcher does with each verified unlink or unsubscribe from relay-alerts: remove that owner's chats, and
 * for an unlink, tell the owner how many as a TapeRelay message (kind "account", to that owner only).
 */
export function unlinkHandler(links: Pick<TelegramLinks, 'unlinkOwner'>, alert: (kind: string, text: string, file?: string, node?: string, owner?: string) => Promise<void>) {
  return async (u: { kind: 'unlink' | 'unsubscribe'; owner: string; signedAt: number; id: string }) => {
    const n = await links.unlinkOwner(u.owner, u.signedAt, u.id);
    if (n !== null && u.kind === 'unlink') await alert('account', unlinkReply(n), undefined, undefined, u.owner);
  };
}

/** Owners an alert concerns, from the subscriptions and (for node alerts) the nodes each owner's app uses. */
/** Alerts for one named owner: billing (receipts, refusals, lapse warnings) and account (unlink confirmations). */
export const TO_OWNER = new Set(['billing', 'account']);

export function ownersFor(a: Alert, subs: Array<{ owner: string; files: Array<{ root: string }> }>, ownerNodes: Map<string, string[]>): string[] {
  if (TO_OWNER.has(a.kind)) return a.owner ? [a.owner] : [];   // that owner only
  if (a.kind === 'copies' || a.kind === 'record') return a.file ? subs.filter((s) => s.files.some((f) => f.root === a.file)).map((s) => s.owner) : [];
  if (a.kind === 'verdict' || a.kind.startsWith('cutoff')) {
    if (!a.node) return subs.map((s) => s.owner);
    // Node trouble goes to owners whose app uses that node. If an owner's nodes could not be read, they get it.
    return subs.filter((s) => { const n = ownerNodes.get(s.owner); return !n || n.includes(a.node!); }).map((s) => s.owner);
  }
  return [];   // operator alerts: failed or missed epochs, low gas, daily summary, mismatches
}
