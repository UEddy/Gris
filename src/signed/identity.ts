// Who holds a circuit, and the encryption key it publishes. Both are public chain reads: the circuit NFT's current
// holder (ownerOf on its processor's circuits contract) and the encryptionKey entry of its TapeRelay discovery file.
// The official checks (requireRecipientKey, verifyNotice) decide whether a key or a signature is acceptable.
import { parseDiscovery } from '@taperelay/client/src/discovery.mjs';
import { parseCircuit, normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { requireRecipientKey } from '@taperelay/client/src/notices.mjs';
import { call, CONTRACTS, dec, enc, type Rpc } from '../engine/chain.ts';

const DISCOVERY_PATH = '.well-known/taperelay.json';
const addr = (hex: string | null) => (hex && hex.length >= 66 ? '0x' + hex.slice(26, 66) : null);
const ZERO = /^0x0{40}$/;

export async function circuitIdentity(rpc: Rpc, name: string): Promise<{ account: string; holder: string | null; discovery: any | null }> {
  const account = normalizeCircuitInput(name);
  const c = account ? parseCircuit(account) : null;
  if (!c || c.chainId !== 196) throw Object.assign(new Error('not an X Layer circuit name (for example 1.2.0)'), { code: 'bad-circuit' });
  const circuits = addr(await call(rpc, CONTRACTS.factory, enc('cpus(uint256)', ['uint256'], [BigInt(c.processor)])));
  if (!circuits || ZERO.test(circuits)) return { account, holder: null, discovery: null };
  const holder = addr(await call(rpc, circuits, enc('ownerOf(uint256)', ['uint256'], [BigInt(c.id)])));
  const container = addr(await call(rpc, CONTRACTS.opener, enc('accountOf(address,uint256)', ['address', 'uint256'], [circuits, BigInt(c.id)])));
  let discovery: any = null;
  if (container && !ZERO.test(container)) {
    try {
      const raw = await call(rpc, CONTRACTS.siteRegistry, enc('read(address,string)', ['address', 'string'], [container, DISCOVERY_PATH]));
      const bytes = raw ? (dec(['bytes'], raw)[0] as Uint8Array) : new Uint8Array();
      if (bytes.length) discovery = parseDiscovery(bytes, account);
    } catch { discovery = null; }
  }
  return { account, holder: holder && !ZERO.test(holder) ? holder : null, discovery };
}

/** The holder reader verifyNotice needs. */
export const holderReader = (rpc: Rpc) => async (account: string) => (await circuitIdentity(rpc, account)).holder;

/** The recipient's encryption key, checked by the official rule (published, signed by the current holder). */
export async function recipientKeyOf(rpc: Rpc, account: string): Promise<Uint8Array> {
  const id = await circuitIdentity(rpc, account);
  return requireRecipientKey(id.discovery, id.account, id.holder);
}
