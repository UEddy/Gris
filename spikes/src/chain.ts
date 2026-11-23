// Small read-only helpers for X Layer contracts. No keys, no transactions.
import { selectorOf } from '@taperelay/client';
import { encodeCall, decodeResult } from '@taperelay/client/vendor/tapekit-kernel/abi.js';
import { ethCall } from './lib.ts';

// From the TapeRelay home page, "Contracts and docs", X Layer section (read 2026-11-22).
export const XLAYER = {
  BEM: '0x60e62Efa9405d6873C5deaBD4E6CC91c25363952',
  payments: '0x0B02e11b0d4aa2BA7F497422D3AcA59e6e2463c6',
  registry: '0x7F344D6e34803eFC9e78189528E1438de68c9b3E',
  directory: '0x45e1A892eC4b9DB3F0206E4B8c1F09F7a8F67A5b',
} as const;

export async function call(to: string, signature: string, types: string[], values: unknown[], outTypes: string[]) {
  const data = encodeCall(selectorOf(signature), types, values);
  const r = await ethCall(to, data);
  if (r.error) return { ok: false as const, data, error: r.error.message, raw: null as string | null, values: null as unknown[] | null };
  return { ok: true as const, data, error: null, raw: r.result ?? null, values: outTypes.length ? decodeResult(outTypes, r.result) as unknown[] : [] };
}

/** Plain JSON for BigInt values. */
export const plain = (v: unknown): unknown => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? x.toString() : x)));

/** Reads a (uint256 total, uint64[] ids) style reply word by word. */
export function idsFrom(raw: string): { total: bigint; ids: bigint[] } {
  const h = raw.replace(/^0x/, '');
  const w = Array.from({ length: h.length / 64 }, (_, i) => BigInt(`0x${h.slice(i * 64, i * 64 + 64)}`));
  const off = Number(w[1] / 32n), n = Number(w[off]);
  return { total: w[0], ids: w.slice(off + 1, off + 1 + n) };
}
