// Paid watching: x402 through OKX's facilitator. The facilitator and the chain are fakes here; the EIP-712 signature
// is real, made with Anvil's public test key #3 (no funds, printed in every Foundry install).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { keccak256, toHex } from 'viem';
import { newAuthorization, paymentPayload, requirements, typedData, PRICE_ATOMIC, PERIOD_S, USDT0, NETWORK, PLANS, planByAmount, type PaymentPayload } from '../src/signed/payment.ts';
import { checkAgainstRequirements, checkTransfer, settlePayment, signerMatches, TRANSFER_TOPIC, type Facilitator, type Receipt } from '../src/watcher/payments.ts';
import { watchLedger, extendPaidUntil } from '../src/watcher/ledger.ts';
import { checkSubscription, packSubscription, SUBSCRIBE } from '../src/signed/messages.ts';
import { ownersFor } from '../src/watcher/telegram-links.ts';

const PAYER = privateKeyToAccount('0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6');
const PAY_TO = '0x000000000000000000000000000000000000dEaD';
const NOW = 1795430000;
const OWNER = '1388.2.265.tape';
const ROOT1 = '1'.repeat(64), ROOT2 = '2'.repeat(64), ROOT3 = '3'.repeat(64);
const TX = '0x' + 'ab'.repeat(32);

let nonceSeed = 0;
const rnd = (b: Uint8Array<ArrayBuffer>) => { b.fill(++nonceSeed % 255); return b; };
async function signed(over: Partial<ReturnType<typeof newAuthorization>> = {}, now = NOW, amount = PRICE_ATOMIC): Promise<PaymentPayload> {
  const a = { ...newAuthorization(PAYER.address, PAY_TO, now, rnd, amount), ...over };
  const t = typedData(a);
  const signature = await PAYER.signTypedData({ domain: t.domain, types: { TransferWithAuthorization: t.types.TransferWithAuthorization }, primaryType: 'TransferWithAuthorization', message: { ...a, from: a.from as `0x${string}`, to: a.to as `0x${string}`, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce as `0x${string}` } });
  return paymentPayload(PAY_TO, a, signature);
}
const pad = (a: string) => '0x' + a.toLowerCase().replace(/^0x/, '').padStart(64, '0');
const goodReceipt = (payer = PAYER.address, amount = PRICE_ATOMIC, status = '0x1'): Receipt => ({ status, logs: [{ address: USDT0.toLowerCase(), topics: [TRANSFER_TOPIC, pad(payer), pad(PAY_TO)], data: toHex(amount, { size: 32 }) }] });
function fakeFacilitator(over: Partial<Facilitator> = {}) {
  const calls: string[] = [];
  const f: Facilitator = {
    verify: async (p, r) => { calls.push(`verify ${r.amount} ${r.payTo}`); return { isValid: true, payer: p.payload.authorization.from }; },
    settle: async (p, r) => { calls.push(`settle ${r.amount}`); return { success: true, status: 'success', transaction: TX, payer: p.payload.authorization.from }; },
    ...over,
  };
  return { f, calls };
}

test('the requirement check uses Gris\'s own requirements: asset, payTo, amount, network and expiry', async () => {
  const req = requirements(PAY_TO);
  assert.equal(req.amount, '2000000', '2 USD₮0 with 6 decimals (decimals() read on chain)');
  assert.equal(req.network, 'eip155:196');
  const ok = await signed();
  assert.equal(checkAgainstRequirements(ok, req, NOW), null);
  assert.match(String(checkAgainstRequirements({ ...ok, accepted: { ...ok.accepted, asset: '0x4ae46a509f6b1d9056937ba4500cb143933d2dc8' } }, req, NOW)), /wrong token/);
  assert.match(String(checkAgainstRequirements({ ...ok, accepted: { ...ok.accepted, network: 'eip155:1952' } }, req, NOW)), /network/);
  assert.match(String(checkAgainstRequirements(await signed({ to: PAYER.address }), req, NOW)), /wrong recipient/);
  assert.match(String(checkAgainstRequirements(await signed({ value: '1000000' }), req, NOW)), /wrong amount/);
  // A page that claims a lower price in "accepted" changes nothing: the check compares with Gris's requirements.
  assert.match(String(checkAgainstRequirements({ ...ok, accepted: { ...ok.accepted, amount: '1' } }, req, NOW)), /wrong amount/);
});

