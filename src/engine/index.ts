// Gris checks engine: one entry point shared by the CLI (and later the watcher and the dashboard).
import { checkFile, overallSummary, type CheckOptions } from './checks.ts';
import { packageExpiry, retentionOf, soonest, type Countdown } from './countdown.ts';
import { parseInput, type Input } from './inputs.ts';
import { fromManifest, fromShareLink, nodesOf, type Deps } from './node-deps.ts';
import { hostsOf, nodeInfo, type Fetch } from './http.ts';
import { httpRpc, paidSpace, type Rpc } from './chain.ts';
import { bitsFor, verdictStep, type Bits, type Verdict } from './verdict.ts';
import type { FileReport, Retention, Server } from './types.ts';

export * from './types.ts';
export { parseInput } from './inputs.ts';
export { classify, rotatingSample, rollUp, overallSummary, stateText, worst, SEVERITY } from './checks.ts';
export * from './countdown.ts';
export { verdictStep, bitsFor, VERDICT_NETLIST_HEX } from './verdict.ts';
export { networkMap, summarise, nodesFromDiscovery } from './network.ts';
export { fixedRecordSource, signedRecordSource, type RecordSource } from './listing.ts';

export type NodeReport = {
  host: string;
  reachable: boolean;
  infoMs: number;
  operatorId: string | null;
  retention: Retention;
  freeBytes: number | null;
  paid: { paidBytes: number; nextExpiry: number } | null;
  countdowns: Countdown[];
  bits: Bits | null;
  verdict: Verdict | null;
  state: number;
};

export type CheckResult = {
  input: Input;
  circuit: string | null;
  servers: Server[];
  nodes: NodeReport[];
  files: FileReport[];
  summary: string;
  notes: string[];
};

export type EngineOptions = CheckOptions & {
  fetch?: Fetch;
  rpc?: Rpc;
  deps?: Deps;
  circuit?: string;           // for a manifest hash: whose nodes to use
  servers?: Server[];         // or the nodes directly
  now?: number;               // Unix seconds
  previousState?: Record<string, number>; // failure counts from the last round, per host
};

const FILES_NEED = 'Files are not listed on chain. To check files, paste a share link, a public manifest hash, or connect as the owner to sign a full listing.';
const NO_RECORDS = 'Record checks need the owner\'s signature, so "recorded" was not checked in this run (it counts as passing in the verdict).';

export async function checkInput(raw: string, o: EngineOptions = {}): Promise<CheckResult> {
  const input = parseInput(raw);
  const f = o.fetch ?? fetch;
  const deps: Deps = { fetch: f, ...(o.deps ?? {}) };
  const rpc = o.rpc ?? httpRpc();
  const now = o.now ?? Math.floor(Date.now() / 1000);
  const notes: string[] = [];
  if (input.kind === 'invalid') return { input, circuit: null, servers: [], nodes: [], files: [], summary: input.reason, notes };

  let circuit: string | null = null, servers: Server[] = [];
  const files: FileReport[] = [];
  if (input.kind === 'circuit') {
    circuit = input.circuit;
    servers = await nodesOf(circuit, deps);
    notes.push(FILES_NEED);
  } else if (input.kind === 'share-link') {
    const file = await fromShareLink(input.link, deps, o.servers);
    circuit = file.circuit; servers = file.servers;
    files.push(await checkFile(file, { ...o, fetch: f }));
  } else {
    circuit = o.circuit ?? null;
    servers = o.servers ?? (circuit ? await nodesOf(circuit, deps) : []);
    if (!servers.length) return { input, circuit, servers, nodes: [], files: [], summary: 'A manifest hash needs the nodes to look on: give the circuit (--circuit 1.2.0) or the nodes (--nodes relay1.taperelay.com,...).', notes };
    files.push(await checkFile(await fromManifest(input.hash, servers, circuit, deps), { ...o, fetch: f }));
  }
  if (files.length && !o.records) notes.push(NO_RECORDS);

  const nodes: NodeReport[] = [];
  for (const host of hostsOf(servers)) {
    const ni = await nodeInfo(f, host);
    const pay = Array.isArray(ni.info?.pricing?.payments) ? ni.info.pricing.payments.find((p: any) => p?.chain === 'eip155:196') : null;
    const operatorId = pay?.operator ? String(pay.operator) : null;
    const retention = retentionOf(ni.info);
    const paid = operatorId && circuit ? await paidSpace(rpc, operatorId, circuit).catch(() => null) : null;
    const countdowns = soonest([paid ? packageExpiry(paid.nextExpiry, now) : null]);
    const bits = files.length ? bitsFor(host, files, ni.ok) : null;
    const prev = o.previousState?.[host] ?? 0;
    const v = bits ? verdictStep(bits, prev) : null;
    nodes.push({ host, reachable: ni.ok, infoMs: ni.ms, operatorId, retention, freeBytes: Number(ni.info?.quota?.storageBytes ?? NaN) || null, paid, countdowns, bits, verdict: v?.verdict ?? null, state: v?.state ?? prev });
  }
  if (circuit) notes.push('Usage against quota needs the owner\'s signature; package expiry above is read from the payment contract without a key.');
  const summary = files.length ? overallSummary(files) : `${circuit?.replace(/\.tape$/, "")} uses ${hostsOf(servers).length} nodes: ${hostsOf(servers).join(', ')}.`;
  return { input, circuit, servers, nodes, files, summary, notes };
}
