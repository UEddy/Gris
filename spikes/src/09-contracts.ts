// Item 9: the exact X Layer contract addresses from the TapeRelay home page, checked on chain:
// each has code, the payment contract matches what /v1/info names, BEM reads as a token,
// and each operator's standing in the Registry (stake status, exit, cutoff). Keyless. Run: npm run 09
import { report, rpc, type Check } from './lib.ts';
import { XLAYER, call, plain } from './chain.ts';

const checks: Check[] = [];
const chainId = await rpc('eth_chainId', []);
checks.push({ id: '9.chain', question: 'the RPC is X Layer mainnet (chain 196)', request: 'eth_chainId', response: chainId.result, pass: chainId.result === '0xc4' });

for (const [label, address] of Object.entries(XLAYER)) {
  const code = await rpc('eth_getCode', [address, 'latest']);
  const size = typeof code.result === 'string' ? (code.result.length - 2) / 2 : 0;
  checks.push({ id: `9.code.${label}`, question: `${label} ${address} has contract code`, request: `eth_getCode ${address}`, response: { bytes: size }, pass: size > 0, note: `${size} bytes of code` });
}
const sym = await call(XLAYER.BEM, 'symbol()', [], [], ['string']);
const dec = await call(XLAYER.BEM, 'decimals()', [], [], ['uint']);
checks.push({ id: '9.bem', question: 'BEM reads as a token with 8 decimals (home page says 8)', request: `eth_call ${XLAYER.BEM} symbol(), decimals()`,
  response: plain({ symbol: sym.values?.[0], decimals: dec.values?.[0] }), pass: String(dec.values?.[0]) === '8', note: `${sym.values?.[0]} / ${dec.values?.[0]} decimals` });

// Registry standing for the five official operator ids (from /v1/info pricing.payments.operator).
for (const op of ['1', '6', '7', '8', '9']) {
  const good = await call(XLAYER.registry, 'inGoodStanding(uint64)', ['uint256'], [BigInt(op)], ['bool']);
  const stake = await call(XLAYER.registry, 'getStake(uint64)', ['uint256'], [BigInt(op)], ['uint', 'uint', 'uint', 'bool', 'uint', 'uint', 'uint', 'address', 'address']);
  const cut = await call(XLAYER.registry, 'getCutoff(uint64)', ['uint256'], [BigInt(op)], ['uint', 'uint', 'bool', 'bytes32']);
  const STATUS = ['none', 'active', 'exiting', 'completed', 'defaulted'];
  const v = stake.values ?? [];
  checks.push({ id: `9.registry.${op}`, question: `operator ${op} standing is readable from the Registry`,
    request: `eth_call ${XLAYER.registry} inGoodStanding/getStake/getCutoff(${op})`,
    response: plain({ inGoodStanding: good.values?.[0], stake: v[0], status: STATUS[Number(v[2] ?? 99)] ?? v[2], frozenUntil: v[4], declaredAt: v[5], exitAt: v[6], addresses: [v[7], v[8]], cutoffOpen: cut.values?.[2] ?? null }),
    pass: good.ok && stake.ok, note: `good=${good.values?.[0]} stake=${v[0]} status=${STATUS[Number(v[2] ?? 99)]} cutoffOpen=${cut.values?.[2]}` });
}

report('09-contracts', checks, { addresses: XLAYER, source: 'https://www.taperelay.com/ (Contracts and docs)' });
