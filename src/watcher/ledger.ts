// What Gris watches, and for how long. Kept in the data dir (watching.json, mode 0600), because the subscription
// messages themselves leave the nodes' inboxes after 30 days (3 on relay1).
//
// Rules (my pricing):
//  - each owner's first watched file is free, for as long as they stay subscribed;
//  - each extra file costs 2 USD₮0 per 30 days: paid-until = max(now, current paid-until) + 30 days;
//  - 3 days before a paid file lapses the owner is warned (TapeRelay message, and linked Telegram chats); when it
//    lapses Gris stops watching it. Nothing is ever deleted: the file stays on its nodes, and paying again resumes.
// Stored: owner circuit names, file labels and object hashes, payer addresses, amounts, nonces and tx hashes.
// Never a signature, never a share-link key.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Subscription, SubscriptionRequest, WatchedFile } from '../signed/messages.ts';
import { PERIOD_S, PRICE_ATOMIC, WARN_BEFORE_S, USDT0_DECIMALS, priceText } from '../signed/payment.ts';
import { settlePayment, type PayDeps } from './payments.ts';

export type FileEntry = { label: string; root: string; objects: string[]; since: number; free: boolean; paidUntil: number | null; warnedFor: number | null; stopped: boolean };
export type Payment = { owner: string; root: string; label: string; payer: string; amount: string; tx: string; nonce: string; paidUntil: number; at: number };
type Store = { owners: Record<string, { files: Record<string, FileEntry>; unsubscribedAt: number | null }>; processed: string[]; nonces: string[]; txs: string[]; payments: Payment[] };

export type LedgerDeps = {
  dataDir: string;
  now: () => number;
  pay: PayDeps | null;                  // null: payments are off
  payOff?: string;                      // why they are off, said to the owner
  notify: (owner: string, text: string, file?: string) => Promise<void>;
  log: (line: string) => void;
};

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const usd = (atomic: bigint | string) => `${Number(BigInt(atomic)) / 10 ** USDT0_DECIMALS} USD₮0`;
export const extendPaidUntil = (current: number | null, now: number) => Math.max(now, current ?? 0) + PERIOD_S;