test('the expiry window: valid from a minute ago to an hour from now; too early, expired or too long is refused', async () => {
  const req = requirements(PAY_TO);
  const p = await signed();
  assert.equal(p.payload.authorization.validAfter, String(NOW - 60));
  assert.equal(p.payload.authorization.validBefore, String(NOW + 3600));
  assert.match(String(checkAgainstRequirements(p, req, NOW - 120)), /not valid yet/);
  assert.match(String(checkAgainstRequirements(p, req, NOW + 3600)), /expired/);
  assert.match(String(checkAgainstRequirements(await signed({ validBefore: String(NOW + 86400) }), req, NOW)), /longer than Gris accepts/);
  assert.equal(checkAgainstRequirements(p, req, NOW + 3000), null);
});

test('the EIP-712 signature must recover to the payer (USD₮0 domain: name USD₮0, version 1, chain 196)', async () => {
  const p = await signed();
  assert.equal(await signerMatches(p), true);
  const tampered = { ...p, payload: { ...p.payload, authorization: { ...p.payload.authorization, value: '20000000' } } };
  assert.equal(await signerMatches(tampered), false);
});

test('the on-chain Transfer check: success, USD₮0, payer to Gris, exact amount', () => {
  const want = { payer: PAYER.address, payTo: PAY_TO, amount: PRICE_ATOMIC };
  assert.equal(TRANSFER_TOPIC, keccak256(toHex('Transfer(address,address,uint256)')));
  assert.equal(checkTransfer(goodReceipt(), want), null);
  assert.match(String(checkTransfer(null, want)), /no receipt/);
  assert.match(String(checkTransfer(goodReceipt(undefined, undefined, '0x0'), want)), /failed on chain/);
  assert.match(String(checkTransfer(goodReceipt(undefined, PRICE_ATOMIC - 1n), want)), /no USD₮0 Transfer/);
  assert.match(String(checkTransfer(goodReceipt('0x0000000000000000000000000000000000000001'), want)), /no USD₮0 Transfer/);
  const otherToken = goodReceipt(); otherToken!.logs[0].address = '0x4ae46a509f6b1d9056937ba4500cb143933d2dc8';
  assert.match(String(checkTransfer(otherToken, want)), /no USD₮0 Transfer/);
});

test('settle: verify, then settle with Gris\'s requirements, then the receipt; a nonce or tx is never used twice', async () => {
  const used = { nonces: new Set<string>(), txs: new Set<string>() };
  const { f, calls } = fakeFacilitator();
  const deps = { payTo: PAY_TO, facilitator: f, receipt: async () => goodReceipt(), now: () => NOW };
  const p = await signed();
  const r = await settlePayment(p, deps, used);
  assert.ok(r.ok);
  assert.deepEqual({ ...r, plan: (r as any).plan.id }, { ok: true, tx: TX, payer: PAYER.address.toLowerCase(), nonce: p.payload.authorization.nonce.toLowerCase(), plan: 'personal' });
  assert.deepEqual(calls, [`verify 2000000 ${PAY_TO}`, 'settle 2000000']);
  assert.match(String((await settlePayment(p, deps, used) as any).reason), /already used \(same nonce\)/);
  assert.match(String((await settlePayment(await signed(), deps, used) as any).reason), /already credited/, 'the same settle tx is not credited twice');
});

