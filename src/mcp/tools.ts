// The four read-only tools of the Gris MCP server. Each is a thin wrapper over the engine the dashboard and CLI use,
// and returns the same results the dashboard shows. No tool signs, holds a key, uses a wallet, writes anything,
// repairs or subscribes: those owner actions only ever happen in the owner's own wallet, on the dashboard.
//
// Everything that comes back from a node or an RPC is untrusted data: every request has a time limit, every response
// a size cap, every string from chain is cleaned and shortened, and the whole tool has a time limit too.
import { readFileSync } from 'node:fs';
import { checkInput, type CheckResult } from '../engine/index.ts';
import { fileVerdict, stateText } from '../engine/checks.ts';
import { httpRpc, XLAYER_RPC, type Rpc } from '../engine/chain.ts';
import { networkMap } from '../engine/network.ts';
import { scorecardInfo, historyOf, standingOf } from '../web/readers.ts';

export const LIMITS = { requestMs: 20_000, toolMs: 90_000, nodeBytes: 2 * 1024 * 1024, rpcBytes: 4 * 1024 * 1024, outputChars: 60_000 } as const;
export const NODES: Array<{ host: string; operatorId: string }> = [
  { host: 'relay1.taperelay.com', operatorId: '1' }, { host: 'relay2.taperelay.com', operatorId: '6' }, { host: 'relay3.taperelay.com', operatorId: '7' },
  { host: 'relay4.taperelay.com', operatorId: '8' }, { host: 'relay5.taperelay.com', operatorId: '9' },
];
const ROOT = new URL('../../', import.meta.url);
export const defaultScorecard = (): string | null => {
  try { return JSON.parse(readFileSync(new URL('web/config.json', ROOT), 'utf8')).scorecard ?? null; } catch { return null; }
};

/** A fetch that gives up after `ms` and refuses bodies larger than `maxBytes` (it reads at most that much). */
export function guardedFetch(base: typeof fetch, maxBytes: number, ms: number = LIMITS.requestMs): typeof fetch {
  return (async (input: any, init: any = {}) => {
    const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(ms)]) : AbortSignal.timeout(ms);
    const res = await base(input, { ...init, signal });
    const declared = Number(res.headers.get('content-length') ?? NaN);
    if (Number.isFinite(declared) && declared > maxBytes && (init.method ?? 'GET').toUpperCase() !== 'HEAD') throw Object.assign(new Error(`response too large (${declared} bytes)`), { code: 'too-large' });
    if (!res.body || (init.method ?? 'GET').toUpperCase() === 'HEAD') return res;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let n = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      n += value.length;
      if (n > maxBytes) { await reader.cancel(); throw Object.assign(new Error(`response too large (over ${maxBytes} bytes)`), { code: 'too-large' }); }
      parts.push(value);
    }
    const body = new Uint8Array(n);
    let o = 0; for (const p of parts) { body.set(p, o); o += p.length; }
    return new Response(body, { status: res.status, statusText: res.statusText, headers: res.headers });
  }) as typeof fetch;
}

/** Plain text from a chain or node string: no control characters, at most `max` characters. */
export const clean = (s: unknown, max = 80): string | null => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/g, '').slice(0, max) : null);

export async function withLimit<T>(p: Promise<T>, ms: number = LIMITS.toolMs): Promise<T> {
  let t: NodeJS.Timeout;
  return Promise.race([p, new Promise<T>((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error(`took longer than ${ms / 1000} s`), { code: 'timeout' })), ms); })]).finally(() => clearTimeout(t));
}

export type Deps = { fetch: typeof fetch; rpc: Rpc; now: () => number; scorecard: () => string | null; networkSnapshot: () => any; servers?: string[] };   // servers: tests only
export function liveDeps(): Deps {
  const f = guardedFetch(fetch, LIMITS.nodeBytes);
  return {
    fetch: f,
    rpc: httpRpc(XLAYER_RPC, guardedFetch(fetch, LIMITS.rpcBytes)),
    now: () => Math.floor(Date.now() / 1000),
    scorecard: defaultScorecard,
    networkSnapshot: () => JSON.parse(readFileSync(new URL('data/network-map.json', ROOT), 'utf8')),
  };
}

// ---------- 1. check_link ----------

/** Everything about the input is dropped from the result: a share link carries its file key after #k=. */
export async function checkLink(input: string, d: Deps, opts: { app?: string } = {}) {
  const raw = String(input ?? '').trim().slice(0, 2048);
  const at = /^([0-9a-f]{64})@([0-9]+\.[0-9]+(?:\.[0-9]+)?(?:\.tape)?)$/i.exec(raw);
  const r: CheckResult = await checkInput(at ? at[1] : raw, { fetch: d.fetch, rpc: d.rpc, now: d.now(), circuit: at ? at[2] : opts.app, sampleSize: 4, ...(d.servers ? { servers: d.servers } : {}) });
  if (r.input.kind === 'invalid') return { ok: false, error: clean(r.summary, 300) };
  const now = d.now();
  const out = {
    ok: true,
    app: r.circuit?.replace(/\.tape$/, '') ?? null,
    files: r.files.map((f) => ({
      name: clean(f.file.name, 120),
      kind: f.file.kind,
      sizeBytes: f.file.size,
      objects: new Set(f.file.objects.map((o) => o.hash)).size,
      verdict: fileVerdict(f),
      healthyCopies: f.healthyCopies,
      expectedCopies: f.expectedCopies,
      summary: clean(f.summary, 400),
      coverage: f.perNode.filter((n) => n.expected).map((n) => ({ node: n.host, state: n.state, meaning: stateText(n.state), objectsOk: n.objectsOk, objects: n.objects })),
      fullyHashedThisRound: f.sampled.length,
    })),
    countdowns: r.nodes.map((n) => ({
      node: n.host,
      reachable: n.reachable,
      packageExpiry: n.paid ? { at: new Date(n.paid.nextExpiry * 1000).toISOString().slice(0, 10), daysLeft: Math.ceil((n.paid.nextExpiry - now) / 86400) } : null,
      note: n.paid ? null : 'free space only, which does not expire',
      rules: { unreferencedBytesDeletedAfterDays: n.retention.afterLastReferenceDays, overQuotaDeletedAfterDays: n.retention.afterOverQuotaDays, notOkDeletedAfterDays: n.retention.afterNotOkDays },
    })),
    ownerOnly: 'Whether each block is still recorded (not just served) needs the owner\'s signature, and so do repair and alerts. This tool cannot do them; the owner does them in their own wallet on the Gris dashboard.',
    notes: r.notes.map((x) => clean(x, 300)),
  };
  return redactKey(out, raw);
}

