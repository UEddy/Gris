// Browser data layer for the dashboard. Everything is keyless: HTTPS GET/HEAD to the TapeRelay nodes and eth_call
// to the X Layer RPC (both allow browser requests: CORS checked on 2026-11-23, also from inside a tapekit.org site).
import { parseDiscovery } from '@taperelay/client/src/discovery.mjs';
import { parseCircuit, normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { CONTRACTS, dec, enc, sel, type Rpc } from '../engine/chain.ts';
import { HEX64, hostOf, sha256hex } from '../engine/http.ts';
import type { Readers } from '../engine/inputs.ts';
import type { Server } from '../engine/types.ts';

export const RPCS = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];

/** JSON-RPC with fallback across public X Layer RPCs. */
export function browserRpc(urls: string[] = RPCS): Rpc {
  return async (method, params) => {
    let last: unknown = null;
    for (const url of urls) {
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
        const j = await r.json();
        if (j.error && /rate|limit|busy/i.test(j.error.message)) { last = j.error; continue; }
        return j;
      } catch (e) { last = e; }
    }
    throw new Error(`X Layer RPC did not answer (${String((last as any)?.message ?? last).slice(0, 80)})`);
  };
}

export async function ethCall(rpc: Rpc, to: string, data: string): Promise<string> {
  const r = await rpc('eth_call', [{ to, data }, 'latest']);
  if (typeof r.result !== 'string') throw Object.assign(new Error(r.error?.message ?? 'eth_call failed'), { code: 'call' });
  return r.result;
}

const word = (hex: string, i: number) => BigInt('0x' + hex.slice(2 + i * 64, 2 + (i + 1) * 64));
const addr = (hex: string) => '0x' + hex.slice(26, 66);
export const DISCOVERY_PATH = '.well-known/taperelay.json';

/** A circuit's nodes from its discovery file: factory -> processor -> container -> SiteRegistry. */
export async function nodesOfCircuit(rpc: Rpc, name: string): Promise<Server[]> {
  const full = normalizeCircuitInput(name);
  const c = full ? parseCircuit(full) : null;
  if (!c || c.chainId !== 196) throw Object.assign(new Error('not an X Layer circuit name (for example 1.2.0)'), { code: 'bad-circuit' });
  const circuits = addr(await ethCall(rpc, CONTRACTS.factory, enc('cpus(uint256)', ['uint256'], [BigInt(c.processor)])));
  if (/^0x0{40}$/.test(circuits)) throw Object.assign(new Error(`processor ${c.processor} does not exist`), { code: 'no-cpu' });
  const container = addr(await ethCall(rpc, CONTRACTS.opener, enc('accountOf(address,uint256)', ['address', 'uint256'], [circuits, BigInt(c.id)])));
  const raw = await ethCall(rpc, CONTRACTS.siteRegistry, enc('read(address,string)', ['address', 'string'], [container, DISCOVERY_PATH]));
  const bytes = dec(['bytes'], raw)[0] as Uint8Array;
  if (!bytes.length) throw Object.assign(new Error(`${full!.replace(/\.tape$/, '')} has no TapeRelay discovery file`), { code: 'no-discovery' });
  return parseDiscovery(bytes, full).serverNames as Server[];
}

/** GET an object from the first node that has it, and check its bytes hash to its name. */
export async function readVerified(servers: Server[], hash: string, opts: { maxBytes?: number } = {}): Promise<Uint8Array> {
  if (!HEX64.test(hash)) throw new Error('bad object hash');
  let last: unknown = null;
  for (const host of [...new Set(servers.map(hostOf))]) {
    try {
      const r = await fetch(`https://${host}/v1/objects/${hash}`, { signal: AbortSignal.timeout(20000) });
      if (r.status !== 200) { last = new Error(`${host} answered ${r.status}`); continue; }
      const b = new Uint8Array(await r.arrayBuffer());
      if (opts.maxBytes && b.length > opts.maxBytes) { last = new Error('object too large'); continue; }
      if (sha256hex(b) !== hash) { last = new Error(`${host} served bytes that do not match the hash`); continue; }
      return b;
    } catch (e) { last = e; }
  }
  throw Object.assign(new Error(`no node could serve ${hash.slice(0, 10)}…: ${String((last as any)?.message ?? last)}`), { code: 'not-found' });
}

