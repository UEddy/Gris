// Paid watching: x402 through OKX's facilitator. The facilitator and the chain are fakes here; the EIP-712 signature
// is real, made with Anvil's public test key #3 (no funds, printed in every Foundry install).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { privateKeyToAccount } from 'viem/accounts';
import { keccak256, toHex } from 'viem';
import { newAuthorization, paymentPayload, requirements, typedData, PRICE_ATOMIC, PERIOD_S, USDT0, NETWORK, type PaymentPayload } from '../src/signed/payment.ts';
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
async function signed(over: Partial<ReturnType<typeof newAuthorization>> = {}, now = NOW): Promise<PaymentPayload> {
  const a = { ...newAuthorization(PAYER.address, PAY_TO, now, rnd), ...over };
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
  assert.deepEqual(r, { ok: true, tx: TX, payer: PAYER.address.toLowerCase(), nonce: p.payload.authorization.nonce.toLowerCase() });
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

function ledgerWith(pay: any, now: { t: number }) {
  const notes: Array<{ owner: string; text: string }> = [];
  const l = watchLedger({ dataDir: mkdtempSync(join(tmpdir(), 'gris-pay-')), now: () => now.t, pay, payOff: 'not set up on this watcher', notify: async (owner, text) => { notes.push({ owner, text }); }, log: () => {} });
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
  assert.match(notes[1].text, /^second\.txt is an extra file: watching it costs 2 USD₮0 for 30 days\. Your free file is first\.txt/);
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