test('a failed verify or settle, or a bad receipt, means no credit and a clear reason', async () => {
  const used = () => ({ nonces: new Set<string>(), txs: new Set<string>() });
  const base = { payTo: PAY_TO, receipt: async () => goodReceipt(), now: () => NOW };
  assert.match(String((await settlePayment(await signed(), { ...base, facilitator: fakeFacilitator({ verify: async () => ({ isValid: false, invalidReason: 'insufficient_balance' }) }).f }, used()) as any).reason), /verify refused: insufficient_balance/);
  assert.match(String((await settlePayment(await signed(), { ...base, facilitator: fakeFacilitator({ settle: async () => ({ success: false, errorReason: 'nonce_already_used', transaction: '' }) }).f }, used()) as any).reason), /settle refused: nonce_already_used/);
  assert.match(String((await settlePayment(await signed(), { ...base, facilitator: fakeFacilitator({ settle: async () => ({ success: true, status: 'pending', transaction: TX }) }).f }, used()) as any).reason), /settle refused: pending/);
  const u = used();
  assert.match(String((await settlePayment(await signed(), { ...base, facilitator: fakeFacilitator().f, receipt: async () => goodReceipt(undefined, PRICE_ATOMIC - 1n) }, u) as any).reason), /no USD₮0 Transfer/);
  assert.equal(u.nonces.size + u.txs.size, 0, 'nothing is recorded as used when the credit fails');
});

test('the payment rides in part 1 of the sealed subscription, and its shape is checked', async () => {
  const p = await signed();
  assert.doesNotThrow(() => checkSubscription({ type: SUBSCRIBE, owner: OWNER, files: [{ label: 'x', root: ROOT1, objects: [ROOT1] }], pay: p }));
  assert.throws(() => checkSubscription({ type: SUBSCRIBE, owner: OWNER, files: [{ label: 'x', root: ROOT1, objects: [ROOT1] }], pay: { ...p, extra: 1 } }), /x402 v2/);
  const parts = packSubscription(OWNER, [{ label: 'big', root: ROOT1, objects: Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(64, '0')) }], undefined, p);
  assert.ok(parts.length > 1 && parts[0].pay && parts.slice(1).every((x) => !x.pay));
});

function ledgerWith(pay: any, now: { t: number }, maxFiles?: number) {
  const notes: Array<{ owner: string; text: string }> = [];
  const l = watchLedger({ dataDir: mkdtempSync(join(tmpdir(), 'gris-pay-')), now: () => now.t, pay, payOff: 'not set up on this watcher', maxFiles, notify: async (owner, text) => { notes.push({ owner, text }); }, log: () => {} });
  return { l, notes };
}
const req = (id: number, at: number, root: string, label: string, pay?: PaymentPayload) => ({ id: `${OWNER}@${at}`, owner: OWNER, createdAt: at, files: [{ label, root, objects: [root] }], ...(pay ? { pay } : {}) });

test('the first file is free; an extra file without payment is refused; with payment it is watched for 30 days', async () => {
  const now = { t: NOW };
  const { f } = fakeFacilitator();
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: f, receipt: async () => goodReceipt(), now: () => now.t }, now);
  await l.ingest([req(1, NOW - 100, ROOT1, 'first.txt')], {});
  assert.match(notes[0].text, /^Watching first\.txt\. This is your free file/);
  await l.ingest([req(1, NOW - 100, ROOT1, 'first.txt'), req(2, NOW - 50, ROOT2, 'second.txt')], {});
  assert.match(notes[1].text, /^second\.txt is an extra file: watching it costs 2 USD₮0 for 30 days, or choose the App plan \(20 USD₮0 for up to 100 files\)\. Your free file is first\.txt/);
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label), ['first.txt']);
  await l.ingest([req(3, NOW - 10, ROOT2, 'second.txt', await signed())], {});
  assert.match(notes[2].text, new RegExp(`^Paid: 2 USD₮0 for second\\.txt\\. Gris watches it until \\d{4}-\\d\\d-\\d\\d\\. Transaction on X Layer: ${TX}$`));
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label).sort(), ['first.txt', 'second.txt']);
  assert.equal(l.payments()[0].paidUntil, NOW + PERIOD_S);
  assert.ok(!JSON.stringify(l.payments()).includes('signature'), 'no signature is stored');
});

