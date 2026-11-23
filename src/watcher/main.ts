// The Gris watcher: every epoch it runs the keyless checks on the watched files and all five official nodes,
// grades each node with the verdict netlist, and writes one batch to the scorecard. Between epochs it watches the
// TapeRelay registry for forced cutoffs. It holds no user keys.
//
//   gris-watcher --dry-run [--once] [--fork-rpc http://127.0.0.1:8545]   (default: dry run, never mainnet)
//   gris-watcher --mainnet                                                (needs WATCHER_PRIVATE_KEY and
//                                                                          GRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes)
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { checkFile } from '../engine/checks.ts';
import { parseInput } from '../engine/inputs.ts';
import { fromManifest, fromShareLink, nodesOf } from '../engine/node-deps.ts';
import { nodeInfo } from '../engine/http.ts';
import { httpRpc, XLAYER_RPC } from '../engine/chain.ts';
import { relaySinkFromEnv } from './relay-alerts.ts';
import type { FileReport } from '../engine/types.ts';
import { buildBatch, epochOf, evidenceOf, gapsBetween, type NodeObservation } from './epoch.ts';
import { pollCutoffs, cutoffMessage } from './cutoff.ts';
import { diffAlerts, telegramSink, type Alert } from './alerts.ts';
import { appendLog, chainStateOf, mainnetPreflight, saveEvidence, writeToFork, writeToMainnet, type WriteResult } from './writer.ts';

export const OFFICIAL_NODES = [1, 2, 3, 4, 5].map((i) => `relay${i}.taperelay.com`);

type State = { lastEpoch: number | null; nodeState: Record<string, number>; verdicts: Record<string, string>; copies: Record<string, number>; cutoffBlock: number | null; lastRunAt: string | null; lastError: string | null };
const EMPTY: State = { lastEpoch: null, nodeState: {}, verdicts: {}, copies: {}, cutoffBlock: null, lastRunAt: null, lastError: null };

export type WatcherConfig = {
  mode: 'dry-run' | 'mainnet';
  once: boolean;
  epochSeconds: number;
  dataDir: string;
  targetsFile: string;
  forkRpc: string | null;
  mainnetRpc: string;
  scorecard: string | null;
  watcherAddress: string | null;
  healthPort: number | null;
  sampleSize: number;
};

export function configFrom(argv: string[], env: NodeJS.ProcessEnv): WatcherConfig {
  const flag = (f: string) => argv.includes(f);
  const val = (f: string) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
  const mode = flag('--mainnet') ? 'mainnet' : 'dry-run';
  return {
    mode,
    once: flag('--once'),
    epochSeconds: Number(val('--epoch-seconds') ?? env.GRIS_EPOCH_SECONDS ?? 3600),
    dataDir: val('--data') ?? env.GRIS_DATA_DIR ?? 'data/watcher',
    targetsFile: val('--targets') ?? env.GRIS_TARGETS ?? 'config/targets.json',
    forkRpc: val('--fork-rpc') ?? env.GRIS_FORK_RPC ?? null,
    mainnetRpc: env.XLAYER_RPC ?? XLAYER_RPC,
    scorecard: val('--scorecard') ?? env.GRIS_SCORECARD ?? null,
    watcherAddress: val('--watcher') ?? env.GRIS_WATCHER_ADDRESS ?? null,
    healthPort: val('--health-port') ? Number(val('--health-port')) : env.GRIS_HEALTH_PORT ? Number(env.GRIS_HEALTH_PORT) : null,
    sampleSize: Number(val('--sample') ?? env.GRIS_SAMPLE ?? 4),
  };
}

const log = (...a: unknown[]) => console.log(new Date().toISOString(), ...a);

export class Watcher {
  state: State;
  statePath: string;
  logPath: string;
  sinks: Array<(a: Alert) => Promise<void>>;
  constructor(public cfg: WatcherConfig, public env: NodeJS.ProcessEnv = process.env) {
    mkdirSync(cfg.dataDir, { recursive: true });
    this.statePath = join(cfg.dataDir, 'state.json');
    this.logPath = join(cfg.dataDir, cfg.mode === 'mainnet' ? 'epochs.jsonl' : 'epochs-dry-run.jsonl');
    this.state = existsSync(this.statePath) ? { ...EMPTY, ...JSON.parse(readFileSync(this.statePath, 'utf8')) } : { ...EMPTY };
    const tg = telegramSink(env);
    // Circuit-message alerts to subscribed owners: only when SIGNED_FEATURES is on and Gris's keys are in the env file.
    this.relay = relaySinkFromEnv(env, httpRpc(cfg.mainnetRpc), (line) => log(line));
    this.sinks = [async (a) => appendLog(join(cfg.dataDir, 'alerts.jsonl'), a), ...(tg ? [tg] : []), ...(this.relay ? [this.relay] : [])];
  }
  relay: ReturnType<typeof relaySinkFromEnv>;
  save() { writeFileSync(this.statePath, JSON.stringify(this.state, null, 2) + '\n'); }
  async alert(kind: string, text: string) {
    const a = { at: new Date().toISOString(), kind, text };
    log(`ALERT ${kind}: ${text}`);
    for (const s of this.sinks) await s(a);
  }

