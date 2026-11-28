// The watcher's side of paid watching. A payment is credited only after all of these, in this order:
//  1. the payload matches Gris's own requirements (asset, payTo, amount, network, expiry window); what the page
//     claims in "accepted" is never trusted, and the EIP-712 signature must recover to the authorization's "from";
//  2. the nonce was never used before;
//  3. OKX's facilitator /verify says valid, then /settle with syncSettle true says success with a tx hash;
//  4. that tx was never used before, and its receipt on X Layer has status success and a USD₮0 Transfer event from
//     the payer to GRIS_PAY_TO of exactly the price.
// Facilitator: POST https://web3.okx.com/api/v6/pay/x402/verify and /settle (x402 v2), through OKXFacilitatorClient
// from @okxweb3/x402-core 0.1.0. The API key, secret key and passphrase are read from the env and never logged.
import { recoverTypedDataAddress, keccak256, toHex } from 'viem';
import { CHAIN_ID, NETWORK, TRANSFER_TYPES, USDT0, USDT0_DOMAIN, USDT0_DECIMALS, USDT0_DOMAIN_SEPARATOR, VALID_BEFORE_S, planByAmount, requirements, type PaymentPayload, type PaymentRequirements, type PLANS, type PlanId } from '../signed/payment.ts';

export type VerifyResult = { isValid?: boolean; invalidReason?: string; invalidMessage?: string; payer?: string; msg?: string; code?: string };
export type SettleResult = { success?: boolean; status?: string; errorReason?: string; errorMessage?: string; transaction?: string; payer?: string; msg?: string; code?: string };
export type Facilitator = { verify(p: PaymentPayload, r: PaymentRequirements): Promise<VerifyResult>; settle(p: PaymentPayload, r: PaymentRequirements): Promise<SettleResult> };
/** A JSON-RPC transaction receipt (eth_getTransactionReceipt result). */
export type Receipt = { status: string; logs: Array<{ address: string; topics: string[]; data: string }> } | null;
export type PayDeps = { payTo: string; facilitator: Facilitator; receipt: (tx: string) => Promise<Receipt>; now: () => number };

export const TRANSFER_TOPIC = keccak256(toHex('Transfer(address,address,uint256)'));
const lc = (s: unknown) => String(s ?? '').toLowerCase();
const pad = (addr: string) => '0x' + lc(addr).replace(/^0x/, '').padStart(64, '0');

/** Step 1: the payload against Gris's own requirements. Returns the reason it fails, or null. */
export function checkAgainstRequirements(pay: PaymentPayload, req: PaymentRequirements, now: number): string | null {
  const a = pay?.payload?.authorization;
  if (!a) return 'no EIP-3009 authorization in the payment';
  if (pay.x402Version !== 2) return 'not an x402 v2 payment';
  const acc = pay.accepted ?? ({} as PaymentRequirements);
  if (acc.scheme !== 'exact' || acc.network !== NETWORK) return `wrong scheme or network (needs exact on ${NETWORK})`;
  if (lc(acc.asset) !== lc(req.asset)) return 'wrong token (needs USD₮0 on X Layer)';
  if (lc(acc.payTo) !== lc(req.payTo) || lc(a.to) !== lc(req.payTo)) return 'wrong recipient';
  if (acc.amount !== req.amount || a.value !== req.amount) return `wrong amount (needs ${Number(req.amount) / 10 ** USDT0_DECIMALS} USD₮0)`;
  const after = Number(a.validAfter), before = Number(a.validBefore);
  if (!Number.isFinite(after) || !Number.isFinite(before)) return 'bad validity window';
  if (after > now) return 'not valid yet';
  if (before <= now + 30) return 'expired (the payment is valid for one hour after signing; sign again)';
  if (before - after > VALID_BEFORE_S + 600) return 'validity window longer than Gris accepts';
  if (!/^0x[0-9a-fA-F]{64}$/.test(a.nonce)) return 'bad nonce';
  return null;
}

/** The EIP-712 signature must come from the authorization's "from" (USD₮0 domain read on chain). */
export async function signerMatches(pay: PaymentPayload): Promise<boolean> {
  const a = pay.payload.authorization;
  try {
    const who = await recoverTypedDataAddress({ domain: USDT0_DOMAIN, types: TRANSFER_TYPES, primaryType: 'TransferWithAuthorization', message: { from: a.from as `0x${string}`, to: a.to as `0x${string}`, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce as `0x${string}` }, signature: pay.payload.signature as `0x${string}` });
    return lc(who) === lc(a.from);
  } catch { return false; }
}

/** Step 4: the receipt must show success and the exact USD₮0 Transfer from the payer to payTo. */
export function checkTransfer(rc: Receipt, want: { payer: string; payTo: string; amount: bigint }): string | null {
  if (!rc) return 'the settle transaction has no receipt on X Layer yet';
  if (rc.status !== '0x1' && rc.status !== 'success') return 'the settle transaction failed on chain';
  const hit = rc.logs.find((l) => lc(l.address) === lc(USDT0) && lc(l.topics[0]) === lc(TRANSFER_TOPIC) && lc(l.topics[1]) === pad(want.payer) && lc(l.topics[2]) === pad(want.payTo) && BigInt(l.data || '0x0') === want.amount);
  return hit ? null : 'no USD₮0 Transfer of the exact amount from the payer to Gris in that transaction';
}

export type Plan = (typeof PLANS)[PlanId];
export type PayOutcome = { ok: true; tx: string; payer: string; nonce: string; plan: Plan } | { ok: false; reason: string; charged?: false };