export const browserReaders = (rpc: Rpc): Readers => ({ readObject: readVerified, nodesOf: (c) => nodesOfCircuit(rpc, c) });

// ---- registry, payments, scorecard ----

export type Standing = { operatorId: string; inGoodStanding: boolean; status: string; cutoff: { open: boolean; proposedAt: number; executableAt: number } };
const STATUS = ['none', 'active', 'exiting', 'completed', 'defaulted'];

export async function standingOf(rpc: Rpc, operatorId: string): Promise<Standing> {
  const id = BigInt(operatorId);
  const [g, s, c] = await Promise.all([
    ethCall(rpc, CONTRACTS.registry, enc('inGoodStanding(uint64)', ['uint256'], [id])),
    ethCall(rpc, CONTRACTS.registry, enc('getStake(uint64)', ['uint256'], [id])),
    ethCall(rpc, CONTRACTS.registry, enc('getCutoff(uint64)', ['uint256'], [id])),
  ]);
  return { operatorId, inGoodStanding: word(g, 0) === 1n, status: STATUS[Number(word(s, 2))] ?? 'unknown', cutoff: { proposedAt: Number(word(c, 0)), executableAt: Number(word(c, 1)), open: word(c, 2) === 1n } };
}

export async function paidOf(rpc: Rpc, operatorId: string, circuit: string): Promise<{ paidBytes: number; nextExpiry: number }> {
  const r = await ethCall(rpc, CONTRACTS.payments, enc('quotaOf(uint64,string)', ['uint256', 'string'], [BigInt(operatorId), circuit]));
  return { paidBytes: Number(word(r, 0)), nextExpiry: Number(word(r, 1)) };
}

export type ScoreRecord = { epoch: number; bits: number; state: number; verdict: number; objectsChecked: number; objectsOk: number; latencyMs: number; writtenAt: number };

export async function scorecardInfo(rpc: Rpc, scorecard: string) {
  const [last, batches, circuits, circuitId, watcher] = await Promise.all(['lastEpoch()', 'batchCount()', 'verdictCircuits()', 'verdictCircuitId()', 'watcher()'].map((s) => ethCall(rpc, scorecard, sel(s))));
  return { lastEpoch: Number(word(last, 0)), batches: Number(word(batches, 0)), verdictCircuits: addr(circuits), verdictCircuitId: Number(word(circuitId, 0)), watcher: addr(watcher) };
}

/** `count` epochs ending at `toEpoch` for one node (empty records are gaps). */
export async function historyOf(rpc: Rpc, scorecard: string, node: string, toEpoch: number, count: number): Promise<ScoreRecord[]> {
  const from = Math.max(1, toEpoch - count + 1);
  const r = await ethCall(rpc, scorecard, enc('history(uint64,uint32,uint32)', ['uint256', 'uint256', 'uint256'], [BigInt(node), BigInt(from), BigInt(toEpoch - from + 1)]));
  const n = Number(word(r, 1));
  return Array.from({ length: n }, (_, i) => {
    const w = (k: number) => Number(word(r, 2 + i * 8 + k));
    return { epoch: w(0), bits: w(1), state: w(2), verdict: w(3), objectsChecked: w(4), objectsOk: w(5), latencyMs: w(6), writtenAt: w(7) };
  });
}

export async function nodeInfoBrowser(host: string): Promise<{ ok: boolean; ms: number; operatorId: string | null; quota: number | null; retention: any }> {
  const t0 = performance.now();
  try {
    const r = await fetch(`https://${host}/v1/info`, { signal: AbortSignal.timeout(15000) });
    const j = r.ok ? await r.json() : null;
    const pay = Array.isArray(j?.pricing?.payments) ? j.pricing.payments.find((p: any) => p?.chain === 'eip155:196') : null;
    return { ok: r.ok, ms: Math.round(performance.now() - t0), operatorId: pay?.operator ? String(pay.operator) : null, quota: Number(j?.quota?.storageBytes) || null, retention: j?.retention ?? null };
  } catch {
    return { ok: false, ms: Math.round(performance.now() - t0), operatorId: null, quota: null, retention: null };
  }
}