test('paid-until extension: max(now, current paid-until) + 30 days', async () => {
  assert.equal(extendPaidUntil(null, NOW), NOW + PERIOD_S);
  assert.equal(extendPaidUntil(NOW + 10 * 86400, NOW), NOW + 40 * 86400, 'paying early adds to what is left');
  assert.equal(extendPaidUntil(NOW - 5 * 86400, NOW), NOW + PERIOD_S, 'paying after a lapse starts from now');
  const now = { t: NOW };
  let tx = 0;
  const { l } = ledgerWith({ payTo: PAY_TO, facilitator: fakeFacilitator({ settle: async (p) => ({ success: true, status: 'success', transaction: '0x' + (++tx).toString(16).padStart(64, '0'), payer: p.payload.authorization.from }) }).f, receipt: async () => goodReceipt(), now: () => now.t }, now);
  await l.ingest([req(1, NOW - 100, ROOT1, 'free.txt'), req(2, NOW - 50, ROOT2, 'paid.txt', await signed())], {});
  now.t = NOW + 10 * 86400;
  await l.ingest([req(3, now.t - 5, ROOT2, 'paid.txt', await signed({}, now.t))], {});
  assert.equal(l.payments().at(-1)!.paidUntil, NOW + 60 * 86400);
});

test('lapse: a warning 3 days before (once), then Gris stops watching; nothing is deleted, and paying again resumes', async () => {
  const now = { t: NOW };
  let tx = 0;
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: fakeFacilitator({ settle: async (p) => ({ success: true, status: 'success', transaction: '0x' + (++tx).toString(16).padStart(64, '0'), payer: p.payload.authorization.from }) }).f, receipt: async () => goodReceipt(), now: () => now.t }, now);
  await l.ingest([req(1, NOW - 100, ROOT1, 'free.txt'), req(2, NOW - 50, ROOT2, 'paid.txt', await signed())], {});
  const n0 = notes.length;
  now.t = NOW + 26 * 86400; await l.lapse();
  assert.equal(notes.length, n0, 'no warning 4 days before');
  now.t = NOW + 27 * 86400 + 1; await l.lapse(); await l.lapse();
  assert.equal(notes.length, n0 + 1, 'one warning only');
  assert.match(notes.at(-1)!.text, /paid\.txt: paid watching ends on \d{4}-\d\d-\d\d\. To keep it, pay 2 USD₮0 for 30 days/);
  now.t = NOW + PERIOD_S + 1; await l.lapse();
  assert.match(notes.at(-1)!.text, /^Gris stopped watching paid\.txt: its 30 days ended on .*Nothing was deleted\./);
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label), ['free.txt'], 'the free file is still watched');
  assert.equal(l.entries()[OWNER].files[ROOT2].stopped, true, 'the entry is kept, not deleted');
  await l.ingest([req(9, now.t - 5, ROOT2, 'paid.txt', await signed({}, now.t))], {});
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label).sort(), ['free.txt', 'paid.txt']);
});

test('payments off: an extra file is refused with "payments are off", and the free file still works', async () => {
  const now = { t: NOW };
  const { l, notes } = ledgerWith(null, now);
  await l.ingest([req(1, NOW - 100, ROOT1, 'free.txt'), req(2, NOW - 50, ROOT3, 'extra.txt', await signed())], {});
  assert.match(notes[1].text, /^extra\.txt was not added: payments are off/);
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label), ['free.txt']);
});

test('billing messages go to that owner only, in the inbox routing and on linked Telegram chats', () => {
  assert.deepEqual(ownersFor({ at: '', kind: 'billing', owner: OWNER, text: '' }, [], new Map()), [OWNER]);
  assert.deepEqual(ownersFor({ at: '', kind: 'billing', text: '' }, [], new Map()), []);
  void NETWORK;
});

