// "Prove every case": the verdict circuit 1.2.449 run on X Layer for every (state, input) pair, compared with the
// local simulator. The pin counts come from circuitInfo(1) on chain, not from this file. With 5 inputs and 2 state
// bits that is 4 x 32 = 128 cases, sent as one eth_call through Multicall3's aggregate3 when Multicall3 is really
// there (its code hash on chain 196 must be the canonical one), else as one JSON-RPC batch, else one by one.
// Read-only: no wallet, no transaction. Each request is capped, and the RPCs in config.json are tried in turn.
import { keccak_256 } from '@noble/hashes/sha3.js';
import { encodeAggregate3, decodeAggregate3, MULTICALL3, MULTICALL3_CODEHASH } from '@taperelay/client/src/multicall.mjs';
import { enc, dec } from '../engine/chain.ts';
import { step as simulate, type El } from '../engine/netlist.ts';

export type Case = { state: number; inputs: number };
export type CaseResult = Case & { chainOut: number; chainNext: number; localOut: number; localNext: number; match: boolean };
export type ProofResult = { block: number; ms: number; via: 'multicall3' | 'json-rpc batch' | 'one by one'; rpc: string; pins: { nIn: number; nOut: number; nState: number }; results: CaseResult[] };

const hexToBytes = (h: string | Uint8Array) => (h instanceof Uint8Array ? h : Uint8Array.from((h.replace(/^0x/, '').match(/../g) ?? []).map((x) => parseInt(x, 16))));
const toHex = (b: Uint8Array) => '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const word = (hex: string, i: number) => Number(BigInt('0x' + hex.slice(2 + i * 64, 2 + (i + 1) * 64)));
/** Little-endian bit packing, as the circuit and the scorecard use it. */
const packBits = (v: number, n: number) => { const out = new Uint8Array(Math.max(1, Math.ceil(n / 8))); for (let i = 0; i < n; i++) if ((v >> i) & 1) out[i >> 3] |= 1 << (i & 7); return out; };
const unpack = (b: Uint8Array, n: number) => { let v = 0; for (let i = 0; i < n; i++) if ((b[i >> 3] >> (i & 7)) & 1) v |= 1 << i; return v; };

/** Every (state, input) pair for the given pin counts, state major. */
export function allCases(nIn: number, nState: number): Case[] {
  const out: Case[] = [];
  for (let state = 0; state < 2 ** nState; state++) for (let inputs = 0; inputs < 2 ** nIn; inputs++) out.push({ state, inputs });
  return out;
}

export const stepCall = (id: number, c: Case, nIn: number, nState: number) =>
  enc('step(uint256,bytes,bytes)', ['uint256', 'bytes', 'bytes'], [BigInt(id), toHex(packBits(c.state, nState)), toHex(packBits(c.inputs, nIn))]);

/** step() returns (bytes newState, bytes outputs). */
export function decodeStep(ret: string, nOut: number, nState: number): { out: number; next: number } {
  const [ns, out] = (dec(['bytes', 'bytes'], ret) as Array<string | Uint8Array>).map(hexToBytes);
  return { out: unpack(out, nOut), next: unpack(ns, nState) };
}

/** The local simulator's answer for one case (the same netlist the page decoded from the tapeout transaction). */
export function localCase(els: El[], c: Case, pins: { nIn: number; nOut: number; nState: number }) {
  const inputs = Array.from({ length: pins.nIn }, (_, i) => (c.inputs >> i) & 1);
  const st = Array.from({ length: pins.nState }, (_, i) => (c.state >> i) & 1);
  const [ns, out] = simulate(els, pins.nIn, pins.nOut, inputs, st);
  return { out: out.reduce((v, b, i) => v | (b << i), 0), next: ns.reduce((v, b, i) => v | (b << i), 0) };
}

