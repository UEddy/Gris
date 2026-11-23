// Read-only X Layer helpers for Phase 1b. No keys, no transactions.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { XLAYER_RPC } from '../src/lib.ts';

export const kec = (s: string) => Buffer.from(keccak_256(new TextEncoder().encode(s))).toString('hex');
export const sel = (sig: string) => '0x' + kec(sig).slice(0, 8);
export const word = (v: bigint | number) => BigInt(v).toString(16).padStart(64, '0');

export async function rpc(method: string, params: unknown[], tries = 5): Promise<any> {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(XLAYER_RPC, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
      const j = await res.json();
      if (j.error && /rate|limit|busy|timeout/i.test(j.error.message) && i < tries) { await sleep(500 * 2 ** i); continue; }
      return j;
    } catch (e) { if (i >= tries) throw e; await sleep(500 * 2 ** i); }
  }
}
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** eth_call from a given address (a simulation; nothing is sent). */
export async function simulate(from: string, to: string, data: string) {
  const r = await rpc('eth_call', [{ from, to, data, gas: '0x1000000' }, 'latest']);
  return r.error ? { ok: false as const, error: r.error.message as string, revertData: (r.error.data ?? null) as string | null } : { ok: true as const, result: r.result as string };
}

/** All logs of one address from `from` to `to`, in 100-block windows (the public RPC's limit). */
export async function logsOf(address: string, from: number, to: number, { concurrency = 12, topic0 }: { concurrency?: number; topic0?: string[] } = {}) {
  const windows: Array<[number, number]> = [];
  for (let b = from; b <= to; b += 100) windows.push([b, Math.min(b + 99, to)]);
  const logs: any[] = [];
  let next = 0, done = 0, errors = 0;
  await Promise.all(Array.from({ length: concurrency }, async () => {
    while (next < windows.length) {
      const [a, z] = windows[next++];
      const filter: any = { address, fromBlock: '0x' + a.toString(16), toBlock: '0x' + z.toString(16) };
      if (topic0) filter.topics = [topic0];
      const r = await rpc('eth_getLogs', [filter]);
      if (Array.isArray(r.result)) logs.push(...r.result); else errors++;
      if (++done % 1000 === 0) process.stderr.write(`  ${done}/${windows.length} windows\n`);
    }
  }));
  return { logs, windows: windows.length, errors };
}

/** Function selectors from a contract's dispatcher: PUSH4 values compared with EQ. */
export function dispatcherSelectors(code: string): string[] {
  const b = Buffer.from(code.replace(/^0x/, ''), 'hex');
  const out = new Set<string>();
  for (let i = 0; i < b.length; i++) {
    const op = b[i];
    if (op === 0x63) {
      const v = b.subarray(i + 1, i + 5).toString('hex');
      if (b[i + 5] === 0x14 || ((b[i + 5] === 0x80 || b[i + 5] === 0x81) && b[i + 6] === 0x14)) out.add(v);
    }
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f;
  }
  return [...out].sort();
}

/** 32-byte PUSH32 constants (event topics live here). */
export function push32(code: string): string[] {
  const b = Buffer.from(code.replace(/^0x/, ''), 'hex');
  const out = new Set<string>();
  for (let i = 0; i < b.length; i++) { const op = b[i]; if (op === 0x7f) out.add(b.subarray(i + 1, i + 33).toString('hex')); if (op >= 0x60 && op <= 0x7f) i += op - 0x5f; }
  return [...out];
}