// ---------- App plans ----------
const APP = PLANS.app.amount, PLUS = PLANS.plus.amount;
const r3 = (i: number) => i.toString(16).padStart(64, '0');
let txn = 0;
const settling = (calls: string[] = []) => fakeFacilitator({
  verify: async (p, r) => { calls.push(`verify ${r.amount}`); return { isValid: true, payer: p.payload.authorization.from }; },
  settle: async (p, r) => { calls.push(`settle ${r.amount}`); return { success: true, status: 'success', transaction: '0x' + (++txn).toString(16).padStart(64, 'c'), payer: p.payload.authorization.from }; },
}).f;
const receiptFor = (amount: bigint) => async () => goodReceipt(undefined, amount);
const filesReq = (at: number, n: number, from: number, pay?: PaymentPayload) => ({ id: `${OWNER}@${at}`, owner: OWNER, createdAt: at, files: Array.from({ length: n }, (_, i) => ({ label: `f${from + i}`, root: r3(from + i), objects: [r3(from + i)] })), ...(pay ? { pay } : {}) });

test('plans are mapped by amount only: exactly 2, 20 or 50 USD₮0; anything else is refused before verify', async () => {
  assert.equal(planByAmount('2000000')?.id, 'personal');
  assert.equal(planByAmount('20000000')?.id, 'app');
  assert.equal(planByAmount('50000000')?.id, 'plus');
  for (const bad of ['1999999', '20000001', '100000000', '0', 'x']) assert.equal(planByAmount(bad), null, bad);
  const calls: string[] = [];
  const odd = await signed({}, NOW, 30n * 10n ** 6n);
  const r = await settlePayment(odd, { payTo: PAY_TO, facilitator: settling(calls), receipt: receiptFor(30n * 10n ** 6n), now: () => NOW }, { nonces: new Set(), txs: new Set() });
  assert.match(String((r as any).reason), /not a Gris plan/);
  assert.deepEqual(calls, [], 'no verify or settle for an amount that is not a plan');
  // A page that labels a 2 USD₮0 payment as "App" still gets Personal: the plan comes from the amount.
  const p = await signed();
  const claimed = { ...p, accepted: { ...p.accepted, extra: { ...p.accepted.extra, plan: 'app' } } } as any;
  const ok = await settlePayment(claimed, { payTo: PAY_TO, facilitator: settling(), receipt: receiptFor(PRICE_ATOMIC), now: () => NOW }, { nonces: new Set(), txs: new Set() });
  assert.equal((ok as any).plan.id, 'personal');
});

test('App: one payment covers the circuit up to 100 files; at the cap a new file is refused and nothing is charged', async () => {
  const now = { t: NOW };
  const calls: string[] = [];
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: settling(calls), receipt: receiptFor(APP), now: () => now.t }, now);
  await l.ingest([filesReq(NOW - 100, 1, 0)], {});                                   // the free file
  await l.ingest([filesReq(NOW - 90, 99, 1, await signed({}, NOW, APP))], {});        // App, and 99 more files
  assert.equal(l.subscribers()[0].files.length, 100);
  assert.equal(l.plans()[0].plan, 'App'); assert.equal(l.plans()[0].cap, 100); assert.equal(l.plans()[0].until, NOW + PERIOD_S);
  const n = calls.length;
  await l.ingest([filesReq(NOW - 80, 1, 500)], {});
  assert.match(notes.at(-1)!.text, /f500 was not added: 1388\.2\.265 is at the cap of its App plan \(100 files\)\. Nothing was charged\. App Plus covers up to 1,000 files for 50 USD₮0\./);
  // At the cap, even a Personal payment is not taken.
  await l.ingest([filesReq(NOW - 70, 1, 501, await signed())], {});
  assert.equal(calls.length, n, 'no verify or settle at the cap');
  assert.equal(l.subscribers()[0].files.length, 100);
});