export function compare(els: El[], cases: Case[], chain: Array<{ out: number; next: number }>, pins: { nIn: number; nOut: number; nState: number }): CaseResult[] {
  return cases.map((c, i) => {
    const l = localCase(els, c, pins), r = chain[i];
    return { ...c, chainOut: r.out, chainNext: r.next, localOut: l.out, localNext: l.next, match: r.out === l.out && r.next === l.next };
  });
}

type Post = (url: string, body: unknown, ms: number) => Promise<any>;
const post: Post = async (url, body, ms) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
};

/**
 * Runs every case on chain. `post` is injectable for tests. Tries each RPC in turn (each request capped at `capMs`).
 */
export const isCanonicalMulticall = (code: string) => code.length > 2 && toHex(keccak_256(hexToBytes(code))) === MULTICALL3_CODEHASH;

export async function proveAll(o: { rpcs: string[]; circuits: string; circuitId: number; els: El[]; capMs?: number; post?: Post; now?: () => number; trustCode?: (code: string) => boolean }): Promise<ProofResult> {
  const send = o.post ?? post, cap = o.capMs ?? 12_000, now = o.now ?? (() => performance.now());
  let last: unknown = null;
  for (const rpc of o.rpcs) {
    try {
      const t0 = now();
      const one = async (method: string, params: unknown[]) => { const j = await send(rpc, { jsonrpc: '2.0', id: 1, method, params }, cap); if (typeof j?.result !== 'string') throw new Error(j?.error?.message ?? `${method} failed`); return j.result as string; };
      const block = Number(BigInt(await one('eth_blockNumber', [])));
      const tag = '0x' + block.toString(16);
      const info = await one('eth_call', [{ to: o.circuits, data: enc('circuitInfo(uint256)', ['uint256'], [BigInt(o.circuitId)]) }, tag]);
      const pins = { nIn: word(info, 0), nOut: word(info, 1), nState: word(info, 2) };
      if (!pins.nIn || !pins.nOut || pins.nIn + pins.nState > 12) throw new Error(`unexpected pin counts ${JSON.stringify(pins)}`);
      const cases = allCases(pins.nIn, pins.nState);
      const calls = cases.map((c) => stepCall(o.circuitId, c, pins.nIn, pins.nState));
      let raw: string[] | null = null, via: ProofResult['via'] = 'multicall3';
      // Multicall3 only if its code on this chain hashes to the canonical code hash.
      const code = await one('eth_getCode', [MULTICALL3, tag]).catch(() => '0x');
      if ((o.trustCode ?? isCanonicalMulticall)(code)) {
        const reply = await one('eth_call', [{ to: MULTICALL3, data: encodeAggregate3(calls.map((data) => ({ to: o.circuits, data }))) }, tag]);
        const items = decodeAggregate3(reply, calls.length) as Array<{ ok: boolean; data: string }>;
        if (items.every((x) => x.ok)) raw = items.map((x) => x.data);
      }
      if (!raw) {
        via = 'json-rpc batch';
        const batch = await send(rpc, calls.map((data, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_call', params: [{ to: o.circuits, data }, tag] })), cap).catch(() => null);
        if (Array.isArray(batch) && batch.length === calls.length && batch.every((x) => typeof x?.result === 'string')) raw = [...batch].sort((a, b) => a.id - b.id).map((x) => x.result);
      }
      if (!raw) { via = 'one by one'; raw = []; for (const data of calls) raw.push(await one('eth_call', [{ to: o.circuits, data }, tag])); }
      const chain = raw.map((r) => decodeStep(r, pins.nOut, pins.nState));
      return { block, ms: Math.round(now() - t0), via, rpc, pins, results: compare(o.els, cases, chain, pins) };
    } catch (e) { last = e; }
  }
  throw new Error(`no RPC answered (${String((last as Error)?.message ?? last).slice(0, 100)})`);
}

/** "H", "D", "X" for the one-hot outputs healthy, degraded, down; "?" for anything else. */
export const outLetter = (out: number) => (out === 1 ? 'H' : out === 2 ? 'D' : out === 4 ? 'X' : '?');
