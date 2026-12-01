// A page per node (#/node/<host>), read straight from the scorecard 0xD99BBb647770e78AD7139F005c6900afB5fbdc02 on
// X Layer, read-only:
//  - lastEpoch() and latest(node): the current record (verdict, state, latency, objects checked and ok, writtenAt);
//  - history(node, from, count): the last 168 epochs (7 days) in one call; empty records are epochs with no write;
//  - the NodeRecorded event of the latest write, for its transaction hash. The public RPC answers getLogs for at
//    most 100 blocks, so the block is estimated from writtenAt and only a 100-block window is read.
import { enc, type Rpc } from '../engine/chain.ts';
import { ethCall, historyOf, type ScoreRecord } from './readers.ts';
import { T, list } from '../i18n/site.ts';

export const SCORECARD = '0xD99BBb647770e78AD7139F005c6900afB5fbdc02';
export const NODE_RECORDED = '0x94e788a053c46204973a9b99b1e1412f96b14f3c13db1592c7dc48b5166f435c';   // keccak256("NodeRecorded(uint64,uint32,uint8,uint8,uint8)")
export const WINDOW = 168;
const word = (hex: string, i: number) => Number(BigInt('0x' + hex.slice(2 + i * 64, 2 + (i + 1) * 64)));
const pad = (n: number | bigint) => '0x' + BigInt(n).toString(16).padStart(64, '0');

export type NodeData = { host: string; operator: string; lastEpoch: number; latest: ScoreRecord | null; history: ScoreRecord[]; tx: string | null; readAt: number };
export type NodeState = { host: string; state: 'loading' | 'done' | 'error'; data: NodeData | null; error: string };

/**
 * Uptime over the window: epochs graded healthy, out of every epoch from the first record in the window to the end.
 * An epoch with no write after that counts as not up; epochs before the scorecard's first record are not counted.
 */
export function uptime(history: ScoreRecord[]) {
  const first = history.findIndex((r) => r.epoch);
  if (first < 0) return { healthy: 0, written: 0, missed: 0, span: 0, pct: 0, since: null as number | null };
  const span = history.length - first;
  const written = history.slice(first).filter((r) => r.epoch);
  const healthy = written.filter((r) => r.verdict === 0).length;
  return { healthy, written: written.length, missed: span - written.length, span, pct: (healthy / span) * 100, since: history[first].epoch };
}

export async function loadNode(rpc: Rpc, host: string, operator: string): Promise<NodeData> {
  const last = word(await ethCall(rpc, SCORECARD, enc('lastEpoch()', [], [])), 0);
  const [history, latestHex] = await Promise.all([
    historyOf(rpc, SCORECARD, operator, last, WINDOW),
    ethCall(rpc, SCORECARD, enc('latest(uint64)', ['uint256'], [BigInt(operator)])),
  ]);
  const w = (k: number) => word(latestHex, k);
  const latest: ScoreRecord | null = w(0) ? { epoch: w(0), bits: w(1), state: w(2), verdict: w(3), objectsChecked: w(4), objectsOk: w(5), latencyMs: w(6), writtenAt: w(7) } : null;
  const tx = latest ? await findWriteTx(rpc, operator, latest).catch(() => null) : null;
  return { host, operator, lastEpoch: last, latest, history, tx, readAt: Math.floor(Date.now() / 1000) };
}

/** The NodeRecorded log of this node's latest record: estimate the block from writtenAt, then read 100 blocks around it. */
async function findWriteTx(rpc: Rpc, operator: string, rec: ScoreRecord): Promise<string | null> {
  const head = await rpc('eth_getBlockByNumber', ['latest', false]);
  const hn = Number(BigInt(head.result.number)), ht = Number(BigInt(head.result.timestamp));
  let guess = hn - Math.max(0, ht - rec.writtenAt);   // X Layer makes about one block a second
  for (let i = 0; i < 3; i++) {
    const b = await rpc('eth_getBlockByNumber', ['0x' + guess.toString(16), false]);
    const dt = Number(BigInt(b.result.timestamp)) - rec.writtenAt;
    if (Math.abs(dt) <= 20) break;
    guess -= dt;
  }
  for (const [from, to] of [[guess - 50, guess + 49], [guess - 150, guess - 51], [guess + 50, guess + 149]]) {
    const r = await rpc('eth_getLogs', [{ address: SCORECARD, fromBlock: '0x' + Math.max(0, from).toString(16), toBlock: '0x' + Math.min(hn, to).toString(16), topics: [NODE_RECORDED, pad(BigInt(operator)), pad(rec.epoch)] }]);
    if (Array.isArray(r.result) && r.result.length) return r.result[0].transactionHash as string;
  }
  return null;
}