  targets(): Array<{ label: string; input: string; circuit?: string }> {
    return JSON.parse(readFileSync(this.cfg.targetsFile, 'utf8')).targets ?? [];
  }

  async runEpoch(epoch: number): Promise<{ write: WriteResult; reports: FileReport[] }> {
    const startedAt = new Date().toISOString();
    if (this.relay) { try { log(`${await this.relay.refresh()} subscribed owner(s)`); } catch (e) { log(`reading subscriptions failed: ${(e as { code?: string }).code ?? 'error'}`); } }
    // Gaps first, so the log says honestly which epochs were missed and why.
    const gap = gapsBetween(this.state.lastEpoch, epoch);
    if (gap) {
      appendLog(this.logPath, { type: 'gap', from: gap.from, to: gap.to, epochs: gap.to - gap.from + 1, note: 'the watcher did not run during these epochs; nothing was written for them', recordedAt: startedAt });
      await this.alert('gap', `The watcher missed ${gap.to - gap.from + 1} epoch(s) (${gap.from} to ${gap.to}). They stay empty on the scorecard.`);
    }
    // Nodes.
    const nodes: NodeObservation[] = [];
    for (const host of OFFICIAL_NODES) {
      const ni = await nodeInfo(fetch, host);
      const pay = Array.isArray(ni.info?.pricing?.payments) ? ni.info.pricing.payments.find((p: any) => p?.chain === 'eip155:196') : null;
      nodes.push({ host, operatorId: pay?.operator ? String(pay.operator) : this.knownOperator(host), reachable: ni.ok, infoMs: ni.ms });
    }
    // Files.
    const reports: FileReport[] = [];
    const fileErrors: Array<{ label: string; error: string }> = [];
    const labels: Record<string, string> = {};
    for (const t of this.targets()) {
      try {
        const inp = parseInput(t.input);
        const ref = inp.kind === 'share-link' ? await fromShareLink(inp.link)
          : inp.kind === 'manifest' && t.circuit ? await fromManifest(inp.hash, await nodesOf(t.circuit), t.circuit)
          : null;
        if (!ref) { fileErrors.push({ label: t.label, error: 'not a share link or a manifest with a circuit' }); continue; }
        const r = await checkFile(ref, { epoch, sampleSize: this.cfg.sampleSize, extraHosts: OFFICIAL_NODES });
        reports.push(r);
        labels[ref.id] = t.label;
      } catch (e) {
        fileErrors.push({ label: t.label, error: String((e as Error)?.message ?? e).slice(0, 200) });
      }
    }
    // Batch, graded locally with the netlist (the contract grades it again on chain with the taped-out circuit).
    const rows = buildBatch(nodes, reports, this.state.nodeState);
    const doc = {
      type: 'epoch', epoch, epochSeconds: this.cfg.epochSeconds, startedAt, finishedAt: new Date().toISOString(), mode: this.cfg.mode,
      nodes, files: reports.map((r) => ({ id: r.file.id, label: labels[r.file.id], name: r.file.name, objects: r.file.objects.length, healthyCopies: r.healthyCopies, expectedCopies: r.expectedCopies, perNode: r.perNode, sampled: r.sampled, summary: r.summary })),
      fileErrors,
      batch: rows.map((r) => ({ host: r.host, tested: r.tested, bits: r.bits, record: r.record, localVerdict: r.localVerdict, localState: r.localState })),
    };
    const ev = evidenceOf(doc);
    saveEvidence(join(this.cfg.dataDir, 'evidence'), epoch, ev.json);
    const records = rows.map((r) => r.record);
    let write: WriteResult = { mode: 'log-only', tx: null, gasUsed: null, status: 'not written (no fork RPC or scorecard given)' };
    if (records.length && this.cfg.scorecard) {
      if (this.cfg.mode === 'mainnet') write = await writeToMainnet(this.cfg.mainnetRpc, this.cfg.scorecard as `0x${string}`, { epoch, records, evidence: ev.sha256 }, this.env);
      else if (this.cfg.forkRpc && this.cfg.watcherAddress) write = await writeToFork(this.cfg.forkRpc, this.cfg.scorecard, this.cfg.watcherAddress, { epoch, records, evidence: ev.sha256 });
    }
    // Compare the chain's verdicts with mine.
    const chainCheck: Array<{ host: string; local: string; chain: number | null }> = [];
    if (write.status === 'ok' && this.cfg.scorecard) {
      const url = this.cfg.mode === 'mainnet' ? this.cfg.mainnetRpc : this.cfg.forkRpc!;
      for (const r of rows) chainCheck.push({ host: r.host, local: r.localVerdict, chain: (await chainStateOf(url, this.cfg.scorecard, r.record.node))?.verdict ?? null });
      const names = ['healthy', 'degraded', 'down'];
      const mismatch = chainCheck.filter((c) => c.chain !== null && names[c.chain] !== c.local);
      if (mismatch.length) await this.alert('mismatch', `The on-chain verdict differs from mine for ${mismatch.map((m) => m.host).join(', ')}.`);
    }
    appendLog(this.logPath, { ...doc, evidence: ev.sha256, write, chainCheck });

    // Alerts on changes, then remember this epoch.
    const now = { verdicts: Object.fromEntries(rows.map((r) => [r.host, r.localVerdict])), copies: Object.fromEntries(reports.map((r) => [r.file.id, r.healthyCopies])), labels };
    for (const a of diffAlerts(this.state.lastEpoch === null ? null : this.state, now)) await this.alert(a.kind, a.text);
    this.state.nodeState = Object.fromEntries(rows.map((r) => [r.host, r.localState]));
    this.state.verdicts = now.verdicts;
    this.state.copies = now.copies;
    this.state.lastEpoch = epoch;
    this.state.lastRunAt = new Date().toISOString();
    this.state.lastError = null;
    this.save();
    log(`epoch ${epoch}: ${rows.map((r) => `${r.host.split('.')[0]} ${r.localVerdict}`).join(', ')}; write ${write.mode} ${write.status}${write.gasUsed ? `, gas ${write.gasUsed}` : ''}`);
    return { write, reports };
  }

