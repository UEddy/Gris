// Paid watching: one x402 payment of 2 USD₮0 per extra file per 30 days, settled through OKX's facilitator on X Layer.
// Shared by the dashboard (which builds and signs the authorization) and the watcher (which checks, verifies,
// settles and confirms it on chain). No server: the signed payment travels inside the sealed, signed subscription.
//
// Read from the USD₮0 contract on X Layer (chain 196) on Nov 28, 2026, through https://rpc.xlayer.tech:
//   decimals() = 6; name() = "USD₮0"; version() and eip712Domain() revert;
//   DOMAIN_SEPARATOR() = 0xd591d9baf744328d9400b923cb02c9474d367d591ca1ab24d8c4068be527599d, which is exactly
//   { name: "USD₮0", version: "1", chainId: 196, verifyingContract: USDT0 } (checked by recomputing it);
//   TRANSFER_WITH_AUTHORIZATION_TYPEHASH() is the EIP-3009 one.
// The watcher reads decimals() and DOMAIN_SEPARATOR() again at start and turns payments off if either differs.
export const NETWORK = 'eip155:196';
export const CHAIN_ID = 196;
export const USDT0 = '0x779Ded0c9e1022225f8E0630b35a9b54bE713736';
export const USDT0_DECIMALS = 6;
export const USDT0_DOMAIN = { name: 'USD₮0', version: '1', chainId: CHAIN_ID, verifyingContract: USDT0 } as const;
export const USDT0_DOMAIN_SEPARATOR = '0xd591d9baf744328d9400b923cb02c9474d367d591ca1ab24d8c4068be527599d';

/** 2 USD₮0 for 30 days, per extra file. The first watched file of each owner is free. */
export const PRICE_ATOMIC = 2n * 10n ** BigInt(USDT0_DECIMALS);

/**
 * Plans, by amount only. The watcher maps the amount it sees to a plan and ignores any plan the page names.
 *  - personal: one extra file for 30 days (2 USD₮0);
 *  - app: the whole owner circuit, up to 100 watched files, 30 days (20 USD₮0);
 *  - plus: up to 1,000 watched files, 30 days (50 USD₮0).
 * Above 1,000 files there is no payment path: the page says to ask @tryGris.
 */
export type PlanId = 'personal' | 'app' | 'plus';
export const PLANS: Record<PlanId, { id: PlanId; name: string; amount: bigint; cap: number; usd: number }> = {
  personal: { id: 'personal', name: 'Personal', amount: 2n * 10n ** 6n, cap: 1, usd: 2 },
  app: { id: 'app', name: 'App', amount: 20n * 10n ** 6n, cap: 100, usd: 20 },
  plus: { id: 'plus', name: 'App Plus', amount: 50n * 10n ** 6n, cap: 1000, usd: 50 },
};
export const planByAmount = (amount: string | bigint): (typeof PLANS)[PlanId] | null => {
  let a: bigint; try { a = BigInt(amount); } catch { return null; }
  return Object.values(PLANS).find((p) => p.amount === a) ?? null;
};
export const ASK_ABOVE = 1000;
export const PERIOD_S = 30 * 86400;
export const WARN_BEFORE_S = 3 * 86400;
/** The authorization is valid from a minute ago (clock skew) to an hour from now. */
export const VALID_BEFORE_S = 3600;
export const VALID_AFTER_SKEW_S = 60;
export const priceText = '2 USD₮0 for 30 days';

export type Authorization = { from: string; to: string; value: string; validAfter: string; validBefore: string; nonce: string };
/** x402 v2 (the shape @okxweb3/x402-core sends to /api/v6/pay/x402/verify and /settle). */
export type PaymentRequirements = { scheme: 'exact'; network: string; asset: string; amount: string; payTo: string; maxTimeoutSeconds: number; extra: { name: string; version: string } };
/** OKX's API page: paymentPayload.resource.url is required. */
export type PaymentPayload = { x402Version: 2; resource: { url: string; description: string }; accepted: PaymentRequirements; payload: { signature: string; authorization: Authorization } };
export const RESOURCE = { url: 'https://1-2-449.tapekit.org/#/alerts', description: 'Gris: watch one extra file for 30 days' };

export function requirements(payTo: string, amount: bigint = PRICE_ATOMIC): PaymentRequirements {
  return { scheme: 'exact', network: NETWORK, asset: USDT0, amount: amount.toString(), payTo, maxTimeoutSeconds: VALID_BEFORE_S, extra: { name: USDT0_DOMAIN.name, version: USDT0_DOMAIN.version } };
}

export const TRANSFER_TYPES = {
  TransferWithAuthorization: [
    { name: 'from', type: 'address' }, { name: 'to', type: 'address' }, { name: 'value', type: 'uint256' },
    { name: 'validAfter', type: 'uint256' }, { name: 'validBefore', type: 'uint256' }, { name: 'nonce', type: 'bytes32' },
  ],
} as const;

/** The EIP-712 message a wallet signs (eth_signTypedData_v4). The signer pays no gas: the facilitator submits it. */
export function typedData(a: Authorization) {
  return {
    types: { EIP712Domain: [{ name: 'name', type: 'string' }, { name: 'version', type: 'string' }, { name: 'chainId', type: 'uint256' }, { name: 'verifyingContract', type: 'address' }], ...TRANSFER_TYPES },
    primaryType: 'TransferWithAuthorization' as const,
    domain: USDT0_DOMAIN,
    message: a,
  };
}

export function newAuthorization(from: string, payTo: string, now: number, random: (b: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => { crypto.getRandomValues(b); return b; }, amount: bigint = PRICE_ATOMIC): Authorization {
  const nonce = '0x' + Array.from(random(new Uint8Array(new ArrayBuffer(32))), (x) => x.toString(16).padStart(2, '0')).join('');
  return { from, to: payTo, value: amount.toString(), validAfter: String(now - VALID_AFTER_SKEW_S), validBefore: String(now + VALID_BEFORE_S), nonce };
}

export const paymentPayload = (payTo: string, a: Authorization, signature: string): PaymentPayload => ({ x402Version: 2, resource: RESOURCE, accepted: requirements(payTo, BigInt(a.value)), payload: { signature, authorization: a } });

/** In plain words, before the wallet opens. */
export const explainPayment = (payTo: string, plan: PlanId = 'personal') => {
  const p = PLANS[plan];
  const what = plan === 'personal' ? 'for 30 days of watching this file' : `for 30 days of watching up to ${p.cap.toLocaleString('en')} files of this app`;
  return `This authorizes a payment of ${p.usd} USD₮0 (USDT0 on X Layer) to Gris at ${payTo}, ${what}. It is one signature in your wallet; you pay no gas, and nothing moves unless Gris settles it within the hour. Renew by signing again every 30 days; there are no automatic charges.`;
};