export function watchLedger(d: LedgerDeps) {
  const path = join(d.dataDir, 'watching.json');
  const load = (): Store => {
    try { const s = JSON.parse(readFileSync(path, 'utf8')); return { owners: s.owners ?? {}, processed: s.processed ?? [], nonces: s.nonces ?? [], txs: s.txs ?? [], payments: s.payments ?? [] }; }
    catch { return { owners: {}, processed: [], nonces: [], txs: [], payments: [] }; }
  };
  let s = load();
  const save = () => {
    mkdirSync(d.dataDir, { recursive: true });
    writeFileSync(`${path}.tmp`, JSON.stringify(s, null, 2) + '\n', { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
    try { chmodSync(path, 0o600); } catch { /* not every file system has modes */ }
  };
  const active = (f: FileEntry, now: number) => !f.stopped && (f.free || (f.paidUntil ?? 0) > now);
  const freeOf = (owner: string) => Object.values(s.owners[owner]?.files ?? {}).find((f) => f.free) ?? null;

  async function addPaid(owner: string, f: WatchedFile, pay: SubscriptionRequest['pay']) {
    const label = f.label;
    if (!d.pay) { await d.notify(owner, `${label} was not added: payments are off${d.payOff ? ` (${d.payOff})` : ''}. Your free file is still watched.`, f.root); return; }
    if (!pay) {
      const free = freeOf(owner);
      await d.notify(owner, `${label} is an extra file: watching it costs ${priceText}. Your free file is ${free?.label ?? 'already in use'}. Subscribe again from the Gris dashboard with the payment, one signature in your wallet.`, f.root);
      return;
    }
    const used = { nonces: new Set(s.nonces), txs: new Set(s.txs) };
    const r = await settlePayment(pay, d.pay, used);
    if (!r.ok) { d.log(`payment for ${label} of ${owner} refused: ${r.reason}`); await d.notify(owner, `Payment for ${label} was not taken, so it is not watched: ${r.reason}. Nothing was charged unless a tx hash is shown.`, f.root); return; }
    const now = d.now();
    const o = s.owners[owner];
    const had = o.files[f.root];
    const paidUntil = extendPaidUntil(had?.paidUntil ?? null, now);
    o.files[f.root] = { label, root: f.root, objects: [...new Set([...(had?.objects ?? []), ...f.objects])], since: had?.since ?? now, free: false, paidUntil, warnedFor: null, stopped: false };
    s.nonces = [...used.nonces]; s.txs = [...used.txs];
    s.payments.push({ owner, root: f.root, label, payer: r.payer, amount: PRICE_ATOMIC.toString(), tx: r.tx, nonce: r.nonce, paidUntil, at: now });
    save();
    d.log(`payment credited: ${label} of ${owner}, ${usd(PRICE_ATOMIC)} from ${r.payer}, tx ${r.tx}, paid until ${day(paidUntil)}`);
    await d.notify(owner, `Paid: ${usd(PRICE_ATOMIC)} for ${label}. Gris watches it until ${day(paidUntil)}. Transaction on X Layer: ${r.tx}`, f.root);
  }

  /** Applies every new verified subscription and unsubscribe, oldest first. Each is applied once. */
  async function ingest(requests: SubscriptionRequest[], unsubscribes: Record<string, number>) {
    const events: Array<{ at: number; id: string; run: () => Promise<void> }> = [];
    for (const [owner, at] of Object.entries(unsubscribes)) events.push({ at, id: `${owner}@unsub@${at}`, run: async () => {
      const o = s.owners[owner];
      if (!o) return;
      o.files = {}; o.unsubscribedAt = at; save();
      d.log(`unsubscribed: ${owner}`);
    } });
    for (const r of requests) events.push({ at: r.createdAt, id: r.id, run: async () => {
      const o = (s.owners[r.owner] ??= { files: {}, unsubscribedAt: null });
      if (o.unsubscribedAt !== null && r.createdAt <= o.unsubscribedAt) return;
      let paidOne = false;
      for (const f of r.files) {
        const had = o.files[f.root];
        const now = d.now();
        if (had && active(had, now) && !(r.pay && !had.free && !paidOne)) {
          had.label = f.label; had.objects = [...new Set([...had.objects, ...f.objects])]; save();
          continue;
        }
        if (had?.free) continue;
        if (!freeOf(r.owner)) {
          o.files[f.root] = { label: f.label, root: f.root, objects: [...f.objects], since: now, free: true, paidUntil: null, warnedFor: null, stopped: false };
          save();
          d.log(`watching ${f.label} of ${r.owner} (free file)`);
          await d.notify(r.owner, `Watching ${f.label}. This is your free file. Extra files cost ${priceText} each.`, f.root);
          continue;
        }
        // One payment pays for one file: the first that needs it.
        await addPaid(r.owner, f, paidOne ? undefined : r.pay);
        paidOne = paidOne || !!r.pay;
      }
    } });
    events.sort((a, b) => a.at - b.at);
    for (const e of events) {
      if (s.processed.includes(e.id)) continue;
      s.processed.push(e.id); save();
      await e.run();
    }
  }

  /** Warns 3 days before a paid file lapses, then stops watching it. Runs every minute; each step happens once. */
  async function lapse() {
    const now = d.now();
    for (const [owner, o] of Object.entries(s.owners)) for (const f of Object.values(o.files)) {
      if (f.free || f.stopped || f.paidUntil === null) continue;
      if (f.paidUntil <= now) {
        f.stopped = true; save();
        d.log(`lapsed: ${f.label} of ${owner}`);
        await d.notify(owner, `Gris stopped watching ${f.label}: its 30 days ended on ${day(f.paidUntil)}. Nothing was deleted. Pay ${priceText} on the Gris dashboard to watch it again.`, f.root);
      } else if (f.paidUntil - now <= WARN_BEFORE_S && f.warnedFor !== f.paidUntil) {
        f.warnedFor = f.paidUntil; save();
        await d.notify(owner, `${f.label}: paid watching ends on ${day(f.paidUntil)}. To keep it, pay ${priceText} on the Gris dashboard before then. If not, Gris stops watching it; nothing is deleted.`, f.root);
      }
    }
  }

  /** The files Gris checks now, in the subscription shape the rest of the watcher uses. */
  function subscribers(): Subscription[] {
    const now = d.now();
    return Object.entries(s.owners).map(([owner, o]) => ({ type: 'gris/subscribe/v1' as const, owner, files: Object.values(o.files).filter((f) => active(f, now)).map((f) => ({ label: f.label, root: f.root, objects: f.objects })) })).filter((x) => x.files.length);
  }

  return { ingest, lapse, subscribers, payments: () => s.payments, entries: () => s.owners, reload: () => { s = load(); } };
}
export type WatchLedger = ReturnType<typeof watchLedger>;
