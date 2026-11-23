// Keyless cutoff watch: the TapeRelay registry emits these when its arbiter proposes, executes or cancels a
// forced cutoff (topics found on a local fork in Phase 2). A proposal can be executed 3 days later.
import { CONTRACTS, type Rpc } from '../engine/chain.ts';

export const CUTOFF_TOPICS = {
  proposed: '0xcefdf73d31c70d7c3a7dae80e74e9b97540d5f47760db2f842412c8b56d1b2a3',
  executed: '0x924e72092bee223806d810bc56e73200bb89ee2331d97bd81da8d41df72104ee',
  cancelled: '0xb1f49a15240363ee016b7dc147eeff446ecda00ff110738d9aa37b38d7defea0',
} as const;
export const CUTOFF_DELAY_SECONDS = 3 * 86400;
/** getCutoff(uint64) returns (proposedAt, executableAt, open, evidence). */
const GET_CUTOFF = '0xab446c07';
export type CutoffKind = keyof typeof CUTOFF_TOPICS;
export type CutoffEvent = { kind: CutoffKind; operatorId: string | null; block: number; tx: string; at: number | null; executableAt: number | null; evidence: string | null };

const KIND_OF = Object.fromEntries(Object.entries(CUTOFF_TOPICS).map(([k, t]) => [t, k as CutoffKind]));

/** Turns raw logs into cutoff events. The operator id is the first indexed topic when present. */
export function decodeCutoffLogs(logs: any[], blockTimes: Record<number, number> = {}): CutoffEvent[] {
  const out: CutoffEvent[] = [];
  for (const l of logs) {
    const kind = KIND_OF[String(l.topics?.[0] ?? '').toLowerCase()];
    if (!kind) continue;
    const t1 = l.topics?.[1];
    const block = parseInt(l.blockNumber, 16);
    // A proposal's data is (bytes32 evidence, uint256 proposedAt), as seen on the fork. pollCutoffs replaces the
    // executableAt estimate below with the exact value from getCutoff().
    const data = String(l.data ?? '0x').slice(2);
    const evidence = kind === 'proposed' && data.length >= 64 ? '0x' + data.slice(0, 64) : null;
    const proposedAt = kind === 'proposed' && data.length >= 128 ? Number(BigInt('0x' + data.slice(64, 128))) : null;
    const executableAt = proposedAt !== null ? proposedAt + CUTOFF_DELAY_SECONDS : null;
    out.push({ kind, operatorId: t1 ? BigInt(t1).toString() : null, block, tx: l.transactionHash, at: blockTimes[block] ?? null, executableAt, evidence });
  }
  return out;
}

export function cutoffMessage(e: CutoffEvent, hostOfOperator: (id: string) => string | null): string {
  const who = e.operatorId ? `operator ${e.operatorId}${hostOfOperator(e.operatorId) ? ` (${hostOfOperator(e.operatorId)})` : ''}` : 'an operator';
  const when = (s: number) => new Date(s * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  if (e.kind === 'proposed') return `A forced cutoff was proposed on ${who}. The TapeRelay arbiter can execute it from ${e.executableAt ? when(e.executableAt) : e.at ? when(e.at + CUTOFF_DELAY_SECONDS) : '3 days after the proposal'}. Files on that node need other copies before then. Tx ${e.tx}`;
  if (e.kind === 'executed') return `The forced cutoff on ${who} was executed: the node is leaving TapeRelay now. Check your files on its other nodes. Tx ${e.tx}`;
  return `The forced cutoff on ${who} was cancelled. Tx ${e.tx}`;
}

/** Reads registry logs from `fromBlock` to the head in 100-block windows (the public RPC limit). */
export async function pollCutoffs(rpc: Rpc, fromBlock: number, maxWindows = 50): Promise<{ events: CutoffEvent[]; nextBlock: number }> {
  const head = parseInt((await rpc('eth_blockNumber', [])).result, 16);
  const logs: any[] = [];
  let b = fromBlock, windows = 0;
  while (b <= head && windows < maxWindows) {
    const to = Math.min(b + 99, head);
    const r = await rpc('eth_getLogs', [{ address: CONTRACTS.registry, fromBlock: '0x' + b.toString(16), toBlock: '0x' + to.toString(16), topics: [Object.values(CUTOFF_TOPICS)] }]);
    if (!Array.isArray(r.result)) break;
    logs.push(...r.result);
    b = to + 1; windows++;
  }
  const times: Record<number, number> = {};
  for (const n of new Set(logs.map((l) => parseInt(l.blockNumber, 16)))) times[n] = parseInt((await rpc('eth_getBlockByNumber', ['0x' + n.toString(16), false])).result.timestamp, 16);
  const events = decodeCutoffLogs(logs, times);
  for (const e of events) {
    if (e.kind !== 'proposed' || !e.operatorId) continue;
    const r = await rpc('eth_call', [{ to: CONTRACTS.registry, data: GET_CUTOFF + BigInt(e.operatorId).toString(16).padStart(64, '0') }, 'latest']);
    if (typeof r.result === 'string' && r.result.length >= 130) e.executableAt = Number(BigInt('0x' + r.result.slice(66, 130)));
  }
  return { events, nextBlock: b };
}