/** Belt and braces: the result never contains the share link's key, whatever a field holds. */
export function redactKey<T>(out: T, raw: string): T {
  const key = /#k=([A-Za-z0-9_-]+)/.exec(raw)?.[1];
  const text = JSON.stringify(out);
  if (key && (text.includes(key) || text.includes('#k='))) return JSON.parse(text.split(key).join('[key removed]').replace(/#k=[A-Za-z0-9_-]+/g, '#k=[key removed]'));
  return out;
}

// ---------- 2. node_scorecards ----------

const VERDICT = ['healthy', 'degraded', 'down'];
export async function nodeScorecards(d: Deps, scorecardArg?: string) {
  const scorecard = scorecardArg ?? d.scorecard();
  if (!scorecard || !/^0x[0-9a-fA-F]{40}$/.test(scorecard)) return { ok: false, error: 'no scorecard address configured' };
  const info = await scorecardInfo(d.rpc, scorecard);
  const window = Math.min(24, Math.max(1, info.lastEpoch));
  const nodes = [];
  for (const n of NODES) {
    const h = info.lastEpoch ? await historyOf(d.rpc, scorecard, n.operatorId, info.lastEpoch, window) : [];
    const written = h.filter((x) => x.epoch);
    const last = written.at(-1) ?? null;
    nodes.push({
      node: n.host,
      grade: last ? VERDICT[last.verdict] ?? 'unknown' : 'no record',
      lastRecordEpoch: last?.epoch ?? null,
      healthyRoundsInLast24: written.length ? `${written.filter((x) => x.verdict === 0).length} of ${written.length}` : null,
      latencyMs: last?.latencyMs ?? null,
      objectsOk: last ? `${last.objectsOk}/${last.objectsChecked}` : null,
    });
  }
  return {
    ok: true,
    scorecard,
    chain: 'X Layer mainnet (196)',
    lastEpoch: info.lastEpoch,
    lastEpochUtc: info.lastEpoch ? new Date(info.lastEpoch * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ') : null,
    recordsWritten: info.batches,
    gradedBy: { circuitsContract: info.verdictCircuits, circuitId: info.verdictCircuitId, how: 'The scorecard contract runs this TapeOut circuit\'s step() on chain for every node every epoch; anyone can rerun it and get the same grade.' },
    watcher: info.watcher,
    nodes,
  };
}

// ---------- 3. network_coverage ----------

export async function networkCoverage(d: Deps, live = false) {
  const m = live ? await networkMap(d.rpc) : d.networkSnapshot();
  const apps = (m.taperelay ?? []).slice(0, 500).map((c: any) => ({
    app: clean(c.circuit, 40), name: clean(c.title, 80), nodes: (c.nodes ?? []).slice(0, 16).map((n: unknown) => clean(n, 80)), nodeCount: (c.nodes ?? []).length,
  }));
  const single = apps.filter((a: any) => a.nodeCount === 1);
  return {
    ok: true,
    readAt: clean(m.at, 40),
    source: live ? 'read from X Layer now' : 'the snapshot the dashboard shows (data/network-map.json); pass live: true to read the chain now',
    apps: apps.length,
    singleNodeApps: single,
    byNodeCount: apps.reduce((acc: Record<string, number>, a: any) => { acc[a.nodeCount] = (acc[a.nodeCount] ?? 0) + 1; return acc; }, {}),
    appList: apps,
  };
}

// ---------- 4. cutoff_status ----------

export async function cutoffStatus(d: Deps) {
  const now = d.now();
  const nodes = [];
  for (const n of NODES) {
    const s = await standingOf(d.rpc, n.operatorId);
    nodes.push({
      node: n.host, operatorId: n.operatorId, status: clean(s.status, 20), inGoodStanding: s.inGoodStanding,
      cutoffProposed: s.cutoff.open,
      ...(s.cutoff.open ? { proposedAt: new Date(s.cutoff.proposedAt * 1000).toISOString(), executableAt: new Date(s.cutoff.executableAt * 1000).toISOString(), daysUntilExecutable: Math.max(0, Math.ceil((s.cutoff.executableAt - now) / 86400)) } : {}),
    });
  }
  const open = nodes.filter((n) => n.cutoffProposed);
  return {
    ok: true,
    registry: 'TapeRelay registry on X Layer mainnet (read without a key)',
    summary: open.length ? `A cutoff is proposed for ${open.map((n) => n.node).join(', ')}.` : 'No cutoff proposed on any node. A proposal gives 3 days of warning before a node can be pushed out.',
    nodes,
  };
}
