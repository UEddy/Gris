// The health rule, as the exact TapeOut netlist that will be taped out (Phase 1 item 10), run locally with the
// same step() semantics I matched against the chain 16 of 16 times. The engine and the on-chain circuit therefore
// give the same verdict from the same bits.
import { Builder, decode, step, pack, hex, type El } from './netlist.ts';
import type { FileReport } from './types.ts';

export type Bits = { reachable: boolean; recorded: boolean; sizeMatch: boolean; hashMatch: boolean; latencyInBand: boolean };
export type Verdict = 'healthy' | 'degraded' | 'down';

export function buildVerdictCircuit() {
  const b = new Builder(5);
  const q0 = b.latch(), q1 = b.latch();
  const [r, c, s, h, l] = [0, 1, 2, 3, 4].map((i) => b.input(i));
  const a3 = b.and(b.and(b.and(r, c), s), h);
  const fail = b.nand(a3, l);
  const n0 = b.and(fail, b.nand(q0, b.not(q1)));
  const n1 = b.and(fail, b.or(q0, q1));
  b.setD(q0, n0); b.setD(q1, n1);
  const m = b.nand(n1, n0), p = b.nand(n1, m), q = b.nand(n0, m);
  const hh = b.nand(b.not(n1), b.not(n0));
  b.not(hh); b.nand(p, q); b.nand(m, m);
  return { netlist: b.bytes(), nIn: 5, nOut: 3 };
}

const CIRCUIT = buildVerdictCircuit();
const ELS: El[] = decode(CIRCUIT.netlist, CIRCUIT.nIn);
export const VERDICT_NETLIST_HEX = hex(CIRCUIT.netlist);

/** One round. `state` is the 2-bit failure count carried between rounds (0 to 3). */
export function verdictStep(bits: Bits, state: number): { verdict: Verdict; state: number; inputsHex: string; stateHex: string } {
  const inputs = [bits.reachable, bits.recorded, bits.sizeMatch, bits.hashMatch, bits.latencyInBand].map(Number);
  const st = [state & 1, (state >> 1) & 1];
  const [ns, out] = step(ELS, CIRCUIT.nIn, CIRCUIT.nOut, inputs, st);
  const verdict: Verdict = out[0] ? 'healthy' : out[1] ? 'degraded' : 'down';
  return { verdict, state: ns[0] | (ns[1] << 1), inputsHex: hex(pack(inputs)), stateHex: hex(pack(st)) };
}

export const LATENCY_BAND_MS = 3000;

/**
 * The five check bits for one node in one round, from the file reports. `recorded` is true when no owner listing
 * was given (the keyless watcher cannot check records), and the report says so.
 */
export function bitsFor(host: string, reports: FileReport[], infoReachable: boolean, latencyBandMs = LATENCY_BAND_MS): Bits {
  const cells = reports.flatMap((r) => r.cells.filter((c) => c.host === host && r.perNode.find((n) => n.host === host)?.expected));
  const heads = cells.map((c) => c.head.ms).sort((a, b) => a - b);
  const median = heads.length ? heads[Math.floor(heads.length / 2)] : 0;
  return {
    reachable: infoReachable && cells.every((c) => c.state !== 'unreachable'),
    recorded: cells.every((c) => c.recorded !== false && c.state !== 'recorded-unreadable'),
    sizeMatch: cells.every((c) => c.state !== 'size-mismatch' && c.state !== 'missing' && c.state !== 'taken-down'),
    hashMatch: cells.every((c) => c.state !== 'hash-mismatch' && c.state !== 'unreadable'),
    latencyInBand: median <= latencyBandMs,
  };
}