  knownOperator(host: string): string | null {
    return ({ 'relay1.taperelay.com': '1', 'relay2.taperelay.com': '6', 'relay3.taperelay.com': '7', 'relay4.taperelay.com': '8', 'relay5.taperelay.com': '9' } as Record<string, string>)[host] ?? null;
  }

  async pollCutoffs() {
    const rpc = httpRpc(this.cfg.mainnetRpc); // registry reads are always on real X Layer (read only)
    if (this.state.cutoffBlock === null) this.state.cutoffBlock = parseInt((await rpc('eth_blockNumber', [])).result, 16);
    const { events, nextBlock } = await pollCutoffs(rpc, this.state.cutoffBlock);
    this.state.cutoffBlock = nextBlock;
    const hostOf = (id: string) => OFFICIAL_NODES.find((h) => this.knownOperator(h) === id) ?? null;
    for (const e of events) await this.alert(`cutoff-${e.kind}`, cutoffMessage(e, hostOf));
    this.save();
  }

  health() {
    const age = this.state.lastRunAt ? (Date.now() - Date.parse(this.state.lastRunAt)) / 1000 : null;
    const ok = age !== null && age < this.cfg.epochSeconds * 2 + 600;
    return { ok, mode: this.cfg.mode, lastEpoch: this.state.lastEpoch, lastRunAt: this.state.lastRunAt, secondsSinceLastRun: age, lastError: this.state.lastError };
  }
}

export async function run(argv: string[], env: NodeJS.ProcessEnv = process.env) {
  const cfg = configFrom(argv, env);
  const w = new Watcher(cfg, env);
  log(`gris watcher starting in ${cfg.mode} mode, epoch ${cfg.epochSeconds} s, data in ${cfg.dataDir}`);
  if (cfg.mode === 'mainnet' && env.GRIS_I_UNDERSTAND_THIS_SPENDS_OKB !== 'yes') throw new Error('refusing to start in mainnet mode without GRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes');
  if (cfg.mode === 'mainnet') {
    const p = await mainnetPreflight(cfg.mainnetRpc, cfg.scorecard, env);
    log(`mainnet preflight ok: writing to scorecard ${cfg.scorecard} as watcher ${p.address}, balance ${p.balanceOkb} OKB`);
  }
  if (cfg.healthPort && !cfg.once) {
    createServer((req, res) => {
      const h = w.health();
      res.writeHead(req.url === '/health' ? (h.ok ? 200 : 503) : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(h) + '\n');
    }).listen(cfg.healthPort, '127.0.0.1');
    log(`health at http://127.0.0.1:${cfg.healthPort}/health`);
  }
  const tick = async () => {
    const epoch = epochOf(Math.floor(Date.now() / 1000), cfg.epochSeconds);
    if (w.state.lastEpoch === null || epoch > w.state.lastEpoch) {
      try { await w.runEpoch(epoch); } catch (e) { w.state.lastError = String((e as Error)?.message ?? e).slice(0, 300); w.save(); log(`epoch ${epoch} failed: ${w.state.lastError}`); }
    }
    try { await w.pollCutoffs(); } catch (e) { log(`cutoff poll failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
  };
  await tick();
  if (cfg.once) return w;
  setInterval(() => { void tick(); }, 60_000);
  return w;
}

if (process.argv[1]?.endsWith('watcher/main.ts') || process.env.GRIS_WATCHER_BIN === '1') {
  run(process.argv.slice(2)).catch((e) => { console.error(`gris watcher: ${String(e?.message ?? e)}`); process.exit(1); });
}
