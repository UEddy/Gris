// What Gris watches, and for how long. Kept in the data dir (watching.json, mode 0600), because the subscription
// messages themselves leave the nodes' inboxes after 30 days (3 on relay1).
//
// Plans (my pricing). An "app" is one owner circuit; a plan's cap counts every watched file of that circuit.
//  - Free: 1 watched file per owner.
//  - Personal: 2 USD₮0 per extra file per 30 days: paid-until = max(now, current) + 30 days.
//  - App: 20 USD₮0 per 30 days, up to 100 files. App Plus: 50 USD₮0 per 30 days, up to 1,000 files.
//    plan-until = max(now, current) + 30 days when renewing the same plan; an upgrade (App to App Plus) starts a new
//    30 days at the higher cap, not prorated. A lower plan while a higher one is active is refused, uncharged.
//  - The plan is chosen by the amount paid, never by what the page says.
//  - 3 days before a plan or a paid file lapses the owner is warned (TapeRelay message, and linked Telegram). At the
//    end, Gris keeps the free file and any individually paid file still in date, stops the rest, and says which.
//    Nothing is ever deleted; paying again resumes them.
//  - Capacity: GRIS_MAX_FILES (default 2000) watched files across all owners. A plan counts as its full cap. A payment
//    that would go over it is refused before /verify and /settle, so nothing is charged that Gris cannot serve.
// Stored: owner circuit names, file labels and object hashes, payer addresses, amounts, plans, nonces and tx hashes.
// Never a signature, never a share-link key.
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Subscription, SubscriptionRequest, WatchedFile } from '../signed/messages.ts';
import { ASK_ABOVE, PERIOD_S, PLANS, WARN_BEFORE_S, USDT0_DECIMALS, priceText, type PlanId } from '../signed/payment.ts';
import { planOf, settlePayment, type PayDeps, type Plan } from './payments.ts';

export const DEFAULT_MAX_FILES = 2000;
export type FileEntry = { label: string; root: string; objects: string[]; since: number; free: boolean; paidUntil: number | null; viaPlan?: boolean; warnedFor: number | null; stopped: boolean };
export type PlanEntry = { id: 'app' | 'plus'; until: number; warnedFor: number | null; ended: boolean };
export type Payment = { owner: string; root: string; label: string; plan: PlanId; payer: string; amount: string; tx: string; nonce: string; paidUntil: number; at: number };
type Owner = { files: Record<string, FileEntry>; unsubscribedAt: number | null; plan?: PlanEntry | null };
type Store = { owners: Record<string, Owner>; processed: string[]; nonces: string[]; txs: string[]; payments: Payment[] };

export type LedgerDeps = {
  dataDir: string;
  now: () => number;
  pay: PayDeps | null;                  // null: payments are off
  payOff?: string;                      // why they are off, said to the owner
  maxFiles?: number;                    // GRIS_MAX_FILES
  notify: (owner: string, text: string, file?: string) => Promise<void>;
  log: (line: string) => void;
};

const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const usd = (atomic: bigint | string) => `${Number(BigInt(atomic)) / 10 ** USDT0_DECIMALS} USD₮0`;
const app = (o: string) => o.replace(/\.tape$/, '');
export const extendPaidUntil = (current: number | null, now: number) => Math.max(now, current ?? 0) + PERIOD_S;
const ASK = `Above ${ASK_ABOVE.toLocaleString('en')} files, ask @tryGris on X.`;