/** The plan a payment is for, from its amount alone: exactly 2, 20 or 50 USD₮0. */
export function planOf(pay: PaymentPayload): Plan | null { return planByAmount(pay?.payload?.authorization?.value ?? ''); }

/**
 * Steps 1 to 4. `used` holds every nonce and tx hash seen before; they are added here on success. `guard` runs after
 * the local checks and before /verify and /settle: anything it refuses is refused with nothing charged.
 */
export async function settlePayment(pay: PaymentPayload, d: PayDeps, used: { nonces: Set<string>; txs: Set<string> }, guard?: (plan: Plan) => string | null): Promise<PayOutcome> {
  const plan = planOf(pay);
  if (!plan) return { ok: false, reason: 'the amount is not a Gris plan (2, 20 or 50 USD₮0)' };
  const req = requirements(d.payTo, plan.amount);
  const why = checkAgainstRequirements(pay, req, d.now());
  if (why) return { ok: false, reason: why };
  if (!(await signerMatches(pay))) return { ok: false, reason: 'the payment signature does not match its payer' };
  const nonce = lc(pay.payload.authorization.nonce), payer = lc(pay.payload.authorization.from);
  if (used.nonces.has(nonce)) return { ok: false, reason: 'this payment was already used (same nonce)' };
  const refused = guard?.(plan);
  if (refused) return { ok: false, reason: refused, charged: false };
  // Gris's own requirements go to the facilitator, never the page's copy.
  const sent = { ...pay, accepted: req };
  let v: VerifyResult;
  try { v = await d.facilitator.verify(sent, req); } catch (e) { return { ok: false, reason: `verify failed (${(e as Error).message})` }; }
  if (v?.isValid !== true) return { ok: false, reason: `verify refused: ${v?.invalidReason ?? v?.msg ?? 'invalid'}` };
  let st: SettleResult;
  try { st = await d.facilitator.settle(sent, req); } catch (e) { return { ok: false, reason: `settle failed (${(e as Error).message})` }; }
  if (st?.success !== true || (st.status && st.status !== 'success') || !/^0x[0-9a-fA-F]{64}$/.test(String(st.transaction))) return { ok: false, reason: `settle refused: ${st?.errorReason ?? st?.status ?? st?.msg ?? 'not settled'}` };
  const tx = lc(st.transaction);
  if (used.txs.has(tx)) return { ok: false, reason: 'that settle transaction was already credited' };
  const bad = checkTransfer(await d.receipt(tx).catch(() => null), { payer, payTo: d.payTo, amount: plan.amount });
  if (bad) return { ok: false, reason: `${bad} (tx ${tx})` };
  used.nonces.add(nonce); used.txs.add(tx);
  return { ok: true, tx, payer, nonce, plan };
}

/**
 * From the env file: OKX_API_KEY, OKX_SECRET_KEY, OKX_PASSPHRASE and GRIS_PAY_TO. Returns why payments are off, or
 * the parts to run them. Never returns or logs a value of the three OKX keys.
 */
export function paymentsFromEnv(env: NodeJS.ProcessEnv, rpcUrl: string): { on: false; why: string } | { on: true; deps: PayDeps } {
  const missing = ['OKX_API_KEY', 'OKX_SECRET_KEY', 'OKX_PASSPHRASE', 'GRIS_PAY_TO'].filter((k) => !String(env[k] ?? '').trim());
  if (missing.length) return { on: false, why: `${missing.join(', ')} not set` };
  const payTo = env.GRIS_PAY_TO!.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(payTo)) return { on: false, why: 'GRIS_PAY_TO is not an address' };
  const call = async (method: string, params: unknown[]) => {
    const r = await fetch(rpcUrl, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
    return (await r.json() as { result?: any }).result ?? null;
  };
  let client: Facilitator | null = null;
  const facilitator: Facilitator = {
    async verify(p, r) { client ??= await okxClient(env); return client.verify(p, r); },
    async settle(p, r) { client ??= await okxClient(env); return client.settle(p, r); },
  };
  return { on: true, deps: { payTo, facilitator, receipt: (tx) => call('eth_getTransactionReceipt', [tx]), now: () => Math.floor(Date.now() / 1000) } };
}

async function okxClient(env: NodeJS.ProcessEnv): Promise<Facilitator> {
  const { OKXFacilitatorClient } = await import('@okxweb3/x402-core');
  return new OKXFacilitatorClient({ apiKey: env.OKX_API_KEY!.trim(), secretKey: env.OKX_SECRET_KEY!.trim(), passphrase: env.OKX_PASSPHRASE!.trim(), syncSettle: true }) as unknown as Facilitator;
}

/** At start: decimals() and DOMAIN_SEPARATOR() of USD₮0 on chain 196 must be what the page signs against. */
export async function tokenCheck(call: (to: string, data: string) => Promise<string | null>): Promise<string | null> {
  const [dec, sep] = await Promise.all([call(USDT0, '0x313ce567'), call(USDT0, '0x3644e515')]);
  if (!dec || !sep) return 'could not read USD₮0 on X Layer';
  if (Number(BigInt(dec)) !== USDT0_DECIMALS) return `USD₮0 decimals() is ${Number(BigInt(dec))}, not ${USDT0_DECIMALS}`;
  if (lc(sep) !== lc(USDT0_DOMAIN_SEPARATOR)) return 'USD₮0 DOMAIN_SEPARATOR() changed';
  void CHAIN_ID;
  return null;
}
