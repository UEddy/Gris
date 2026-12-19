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
import { relaySinkFromEnv, subscribedRefs, checkSubscribed, MAX_SUBSCRIBED_OBJECTS } from './relay-alerts.ts';
import { ownRecordSource, recordAlerts } from './records.ts';
import { normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { LOW_BALANCE_OKB, localParts, lowBalance, okb, summaryDue, summaryText, writeOk } from './selfcheck.ts';
import { privateKeyToAccount } from 'viem/accounts';
import type { FileReport } from '../engine/types.ts';
import { buildBatch, epochOf, evidenceOf, gapsBetween, type NodeObservation } from './epoch.ts';
import { pollCutoffs, cutoffMessage } from './cutoff.ts';
import { telegramSink, telegramStatus, type Alert, clip } from './alerts.ts';
import { quietEpoch, digestLines, resetDigest, type QuietState } from './quiet.ts';
import { telegramLinks, ownersFor, unlinkHandler, BOT_USERNAME, type TelegramLinks } from './telegram-links.ts';
import { watchLedger, DEFAULT_MAX_FILES, type WatchLedger, type LedgerDeps } from './ledger.ts';
import { paymentsFromEnv, tokenCheck } from './payments.ts';
import { appendLog, chainStateOf, mainnetPreflight, saveEvidence, writeToFork, writeToMainnet, type WriteResult } from './writer.ts';

export const OFFICIAL_NODES = [1, 2, 3, 4, 5].map((i) => `relay${i}.taperelay.com`);

type State = {
  lastEpoch: number | null; nodeState: Record<string, number>; verdicts: Record<string, string>; copies: Record<string, number>; cutoffBlock: number | null; lastRunAt: string | null; lastError: string | null;
  // Self-alerts (selfcheck.ts)
  firstEpoch: number | null; firstWriteAt: string | null; failAlertedEpoch: number | null; lowBalanceAlerted: boolean; lastSummaryDay: string | null;
  unrecorded: Record<string, number>;   // "<file>|<host>" -> blocks present but not recorded (records.ts)
  quiet?: QuietState;                    // what was already said, and the digest for the daily summary (quiet.ts)
};
const EMPTY: State = { lastEpoch: null, nodeState: {}, verdicts: {}, copies: {}, cutoffBlock: null, lastRunAt: null, lastError: null, firstEpoch: null, firstWriteAt: null, failAlertedEpoch: null, lowBalanceAlerted: false, lastSummaryDay: null, unrecorded: {} };

async function rpcCall(url: string, method: string, params: unknown[]): Promise<string | null> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    return typeof j.result === 'string' ? j.result : null;
  } catch { return null; }
}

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
    // GRIS_TELEGRAM_API is only for the fork test's local mock: anything but a local address is ignored, so the bot
    // token can only ever go to Telegram itself or to this machine.
    const api = env.GRIS_TELEGRAM_API && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.GRIS_TELEGRAM_API) ? env.GRIS_TELEGRAM_API : undefined;
    const tg = telegramSink(env, fetch, api);
    // Circuit-message alerts to subscribed owners: only when SIGNED_FEATURES is on and Gris's keys are in the env file.
    this.relay = relaySinkFromEnv(env, httpRpc(cfg.mainnetRpc), (line) => log(line));
    // Per-owner Telegram alerts (@tryGrisbot): chats linked by a code inside a verified subscription. Needs the
    // circuit-message setup (that is where subscriptions are read) and the bot token. Operator alerts never go here.
    this.links = this.relay && env.TELEGRAM_BOT_TOKEN?.trim()
      ? telegramLinks({ token: env.TELEGRAM_BOT_TOKEN.trim(), dataDir: cfg.dataDir, fetch, api, now: () => Math.floor(Date.now() / 1000), offers: () => this.relay!.offers(), refreshOffers: () => this.relay!.refresh(), langOf: (owner) => this.relay!.langOf(owner), log: (line) => log(line) })
      : null;
    const linkSink = this.links ? this.links.sink((a) => ownersFor(a, this.relay!.subscribers(), this.relay!.ownerNodes())) : null;
    this.sinks = [async (a) => appendLog(join(cfg.dataDir, 'alerts.jsonl'), a), ...(tg ? [tg] : []), ...(this.relay ? [this.relay] : []), ...(linkSink ? [linkSink] : [])];
    // What Gris watches and for how long (free first file, paid extra files). Payments need the four env keys.
    const pay = paymentsFromEnv(env, cfg.mainnetRpc);
    this.payState = pay.on ? 'on' : `off (${pay.why})`;
    const maxFiles = Number(env.GRIS_MAX_FILES ?? DEFAULT_MAX_FILES);
    this.ledgerDeps = { dataDir: cfg.dataDir, now: () => Math.floor(Date.now() / 1000), pay: pay.on ? pay.deps : null, payOff: pay.on ? undefined : 'not set up on this watcher', maxFiles: Number.isFinite(maxFiles) && maxFiles > 0 ? maxFiles : DEFAULT_MAX_FILES, notify: (owner, text, file, zh) => this.alert('billing', text, file, undefined, owner, zh), log: (line) => log(line) };
    this.ledger = this.relay ? watchLedger(this.ledgerDeps) : null;
    if (this.ledger) this.relay!.useLedger(this.ledger);
    // The owner's signed unlink or unsubscribe removes every Telegram chat linked to them; an unlink gets a reply.
    if (this.links) this.relay!.useTelegram(unlinkHandler(this.links, (...a) => this.alert(...a)));
    this.gris = env.GRIS_CIRCUIT ? normalizeCircuitInput(env.GRIS_CIRCUIT) : null;
    this.ownRecords = ownRecordSource(env, this.gris);
  }
  gris: string | null;
  ownRecords: ReturnType<typeof ownRecordSource>;
  relay: ReturnType<typeof relaySinkFromEnv>;
  links: TelegramLinks | null = null;
  ledger: WatchLedger | null = null;
  ledgerDeps: LedgerDeps | null = null;
  payState = 'off';
  save() { writeFileSync(this.statePath, JSON.stringify(this.state, null, 2) + '\n'); }
  /** zh: the same alert in Chinese, for owners who chose zh-CN; the log and the operator chat always get `text`. */
  async alert(kind: string, text: string, file?: string, node?: string, owner?: string, zh?: string) {
    const a = { at: new Date().toISOString(), kind, text, ...(file ? { file } : {}), ...(node ? { node } : {}), ...(owner ? { owner } : {}), ...(zh ? { zh } : {}) };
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
      // Test only: GRIS_TEST_UNREACHABLE makes listed relays look down, so the fork test can show degraded and down
      // alerts without touching a real node. It is refused in mainnet mode.
      const forcedDown = this.cfg.mode === 'dry-run' && (this.env.GRIS_TEST_UNREACHABLE ?? '').split(',').includes(host);
      const ni = forcedDown ? { ok: false, ms: 0, info: null } as Awaited<ReturnType<typeof nodeInfo>> : await nodeInfo(fetch, host);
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
    // Self-alerts: a write that did not reach the chain, and the start of the 7-day window.
    if (this.cfg.scorecard && write.mode !== 'log-only') {
      if (!writeOk(write.status)) await this.writeFailed(epoch, `the write was not accepted (${write.status})${write.tx ? `, tx ${write.tx}` : ''}`);
      else if (this.state.firstEpoch === null) { this.state.firstEpoch = epoch; this.state.firstWriteAt = new Date().toISOString(); }
    }
    // Files owners subscribed with their signature: checked the same way, for their alerts only (not for the grade).
    // They run after the write, so however many there are, they never delay the hourly record on chain, and a few
    // files at a time (scripts/bench-epoch.mjs: 1,000 files in about 9 minutes, 2,000 in about 18).
    const subReports: FileReport[] = [];
    if (this.relay) {
      const budget = Number(this.env.GRIS_MAX_OBJECTS ?? MAX_SUBSCRIBED_OBJECTS);
      const { refs, skipped } = await subscribedRefs(this.relay.subscribers(), (c) => nodesOf(c), budget);
      const done = await checkSubscribed(refs, (ref) => {
        // Gris's own files: with GRIS_RECORDS_KEY, list their records too, so a dropped record shows (records.ts).
        const records = ref.circuit === this.gris && this.ownRecords.source ? this.ownRecords.source : undefined;
        return checkFile(ref, { epoch, sampleSize: this.cfg.sampleSize, records });
      });
      for (const d of done) {
        if (d.ok) { subReports.push(d.value); labels[d.ref.id] = d.ref.name ?? d.ref.id; }
        else fileErrors.push({ label: `${d.ref.name} (subscribed)`, error: d.error });
      }
      if (skipped.length) log(`subscribed files not checked this epoch: ${skipped.length} (${skipped.slice(0, 5).join('; ')}${skipped.length > 5 ? '; …' : ''})`);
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
    const now = { verdicts: Object.fromEntries(rows.map((r) => [r.host, r.localVerdict])), copies: Object.fromEntries([...reports, ...subReports].map((r) => [r.file.id, r.healthyCopies])), labels };
    // Dropped or restored records on Gris's own subscribed files come first; they replace the generic copy alert.
    const rec = recordAlerts(this.state.unrecorded ?? {}, subReports, labels, this.env.GRIS_DASHBOARD_URL ?? '');
    for (const a of rec.alerts) await this.alert(a.kind, a.text, a.file, undefined, undefined, a.zh);
    const explained = new Set(rec.alerts.map((a) => a.file));
    this.state.unrecorded = rec.next;
    // Only what needs action goes out now; grade wobbles and copies lost with 2 or more left wait for the daily
    // summary (quiet.ts). A dropped record already said why a file lost a copy, so its copy alert is left out.
    const expected = Object.fromEntries([...reports, ...subReports].map((r) => [r.file.id, r.expectedCopies]));
    const q = quietEpoch(this.state.quiet, epoch, { ...now, expected });
    this.state.quiet = q.next;
    for (const a of q.send) if (!(a.kind === 'copies' && a.file && explained.has(a.file))) await this.alert(a.kind, a.text, a.file, a.node, undefined, a.zh);
    this.state.nodeState = Object.fromEntries(rows.map((r) => [r.host, r.localState]));
    this.state.verdicts = now.verdicts;
    this.state.copies = now.copies;
    this.state.lastEpoch = epoch;
    this.state.lastRunAt = new Date().toISOString();
    this.state.lastError = null;
    this.save();
    await this.checkBalance();
    log(`epoch ${epoch}: ${rows.map((r) => `${r.host.split('.')[0]} ${r.localVerdict}`).join(', ')}; write ${write.mode} ${write.status}${write.gasUsed ? `, gas ${write.gasUsed}` : ''}`);
    return { write, reports };
  }

  /** Where writes go and who pays for them: the mainnet key's address, or the fork's watcher account. */
  writer(): { url: string; address: string } | null {
    if (!this.cfg.scorecard) return null;
    if (this.cfg.mode === 'mainnet') {
      const k = this.env.WATCHER_PRIVATE_KEY;
      return k && /^0x[0-9a-fA-F]{64}$/.test(k) ? { url: this.cfg.mainnetRpc, address: privateKeyToAccount(k as `0x${string}`).address } : null;
    }
    return this.cfg.forkRpc && this.cfg.watcherAddress ? { url: this.cfg.forkRpc, address: this.cfg.watcherAddress } : null;
  }

  /** One alert per failed epoch, however many times the watcher retries it. */
  async writeFailed(epoch: number, why: string) {
    if (this.state.failAlertedEpoch === epoch) return;
    this.state.failAlertedEpoch = epoch;
    this.save();
    await this.alert('write-failed', `Epoch ${epoch} was not recorded on chain: ${why}. The watcher retries every minute until the epoch ends.`);
  }

  async balanceWei(): Promise<bigint | null> {
    const w = this.writer();
    if (!w) return null;
    const r = await rpcCall(w.url, 'eth_getBalance', [w.address, 'latest']);
    return r ? BigInt(r) : null;
  }

  async checkBalance() {
    const b = await this.balanceWei();
    if (b === null) return;
    const floor = Number(this.env.GRIS_LOW_BALANCE_OKB ?? LOW_BALANCE_OKB);
    const r = lowBalance(b, floor, this.state.lowBalanceAlerted);
    this.state.lowBalanceAlerted = r.alerted;
    this.save();
    if (r.send) await this.alert('low-balance', `The watcher has ${okb(b)} OKB left for gas, below ${floor} OKB. Send it about 0.003 OKB on X Layer: ${this.writer()!.address}`);
  }

  /** The daily summary at 09:00 Lagos time (GRIS_SUMMARY_AT changes the time, for tests). */
  async dailySummary(now = new Date()) {
    const day = summaryDue(now, this.state.lastSummaryDay, this.env.GRIS_SUMMARY_AT ?? '09:00');
    if (!day) return;
    const w = this.writer();
    const word = async (sel: string) => { const r = w ? await rpcCall(w.url, 'eth_call', [{ to: this.cfg.scorecard, data: sel }, 'latest']) : null; return r && r.length >= 66 ? Number(BigInt(r)) : null; };
    const batches = (await word('0x06f13056')) ?? 0;    // batchCount()
    const lastEpoch = (await word('0x06a4c983')) ?? 0;  // lastEpoch()
    const text = [summaryText({ now, batches, lastEpoch, firstEpoch: this.state.firstEpoch, firstWriteAt: this.state.firstWriteAt, epochSeconds: this.cfg.epochSeconds, balanceWei: await this.balanceWei(), verdicts: this.state.verdicts }),
      ...(this.state.quiet ? digestLines(this.state.quiet.digest) : [])].join('\n');
    this.state.lastSummaryDay = day;
    if (this.state.quiet) this.state.quiet = resetDigest(this.state.quiet);
    this.save();
    await this.alert('daily-summary', text);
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
    for (const e of events) await this.alert(`cutoff-${e.kind}`, cutoffMessage(e, hostOf), undefined, undefined, undefined, cutoffMessage(e, hostOf, 'zh-CN'));
    this.save();
  }

  health() {
    const age = this.state.lastRunAt ? (Date.now() - Date.parse(this.state.lastRunAt)) / 1000 : null;
    const ok = age !== null && age < this.cfg.epochSeconds * 2 + 600;
    return { ok, mode: this.cfg.mode, telegram: telegramStatus(this.env).on ? 'on' : 'off', circuitMessages: this.relay ? 'on' : 'off', telegramLinks: this.links ? this.links.links().length : 'off', payments: this.payState.split(' ')[0], lastEpoch: this.state.lastEpoch, lastRunAt: this.state.lastRunAt, secondsSinceLastRun: age, lastError: this.state.lastError };
  }
}