export function watchLedger(d: LedgerDeps) {
  const path = join(d.dataDir, 'watching.json');
  const maxFiles = d.maxFiles ?? DEFAULT_MAX_FILES;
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

  const planActive = (o: Owner, now: number) => !!o.plan && !o.plan.ended && o.plan.until > now;
  const covered = (f: FileEntry, o: Owner, now: number) => !f.stopped && (f.free || (f.paidUntil ?? 0) > now || (!!f.viaPlan && planActive(o, now)));
  const inUse = (o: Owner, now: number) => Object.values(o.files).filter((f) => covered(f, o, now)).length;
  const capOf = (o: Owner, now: number) => (planActive(o, now) ? PLANS[o.plan!.id].cap : 0);
  /** What an owner holds of Gris's capacity: their watched files, or their plan's full cap if larger. */
  const committed = (o: Owner, now: number) => Math.max(inUse(o, now), capOf(o, now));
  const totalCommitted = (now: number) => Object.values(s.owners).reduce((n, o) => n + committed(o, now), 0);
  const freeOf = (owner: string) => Object.values(s.owners[owner]?.files ?? {}).find((f) => f.free) ?? null;
  const used = () => ({ nonces: new Set(s.nonces), txs: new Set(s.txs) });
  const keepUsed = (u: { nonces: Set<string>; txs: Set<string> }) => { s.nonces = [...u.nonces]; s.txs = [...u.txs]; };
  const record = (owner: string, root: string, label: string, plan: PlanId, r: { payer: string; tx: string; nonce: string }, amount: bigint, until: number) =>
    s.payments.push({ owner, root, label, plan, payer: r.payer, amount: amount.toString(), tx: r.tx, nonce: r.nonce, paidUntil: until, at: d.now() });

  /** An App or App Plus payment: checks capacity and downgrades before settling, then credits the circuit. */
  async function payPlan(owner: string, pay: NonNullable<SubscriptionRequest['pay']>, newFiles: number) {
    const o = s.owners[owner];
    if (!d.pay) { await d.notify(owner, `The plan was not bought: payments are off${d.payOff ? ` (${d.payOff})` : ''}. Nothing was charged. Your free file is still watched.`); return; }
    const u = used();
    const r = await settlePayment(pay, d.pay, u, (plan) => {
      const now = d.now();
      if (planActive(o, now) && PLANS[o.plan!.id].cap > plan.cap) return `you already have ${PLANS[o.plan!.id].name} until ${day(o.plan!.until)}; ${plan.name} would lower your cap, so it was not bought. Nothing was charged`;
      const after = totalCommitted(now) - committed(o, now) + Math.max(inUse(o, now) + newFiles, plan.cap);
      if (after > maxFiles) return `Gris is at capacity (${maxFiles.toLocaleString('en')} watched files across all apps), so ${plan.name} could not be served and was not bought. Nothing was charged. ${ASK}`;
      return null;
    });
    if (!r.ok) { d.log(`plan payment of ${owner} refused: ${r.reason}`); await d.notify(owner, `Payment for a plan was not taken: ${r.reason}.`); return; }
    if (r.plan.id === 'personal') return;   // not reached: personal payments go per file
    const now = d.now();
    const same = planActive(o, now) && o.plan!.id === r.plan.id;
    const until = same ? extendPaidUntil(o.plan!.until, now) : now + PERIOD_S;   // an upgrade starts a new 30 days
    o.plan = { id: r.plan.id as 'app' | 'plus', until, warnedFor: null, ended: false };
    // Paying again resumes files the plan stopped, up to the cap.
    let room = PLANS[o.plan.id].cap - inUse(o, now);
    for (const f of Object.values(o.files)) if (f.viaPlan && f.stopped && room > 0) { f.stopped = false; room--; }
    keepUsed(u);
    record(owner, '', '', r.plan.id, r, r.plan.amount, until);
    save();
    d.log(`plan credited: ${r.plan.name} for ${owner}, ${usd(r.plan.amount)} from ${r.payer}, tx ${r.tx}, until ${day(until)}`);
    await d.notify(owner, `Paid: ${usd(r.plan.amount)} for the ${r.plan.name} plan of ${app(owner)}. Gris watches up to ${r.plan.cap.toLocaleString('en')} files of this app until ${day(until)}. Renew by signing again; there are no automatic charges. Transaction on X Layer: ${r.tx}`);
  }

  /** One extra file at 2 USD₮0 (Personal), or a refusal with the reason. Nothing is charged on a refusal. */
  async function addPaid(owner: string, f: WatchedFile, pay: SubscriptionRequest['pay']) {
    const label = f.label;
    if (!d.pay) { await d.notify(owner, `${label} was not added: payments are off${d.payOff ? ` (${d.payOff})` : ''}. Your free file is still watched.`, f.root); return; }
    if (!pay || planOf(pay)?.id !== 'personal') {
      const free = freeOf(owner);
      await d.notify(owner, `${label} is an extra file: watching it costs ${priceText}, or choose the App plan (${PLANS.app.usd} USD₮0 for up to ${PLANS.app.cap} files). Your free file is ${free?.label ?? 'already in use'}. Subscribe again from the Gris dashboard with the payment, one signature in your wallet.`, f.root);
      return;
    }
    const o = s.owners[owner];
    const u = used();
    const r = await settlePayment(pay, d.pay, u, () => {
      const now = d.now();
      const had = o.files[f.root];
      const growth = had && covered(had, o, now) ? 0 : 1;
      if (totalCommitted(now) - committed(o, now) + Math.max(inUse(o, now) + growth, capOf(o, now)) > maxFiles) return `Gris is at capacity (${maxFiles.toLocaleString('en')} watched files across all apps), so ${label} could not be served and was not paid for. Nothing was charged. ${ASK}`;
      return null;
    });
    if (!r.ok) { d.log(`payment for ${label} of ${owner} refused: ${r.reason}`); await d.notify(owner, `Payment for ${label} was not taken, so it is not watched: ${r.reason}. Nothing was charged unless a tx hash is shown.`, f.root); return; }
    const now = d.now();
    const had = o.files[f.root];
    const paidUntil = extendPaidUntil(had?.paidUntil ?? null, now);
    o.files[f.root] = { label, root: f.root, objects: [...new Set([...(had?.objects ?? []), ...f.objects])], since: had?.since ?? now, free: false, paidUntil, viaPlan: false, warnedFor: null, stopped: false };
    keepUsed(u);
    record(owner, f.root, label, 'personal', r, r.plan.amount, paidUntil);
    save();
    d.log(`payment credited: ${label} of ${owner}, ${usd(r.plan.amount)} from ${r.payer}, tx ${r.tx}, paid until ${day(paidUntil)}`);
    await d.notify(owner, `Paid: ${usd(r.plan.amount)} for ${label}. Gris watches it until ${day(paidUntil)}. Transaction on X Layer: ${r.tx}`, f.root);
  }

  /** Applies every new verified subscription and unsubscribe, oldest first. Each is applied once. */
  async function ingest(requests: SubscriptionRequest[], unsubscribes: Record<string, number>) {
    const events: Array<{ at: number; id: string; run: () => Promise<void> }> = [];
    for (const [owner, at] of Object.entries(unsubscribes)) events.push({ at, id: `${owner}@unsub@${at}`, run: async () => {
      const o = s.owners[owner];
      if (!o) return;
      o.files = {}; o.unsubscribedAt = at; save();   // a paid plan stays until its date, for a later subscription
      d.log(`unsubscribed: ${owner}`);
    } });
    for (const r of requests) events.push({ at: r.createdAt, id: r.id, run: async () => {
      const o = (s.owners[r.owner] ??= { files: {}, unsubscribedAt: null, plan: null });
      if (o.unsubscribedAt !== null && r.createdAt <= o.unsubscribedAt) return;
      const plan = r.pay ? planOf(r.pay) : null;
      if (r.pay && plan && plan.id !== 'personal') {
        const fresh = r.files.filter((f) => !(o.files[f.root] && covered(o.files[f.root], o, d.now()))).length;
        await payPlan(r.owner, r.pay, fresh);
      }
      let personalUsed = !(r.pay && plan?.id === 'personal');
      for (const f of r.files) {
        const now = d.now();
        const had = o.files[f.root];
        if (had && covered(had, o, now)) {
          // A Personal payment for a file it already pays for extends it; anything else just refreshes the entry.
          if (!personalUsed && !had.free && !had.viaPlan) { personalUsed = true; await addPaid(r.owner, f, r.pay); continue; }
          had.label = f.label; had.objects = [...new Set([...had.objects, ...f.objects])]; save();
          continue;
        }
        if (had?.free) continue;
        const total = Object.values(s.owners).reduce((n, x) => n + inUse(x, now), 0);
        if (!freeOf(r.owner)) {
          if (total >= maxFiles) { await d.notify(r.owner, `${f.label} was not added: Gris is at capacity (${maxFiles.toLocaleString('en')} watched files). ${ASK}`, f.root); continue; }
          o.files[f.root] = { label: f.label, root: f.root, objects: [...f.objects], since: now, free: true, paidUntil: null, viaPlan: false, warnedFor: null, stopped: false };
          save();
          d.log(`watching ${f.label} of ${r.owner} (free file)`);
          await d.notify(r.owner, `Watching ${f.label}. This is your free file. Extra files cost ${priceText} each, or ${PLANS.app.usd} USD₮0 for up to ${PLANS.app.cap} files of this app.`, f.root);
          continue;
        }
        if (planActive(o, now)) {
          const cap = PLANS[o.plan!.id].cap;
          if (inUse(o, now) >= cap) {
            const next = o.plan!.id === 'app' ? `App Plus covers up to ${PLANS.plus.cap.toLocaleString('en')} files for ${PLANS.plus.usd} USD₮0.` : ASK;
            await d.notify(r.owner, `${f.label} was not added: ${app(r.owner)} is at the cap of its ${PLANS[o.plan!.id].name} plan (${cap.toLocaleString('en')} files). Nothing was charged. ${next}`, f.root);
            continue;
          }
          o.files[f.root] = { label: f.label, root: f.root, objects: [...new Set([...(had?.objects ?? []), ...f.objects])], since: had?.since ?? now, free: false, paidUntil: had?.paidUntil ?? null, viaPlan: true, warnedFor: null, stopped: false };
          save();
          d.log(`watching ${f.label} of ${r.owner} (${PLANS[o.plan!.id].name} plan)`);
          await d.notify(r.owner, `Watching ${f.label} under the ${PLANS[o.plan!.id].name} plan (${inUse(o, now)} of ${cap.toLocaleString('en')} files, until ${day(o.plan!.until)}).${personalUsed ? '' : ' Your 2 USD₮0 payment was not used, so nothing was charged.'}`, f.root);
          personalUsed = true;
          continue;
        }
        // One Personal payment pays for one file: the first that needs it.
        await addPaid(r.owner, f, personalUsed ? undefined : r.pay);
        personalUsed = true;
      }
    } });
    events.sort((a, b) => a.at - b.at);
    for (const e of events) {
      if (s.processed.includes(e.id)) continue;
      s.processed.push(e.id); save();
      await e.run();
    }
  }

  /** Warnings 3 days before, then the end: for plans and for individually paid files. Each step happens once. */
  async function lapse() {
    const now = d.now();
    for (const [owner, o] of Object.entries(s.owners)) {
      const p = o.plan;
      if (p && !p.ended) {
        if (p.until <= now) {
          p.ended = true;
          const keep: string[] = [], stopped: string[] = [];
          for (const f of Object.values(o.files)) {
            if (f.stopped) continue;
            if (f.free || (f.paidUntil ?? 0) > now) keep.push(f.label);
            else if (f.viaPlan) { f.stopped = true; stopped.push(f.label); }
          }
          save();
          d.log(`plan ended: ${PLANS[p.id].name} of ${owner}, ${stopped.length} file(s) stopped`);
          await d.notify(owner, `The ${PLANS[p.id].name} plan of ${app(owner)} ended on ${day(p.until)}. Gris still watches: ${keep.join(', ') || 'none'}. Stopped (${stopped.length}): ${stopped.join(', ') || 'none'}. Nothing was deleted. Pay again on the Gris dashboard to resume them.`);
        } else if (p.until - now <= WARN_BEFORE_S && p.warnedFor !== p.until) {
          p.warnedFor = p.until; save();
          await d.notify(owner, `The ${PLANS[p.id].name} plan of ${app(owner)} ends on ${day(p.until)} (${inUse(o, now)} files watched). To keep them, sign again on the Gris dashboard before then. If not, Gris keeps your free file and any file paid on its own, and stops the rest; nothing is deleted.`);
        }
      }
      for (const f of Object.values(o.files)) {
        if (f.free || f.stopped || f.paidUntil === null || f.viaPlan) continue;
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
  }

  /** The files Gris checks now, in the subscription shape the rest of the watcher uses. */
  function subscribers(): Subscription[] {
    const now = d.now();
    return Object.entries(s.owners).map(([owner, o]) => ({ type: 'gris/subscribe/v1' as const, owner, files: Object.values(o.files).filter((f) => covered(f, o, now)).map((f) => ({ label: f.label, root: f.root, objects: f.objects })) })).filter((x) => x.files.length);
  }

  /** Per circuit, for --show-payments: plan, cap, files in use and plan-until. */
  function plans() {
    const now = d.now();
    return Object.entries(s.owners).map(([owner, o]) => ({ owner, plan: planActive(o, now) ? PLANS[o.plan!.id].name : o.plan?.ended ? `${PLANS[o.plan.id].name} (ended)` : 'Free', cap: planActive(o, now) ? PLANS[o.plan!.id].cap : null, inUse: inUse(o, now), until: o.plan?.until ?? null }));
  }

  return { ingest, lapse, subscribers, plans, payments: () => s.payments, entries: () => s.owners, capacity: () => ({ committed: totalCommitted(d.now()), max: maxFiles }), reload: () => { s = load(); } };
}
export type WatchLedger = ReturnType<typeof watchLedger>;