test('upgrade: App to App Plus starts a new 30 days at the higher cap; a downgrade while Plus is active is refused, uncharged', async () => {
  const now = { t: NOW };
  const calls: string[] = [];
  let amount = APP;
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: settling(calls), receipt: async () => goodReceipt(undefined, amount), now: () => now.t }, now);
  await l.ingest([filesReq(NOW - 100, 1, 0), filesReq(NOW - 90, 1, 1, await signed({}, NOW, APP))], {});
  now.t = NOW + 10 * 86400; amount = PLUS;
  await l.ingest([filesReq(now.t - 5, 0, 0, await signed({}, now.t, PLUS))], {});
  assert.equal(l.plans()[0].plan, 'App Plus'); assert.equal(l.plans()[0].cap, 1000);
  assert.equal(l.plans()[0].until, now.t + PERIOD_S, 'a new 30 days from the upgrade, not prorated');
  now.t += 86400; amount = APP;
  const before = calls.length;
  await l.ingest([filesReq(now.t - 5, 0, 0, await signed({}, now.t, APP))], {});
  assert.match(notes.at(-1)!.text, /you already have App Plus until .*App would lower your cap, so it was not bought\. Nothing was charged/);
  assert.equal(calls.length, before, 'refused before verify and settle');
  // Renewing the same plan adds 30 days to what is left.
  amount = PLUS;
  const until = l.plans()[0].until!;
  await l.ingest([filesReq(now.t - 4, 0, 0, await signed({}, now.t, PLUS))], {});
  assert.equal(l.plans()[0].until, until + PERIOD_S);
});

test('plan lapse: a warning 3 days before, then the free file and in-date Personal files stay, the rest stop, and paying again resumes', async () => {
  const now = { t: NOW };
  let amount = PRICE_ATOMIC;
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: settling(), receipt: async () => goodReceipt(undefined, amount), now: () => now.t }, now);
  await l.ingest([filesReq(NOW - 100, 1, 0)], {});                                    // f0 free
  await l.ingest([filesReq(NOW - 95, 1, 1, await signed())], {});                       // f1 Personal, until NOW + 30 d
  amount = APP; now.t = NOW + 20 * 86400;
  await l.ingest([filesReq(now.t - 5, 3, 2, await signed({}, now.t, APP))], {});       // App until NOW + 50 d, f2 to f4
  assert.equal(l.subscribers()[0].files.length, 5);
  now.t = NOW + 47 * 86400 + 1; await l.lapse(); await l.lapse();
  assert.equal(notes.filter((x) => /plan of 1388\.2\.265 ends on/.test(x.text)).length, 1, 'one warning');
  // f1 lapsed on its own date (day 30), separately.
  now.t = NOW + 50 * 86400 + 1; await l.lapse();
  const end = notes.find((x) => /The App plan of 1388\.2\.265 ended on/.test(x.text))!.text;
  assert.match(end, /Gris still watches: f0\. Stopped \(3\): f2, f3, f4\. Nothing was deleted\./);
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label), ['f0']);
  assert.equal(Object.keys(l.entries()[OWNER].files).length, 5, 'nothing is deleted');
  amount = APP;
  await l.ingest([filesReq(now.t - 5, 0, 0, await signed({}, now.t, APP))], {});
  assert.deepEqual(l.subscribers()[0].files.map((x) => x.label).sort(), ['f0', 'f2', 'f3', 'f4'], 'paying again resumes the plan files');
});

test('capacity guard: a payment that would go over GRIS_MAX_FILES is refused before verify and settle, uncharged', async () => {
  const now = { t: NOW };
  const calls: string[] = [];
  let amount = PLUS;
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: settling(calls), receipt: async () => goodReceipt(undefined, amount), now: () => now.t }, now, 600);
  await l.ingest([filesReq(NOW - 100, 1, 0)], {});
  await l.ingest([filesReq(NOW - 90, 0, 0, await signed({}, NOW, PLUS))], {});
  assert.match(notes.at(-1)!.text, /Gris is at capacity \(600 watched files across all apps\), so App Plus could not be served and was not bought\. Nothing was charged\./);
  assert.deepEqual(calls, [], 'never settle a payment Gris cannot serve');
  assert.equal(l.plans()[0].plan, 'Free');
  // App (100) fits, and the plan counts as its full cap.
  amount = APP;
  await l.ingest([filesReq(NOW - 80, 0, 0, await signed({}, NOW, APP))], {});
  assert.equal(l.capacity().committed, 100);
});