export function viewNode(n: NodeState | null, h: { esc: (s: unknown) => string; short: (s: string) => string }): string {
  const name = n ? h.short(n.host) : '';
  const VERDICT = list(T.verdicts), CHECKS = list(T.checks5);
  const back = `<p style="margin:0 0 6px"><a href="#/nodes" class="faint">${T.npAll}</a></p>`;
  if (!n || n.state === 'loading') return `${back}<p class="kicker">${T.npKicker}</p><h1>${h.esc(name)}</h1><p class="lede"><span class="skel">${T.npLoading}</span></p>`;
  if (n.state === 'error' || !n.data) return `${back}<p class="kicker">${T.npKickerPlain}</p><h1>${h.esc(name)}</h1><p class="bad-t">${T.npError(h.esc(T.err(n.error)))}</p>`;
  const d = n.data, l = d.latest;
  const up = uptime(d.history);
  const when = (t: number) => T.when(t);
  const tone = (v: number) => (v === 0 ? '' : v === 1 ? 'warn' : 'bad');
  const bitsTxt = (b: number) => CHECKS.map((x, i) => `<span class="${(b >> i) & 1 ? '' : 'bad-t'}">${T.npBit(!!((b >> i) & 1), x)}</span>`).join(' · ');
  const strip = d.history.map((r) => `<i class="${!r.epoch ? 'gap' : r.verdict ? 'd' + r.verdict : ''}" title="${r.epoch ? T.npStripTitle(r.epoch, when(r.epoch * 3600), VERDICT[r.verdict], r.latencyMs) : T.ndGap}"></i>`).join('');
  return `${back}<p class="kicker">${T.npKicker}</p>
  <h1>${T.npIs(h.esc(name), `<span class="${l ? tone(l.verdict) + '-t' : ''}">${l ? VERDICT[l.verdict] : T.npNotGraded}</span>`)}</h1>
  <p class="lede">${T.npLede(h.esc(d.operator))}</p>
  <section class="section"><div class="nstats">
    <div><span>${T.npUptime}</span><b>${up.pct.toFixed(1)}%</b><small>${T.npUpSmall(up.healthy, up.span)}${up.missed ? T.npUpMissed(up.missed) : ''}${up.span < WINDOW && up.since ? T.npUpSince(T.day(up.since * 3600)) : ''}</small></div>
    <div><span>${T.npLast}</span><b class="num">${l ? T.npEpoch(l.epoch) : '-'}</b><small>${l ? when(l.writtenAt) : ''}</small></div>
    <div><span>${T.npLatency}</span><b class="num">${l ? l.latencyMs.toLocaleString('en') + ' ms' : '-'}</b><small>${T.npMedian}</small></div>
    <div><span>${T.npObjects}</span><b class="num">${l ? T.npOkOf(l.objectsOk, l.objectsChecked) : '-'}</b><small>${T.npOkSmall}</small></div>
  </div>
  ${l ? `<p class="faint" style="margin:14px 0 0;font-size:13px">${T.npChecks(bitsTxt(l.bits), l.state)}</p>` : ''}</section>
  <section class="section"><div class="head"><h2>${T.npWeek}</h2><span class="faint">${T.npWeekSub(WINDOW)}</span></div><div class="nstrip strip">${strip}</div></section>
  <section class="section"><div class="head"><h2>${T.npOnChain}</h2></div><div class="rows">
    <div class="row"><b>${T.npScorecard}</b><span class="what mono"><a href="https://www.oklink.com/x-layer/address/${SCORECARD}" target="_blank" rel="noopener">${SCORECARD}</a></span><span class="why"><span translate="no">history(), latest()</span></span></div>
    ${d.tx ? `<div class="row"><b>${T.npLatestWrite}</b><span class="what mono"><a href="https://www.oklink.com/x-layer/tx/${h.esc(d.tx)}" target="_blank" rel="noopener">${h.esc(d.tx)}</a></span><span class="why">${T.npEvent}</span></div>` : ''}
  </div><p class="faint" style="margin:10px 0 0;font-size:13px">${T.npReadAt(when(d.readAt))}</p></section>
  <section class="section"><div class="head"><h2>${T.npBadgeH}</h2><span class="faint">${T.npBadgeSub}</span></div>
    <p class="muted" style="margin:0 0 10px">${T.npBadgeP}</p>
    <p class="mono" style="font-size:12px;word-break:break-all">[![${T.npBadgeAlt}](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/${h.esc(n.host)})</p></section>`;
}