export async function run(argv: string[], env: NodeJS.ProcessEnv = process.env) {
  const cfg = configFrom(argv, env);
  const w = new Watcher(cfg, env);
  if (argv.includes('--send-test-alert')) {
    // One labelled test message to every subscribed owner, then exit. Used once in Block 4 to prove delivery.
    if (!w.relay) throw new Error('circuit-message alerts are off: SIGNED_FEATURES, TAPERELAY_KEY, GRIS_CIRCUIT and GRIS_BOX_SECRET are all needed');
    log(`${await w.relay.refresh()} subscribed owner(s)`);
    log(`${await w.relay.sendTest()} test message(s) sent`);
    return w;
  }
  if (argv.includes('--send-test-telegram')) {
    // One labelled test message to every chat linked through @tryGrisbot, then exit (pc-day end-to-end test).
    if (!w.links) throw new Error('per-owner Telegram alerts are off: they need the circuit-message setup and TELEGRAM_BOT_TOKEN');
    log(`${w.links.links().length} linked chat(s); ${await w.links.sendTest()} test message(s) sent`);
    return w;
  }
  if (argv.includes('--show-payments')) {
    // Read only: every credited payment, from the watcher's ledger. No signature is ever stored, so none is shown.
    const l = w.ledger ?? watchLedger({ ...(w.ledgerDeps as LedgerDeps), notify: async () => {} });
    const when = (t: number | null) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '-');
    const cap = l.capacity();
    log(`payments: ${w.payState}; capacity: ${cap.committed} of ${cap.max} watched files committed (GRIS_MAX_FILES)`);
    log(`plans (${l.plans().length} circuit(s)):`);
    for (const p of l.plans()) log(`  ${p.owner}  ${p.plan}  cap ${p.cap ?? 1}  files in use ${p.inUse}  plan-until ${when(p.until)}`);
    log(`payments (${l.payments().length}):`);
    for (const p of l.payments()) log(`  ${p.root || '(plan)'}  ${p.label || p.owner} (${p.owner})  ${p.plan ?? 'personal'}  payer ${p.payer}  ${Number(BigInt(p.amount)) / 1e6} USD₮0  tx ${p.tx}  paid until ${when(p.paidUntil)}`);
    return w;
  }
  if (argv.includes('--show-subscriptions')) {
    // Read only: every item in Gris's inbox, with its id, sender, time, and whether it was accepted or why not.
    if (!w.relay) throw new Error('circuit-message alerts are off: SIGNED_FEATURES, TAPERELAY_KEY, GRIS_CIRCUIT and GRIS_BOX_SECRET are all needed');
    const items = await w.relay.inspect();
    log(`${items.length} item(s) in Gris's inbox (${env.GRIS_CIRCUIT})`);
    for (const x of items) log(`  ${x.id}  from ${x.from}  ${new Date(x.createdAt * 1000).toISOString()}  ${x.accepted ? 'ACCEPTED' : 'NOT USED'}: ${x.status}`);
    return w;
  }
  if (argv.includes('--show-inbox')) {
    // Prints the Gris alerts in Gris's own inbox, opened with Gris's key, then exits. Read only.
    if (!w.relay) throw new Error('circuit-message alerts are off: SIGNED_FEATURES, TAPERELAY_KEY, GRIS_CIRCUIT and GRIS_BOX_SECRET are all needed');
    const got = await w.relay.inboxAlerts();
    log(`${got.length} Gris alert(s) in Gris's inbox`);
    for (const a of got.slice(0, 10)) log(`  ${new Date(a.at * 1000).toISOString()} from ${a.from}: ${a.text}`);
    return w;
  }
  log(`gris watcher starting in ${cfg.mode} mode, epoch ${cfg.epochSeconds} s, data in ${cfg.dataDir}`);
  const tg = telegramStatus(env);
  if (!tg.on) log(`WARNING: Telegram alerts are OFF: ${tg.missing.join(' and ')} ${tg.missing.length === 1 ? 'is' : 'are'} missing or empty in the env file. No failed-epoch, low-gas or daily-summary message will reach me.`);
  else log('telegram: on');
  log(w.ownRecords.why);
  // Payments: the USD₮0 contract must still be what the page signs against (decimals and EIP-712 domain).
  if (w.ledgerDeps?.pay) {
    const bad = await tokenCheck(async (to, data) => rpcCall(cfg.mainnetRpc, 'eth_call', [{ to, data }, 'latest']));
    if (bad) { w.ledgerDeps.pay = null; w.ledgerDeps.payOff = 'the token check failed'; w.payState = `off (${bad})`; }
  }
  log(`payments: ${w.payState}`);
  if (cfg.mode === 'mainnet' && (env.GRIS_TEST_UNREACHABLE || env.GRIS_TELEGRAM_API)) throw new Error('GRIS_TEST_UNREACHABLE and GRIS_TELEGRAM_API are for the fork test only; remove them from the env file');
  if (cfg.mode === 'mainnet' && env.GRIS_I_UNDERSTAND_THIS_SPENDS_OKB !== 'yes') throw new Error('refusing to start in mainnet mode without GRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes');
  if (cfg.mode === 'mainnet') {
    const p = await mainnetPreflight(cfg.mainnetRpc, cfg.scorecard, env);
    log(`mainnet preflight ok: writing to scorecard ${cfg.scorecard} as watcher ${p.address}, balance ${p.balanceOkb} OKB, telegram: ${telegramStatus(env).on ? 'on' : 'off'}, circuit messages: ${w.relay ? 'on' : 'off'}, payments: ${w.payState.split(' ')[0]}`);
  }
  if (cfg.healthPort && !cfg.once) {
    createServer((req, res) => {
      const h = w.health();
      res.writeHead(req.url === '/health' ? (h.ok ? 200 : 503) : 404, { 'content-type': 'application/json' });
      res.end(JSON.stringify(h) + '\n');
    }).listen(cfg.healthPort, '127.0.0.1');
    log(`health at http://127.0.0.1:${cfg.healthPort}/health`);
  }
  let lastRefresh = Date.now();
  // One tick at a time. An epoch can take longer than the 60 s interval (subscribed files are checked after the
  // write), and lastEpoch is only set when it ends, so without this guard a second tick would start the same
  // epoch again and try to write it twice.
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await tickOnce(); } finally { busy = false; }
  };
  const tickOnce = async () => {
    const epoch = epochOf(Math.floor(Date.now() / 1000), cfg.epochSeconds);
    if (w.state.lastEpoch === null || epoch > w.state.lastEpoch) {
      try { await w.runEpoch(epoch); } catch (e) {
        w.state.lastError = clip(String((e as { shortMessage?: string; message?: string })?.message ?? e), 600); w.save(); log(`epoch ${epoch} failed: ${w.state.lastError}`);
        await w.writeFailed(epoch, clip(String((e as { shortMessage?: string })?.shortMessage ?? (e as Error)?.message ?? e), 400));
      }
    }
    // Between epochs, re-read subscriptions every 5 minutes, so a signed payment (valid one hour) is settled well
    // before it expires, and a new subscription starts being watched soon after it is sent.
    if (w.relay && Date.now() - lastRefresh >= 5 * 60_000) { lastRefresh = Date.now(); try { await w.relay.refresh(); } catch (e) { log(`reading subscriptions failed: ${(e as { code?: string }).code ?? 'error'}`); } }
    if (w.ledger) { try { await w.ledger.lapse(); } catch (e) { log(`lapse check failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`); } }
    try { await w.dailySummary(); } catch (e) { log(`daily summary failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
    try { await w.pollCutoffs(); } catch (e) { log(`cutoff poll failed: ${String((e as Error)?.message ?? e).slice(0, 200)}`); }
  };
  await tick();
  if (cfg.once) return w;
  if (w.links) { w.links.start(); log(`telegram links: polling @${BOT_USERNAME} for /start, /stop and /status (long polling, no webhook), ${w.links.links().length} chat link(s)`); }
  setInterval(() => { void tick(); }, 60_000);
  return w;
}

if (process.argv[1]?.endsWith('watcher/main.ts') || process.env.GRIS_WATCHER_BIN === '1') {
  run(process.argv.slice(2)).catch((e) => { console.error(`gris watcher: ${String(e?.message ?? e)}`); process.exit(1); });
}