test('nonce and tx reuse are refused across plans', async () => {
  const now = { t: NOW };
  const { l, notes } = ledgerWith({ payTo: PAY_TO, facilitator: fakeFacilitator({ settle: async (p) => ({ success: true, status: 'success', transaction: TX, payer: p.payload.authorization.from }) }).f, receipt: async () => goodReceipt(undefined, APP), now: () => now.t }, now);
  await l.ingest([filesReq(NOW - 100, 1, 0)], {});
  const app = await signed({}, NOW, APP);
  await l.ingest([filesReq(NOW - 90, 0, 0, app)], {});
  assert.equal(l.plans()[0].plan, 'App');
  // The same authorization again (same nonce), as a new message: refused.
  await l.ingest([{ ...filesReq(NOW - 80, 0, 0, app) }], {});
  assert.match(notes.at(-1)!.text, /already used \(same nonce\)/);
  // A new Personal authorization whose settle returns the same tx hash: refused.
  await l.ingest([filesReq(NOW - 70, 1, 900, await signed())], {});
  assert.ok(notes.some((x) => /Watching f900 under the App plan/.test(x.text)), 'inside the cap the file is covered by the plan, and the Personal payment is not used');
  const used = { nonces: new Set<string>(), txs: new Set<string>([TX]) };
  const r = await settlePayment(await signed(), { payTo: PAY_TO, facilitator: fakeFacilitator().f, receipt: receiptFor(PRICE_ATOMIC), now: () => NOW }, used);
  assert.match(String((r as any).reason), /already credited/);
});

test('unsubscribe removes the owner\'s Telegram chats and their files, keeps the paid plan, and a new subscription uses it', async () => {
  const { telegramLinks, unlinkHandler } = await import('../src/watcher/telegram-links.ts');
  const { newLinkCode } = await import('../src/signed/telegram-code.ts');
  const now = { t: NOW };
  const calls: string[] = [];
  const { l } = ledgerWith({ payTo: PAY_TO, facilitator: settling(calls), receipt: receiptFor(APP), now: () => now.t }, now);
  await l.ingest([filesReq(NOW - 100, 1, 0)], {});
  await l.ingest([filesReq(NOW - 90, 9, 1, await signed({}, NOW, APP))], {});
  const plan = l.plans()[0];
  assert.equal(plan.plan, 'App');
  // One chat linked to this owner.
  const sent: number[] = [];
  const f = (async (url: string, init: any) => { if (url.endsWith('/sendMessage')) sent.push(JSON.parse(init.body).chat_id); return new Response(JSON.stringify({ ok: true, result: [] })); }) as typeof fetch;
  const code = newLinkCode();
  const links = telegramLinks({ token: 't', dataDir: mkdtempSync(join(tmpdir(), 'gris-tg-')), fetch: f, now: () => now.t, offers: () => [{ code, owner: OWNER, createdAt: NOW - 90, files: [{ label: 'f1', root: r3(1) }] }], log: () => {} });
  await links.handle({ update_id: 1, message: { chat: { id: 7, type: 'private' }, text: `/start ${code}` } });
  assert.equal(links.links().length, 1);
  // The unsubscribe, as relay-alerts hands it over: the ledger first, then the Telegram links.
  now.t = NOW + 60;
  await l.ingest([], { [OWNER]: NOW + 50 });
  const raised: string[] = [];
  await unlinkHandler(links, async (_k, text) => { raised.push(text); })({ kind: 'unsubscribe', owner: OWNER, signedAt: NOW + 50, id: `unsubscribe:${OWNER}:${NOW + 50}` });
  assert.deepEqual(links.links(), []);
  assert.deepEqual(sent, [7, 7], 'linked reply, then one goodbye');
  assert.deepEqual(raised, [], 'an unsubscribe sends no unlink reply');
  assert.deepEqual(l.subscribers(), []);
  assert.deepEqual({ plan: l.plans()[0].plan, until: l.plans()[0].until }, { plan: 'App', until: plan.until }, 'the plan stays until its date');
  // Subscribing again within the plan's 30 days: 20 files, no new payment asked or charged.
  const n = calls.length;
  await l.ingest([filesReq(NOW + 100, 20, 100)], {});
  assert.equal(l.subscribers()[0].files.length, 20);
  assert.equal(calls.length, n);
});
