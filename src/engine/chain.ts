// Read-only X Layer access: JSON-RPC, Multicall3 batches, and the payment contract's package expiry.
import { encodeAggregate3, decodeAggregate3, MULTICALL3 } from '@taperelay/client/src/multicall.mjs';
import { selectorOf } from '@taperelay/client/src/core.mjs';
import { encodeCall, decodeResult } from '@taperelay/client/vendor/tapekit-kernel/abi.js';

export const XLAYER_RPC = (typeof process !== 'undefined' && process.env?.XLAYER_RPC) || 'https://rpc.xlayer.tech';
export const CONTRACTS = {
  factory: '0x1f09daefa827f02cbb40967cc91b259763760761',
  opener: '0x536add8f30f03b69f6fbf29d425a816a0dc50106',
  siteRegistry: '0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6',
  payments: '0x0B02e11b0d4aa2BA7F497422D3AcA59e6e2463c6',
  registry: '0x7F344D6e34803eFC9e78189528E1438de68c9b3E',
  directory: '0x45e1A892eC4b9DB3F0206E4B8c1F09F7a8F67A5b',
} as const;

export type Rpc = (method: string, params: unknown[]) => Promise<any>;

export function httpRpc(url = XLAYER_RPC, f: typeof fetch = fetch): Rpc {
  return async (method, params) => {
    for (let i = 0; ; i++) {
      try {
        const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
        const j = await r.json();
        if (j.error && /rate|limit|busy/i.test(j.error.message) && i < 4) { await new Promise((s) => setTimeout(s, 500 * 2 ** i)); continue; }
        return j;
      } catch (e) { if (i >= 4) throw e; await new Promise((s) => setTimeout(s, 500 * 2 ** i)); }
    }
  };
}

export const sel = (sig: string) => selectorOf(sig) as string;
export const enc = (sig: string, types: string[], values: unknown[]) => encodeCall(sel(sig), types, values) as string;
export const dec = (types: string[], hex: string) => decodeResult(types, hex) as unknown[];

export async function call(rpc: Rpc, to: string, data: string): Promise<string | null> {
  const r = await rpc('eth_call', [{ to, data }, 'latest']);
  return typeof r.result === 'string' ? r.result : null;
}

/** Many eth_calls in batches through Multicall3; a failed item is null. */
export async function many(rpc: Rpc, calls: Array<{ to: string; data: string }>, batch = 200): Promise<Array<string | null>> {
  const out: Array<string | null> = [];
  for (let i = 0; i < calls.length; i += batch) {
    const part = calls.slice(i, i + batch);
    const r = await rpc('eth_call', [{ to: MULTICALL3, data: encodeAggregate3(part) }, 'latest']);
    if (typeof r.result !== 'string') throw new Error(`multicall failed: ${JSON.stringify(r.error ?? null).slice(0, 200)}`);
    for (const x of decodeAggregate3(r.result, part.length)) out.push(x.ok ? x.data : null);
  }
  return out;
}

/** Paid space and the earliest package expiry for a circuit on one operator (payment contract quotaOf). */
export async function paidSpace(rpc: Rpc, operatorId: string, circuit: string): Promise<{ paidBytes: number; nextExpiry: number } | null> {
  const r = await call(rpc, CONTRACTS.payments, enc('quotaOf(uint64,string)', ['uint256', 'string'], [BigInt(operatorId), circuit]));
  if (!r) return null;
  const [q, e] = dec(['uint', 'uint'], r) as bigint[];
  return { paidBytes: Number(q), nextExpiry: Number(e) };
}
