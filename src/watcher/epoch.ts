// Pure pieces of one watcher epoch: which epoch it is, which epochs were missed, the batch for the scorecard,
// and the evidence hash. Kept pure so each rule has a unit test.
import { createHash } from 'node:crypto';
import { bitsFor, verdictStep, type Bits } from '../engine/verdict.ts';
import type { FileReport } from '../engine/types.ts';

export const epochOf = (nowSec: number, epochSeconds: number) => Math.floor(nowSec / epochSeconds);
export const epochStart = (epoch: number, epochSeconds: number) => epoch * epochSeconds;

/** Epochs missed between the last written epoch and this one (exclusive at both ends). */
export function gapsBetween(last: number | null, current: number): { from: number; to: number } | null {
  if (last === null || current - last <= 1) return null;
  return { from: last + 1, to: current - 1 };
}

export type NodeObservation = { host: string; operatorId: string | null; reachable: boolean; infoMs: number };

export type BatchRecord = { node: bigint; bits: number; objectsChecked: number; objectsOk: number; latencyMs: number };

export const packBits = (b: Bits) => (b.reachable ? 1 : 0) | (b.recorded ? 2 : 0) | (b.sizeMatch ? 4 : 0) | (b.hashMatch ? 8 : 0) | (b.latencyInBand ? 16 : 0);

/**
 * One record per node. Nodes that hold none of the watched files are graded on reachability and latency only;
 * their other bits pass (not tested), and objectsChecked = 0 says so in the record itself.
 */
export function buildBatch(nodes: NodeObservation[], reports: FileReport[], previous: Record<string, number>) {
  const rows = [] as Array<{ host: string; record: BatchRecord; bits: Bits; localState: number; localVerdict: string; tested: boolean }>;
  for (const n of nodes) {
    if (!n.operatorId) continue;
    const cells = reports.flatMap((r) => r.cells.filter((c) => c.host === n.host && r.perNode.find((p) => p.host === n.host)?.expected));
    const bits = cells.length ? bitsFor(n.host, reports, n.reachable) : { reachable: n.reachable, recorded: true, sizeMatch: true, hashMatch: true, latencyInBand: n.reachable && n.infoMs <= 3000 };
    const heads = cells.map((c) => c.head.ms).sort((a, b) => a - b);
    const latencyMs = heads.length ? heads[Math.floor(heads.length / 2)] : n.infoMs;
    const v = verdictStep(bits, previous[n.host] ?? 0);
    rows.push({ host: n.host, bits, tested: cells.length > 0, localState: v.state, localVerdict: v.verdict,
      record: { node: BigInt(n.operatorId), bits: packBits(bits), objectsChecked: cells.length, objectsOk: cells.filter((c) => c.state === 'ok').length, latencyMs: Math.min(latencyMs, 0xffffffff) } });
  }
  return rows;
}

/** The evidence for an epoch: SHA-256 of its canonical JSON (the full log the watcher publishes). */
export function evidenceOf(doc: unknown): { json: string; sha256: `0x${string}` } {
  const json = JSON.stringify(doc, (_, v) => (typeof v === 'bigint' ? v.toString() : v));
  return { json, sha256: `0x${createHash('sha256').update(json).digest('hex')}` };
}
