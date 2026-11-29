// A page per node (#/node/<host>), read straight from the scorecard 0xD99BBb647770e78AD7139F005c6900afB5fbdc02 on
// X Layer, read-only:
//  - lastEpoch() and latest(node): the current record (verdict, state, latency, objects checked and ok, writtenAt);
//  - history(node, from, count): the last 168 epochs (7 days) in one call; empty records are epochs with no write;
//  - the NodeRecorded event of the latest write, for its transaction hash. The public RPC answers getLogs for at
//    most 100 blocks, so the block is estimated from writtenAt and only a 100-block window is read.
import { enc, type Rpc } from '../engine/chain.ts';
import { ethCall, historyOf, type ScoreRecord } from './readers.ts';

export const SCORECARD = '0xD99BBb647770e78AD7139F005c6900afB5fbdc02';
export const NODE_RECORDED = '0x94e788a053c46204973a9b99b1e1412f96b14f3c13db1592c7dc48b5166f435c';   // keccak256("NodeRecorded(uint64,uint32,uint8,uint8,uint8)")
export const WINDOW = 168;
const VERDICT = ['healthy', 'degraded', 'down'];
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
  const back = '<p style="margin:0 0 6px"><a href="#/nodes" class="faint">All nodes</a></p>';
  if (!n || n.state === 'loading') return `${back}<p class="kicker">Node page · live from X Layer</p><h1>${h.esc(name)}</h1><p class="lede"><span class="skel">Reading the scorecard on X Layer…</span></p>`;
  if (n.state === 'error' || !n.data) return `${back}<p class="kicker">Node page</p><h1>${h.esc(name)}</h1><p class="bad-t">Could not read the scorecard just now: ${h.esc(n.error)}. Try again.</p>`;
  const d = n.data, l = d.latest;
  const up = uptime(d.history);
  const when = (t: number) => new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  const tone = (v: number) => (v === 0 ? '' : v === 1 ? 'warn' : 'bad');
  const bitsTxt = (b: number) => ['reachable', 'recorded', 'right size', 'right bytes', 'fast enough'].map((x, i) => `<span class="${(b >> i) & 1 ? '' : 'bad-t'}">${(b >> i) & 1 ? 'yes' : 'no'} ${x}</span>`).join(' · ');
  const strip = d.history.map((r) => `<i class="${!r.epoch ? 'gap' : r.verdict ? 'd' + r.verdict : ''}" title="${r.epoch ? `epoch ${r.epoch}, ${when(r.epoch * 3600)}: ${VERDICT[r.verdict]}, ${r.latencyMs} ms` : 'no record (gap)'}"></i>`).join('');
  return `${back}<p class="kicker">Node page · live from X Layer</p>
  <h1>${h.esc(name)} is <span class="${l ? tone(l.verdict) + '-t' : ''}">${l ? VERDICT[l.verdict] : 'not graded yet'}</span>.</h1>
  <p class="lede">Graded every hour by the TapeOut circuit 1.2.449, inside the scorecard contract on X Layer. Operator id ${h.esc(d.operator)}. <a href="#/circuit">Prove the circuit yourself</a></p>
  <section class="section"><div class="nstats">
    <div><span>Uptime, last 7 days</span><b>${up.pct.toFixed(1)}%</b><small>${up.healthy} of ${up.span} hourly epochs healthy${up.missed ? `, ${up.missed} with no record` : ''}${up.span < WINDOW && up.since ? `, since the first record (${when(up.since * 3600).slice(0, 10)})` : ''}</small></div>
    <div><span>Last written</span><b class="num">${l ? 'epoch ' + l.epoch : '-'}</b><small>${l ? when(l.writtenAt) : ''}</small></div>
    <div><span>Latency</span><b class="num">${l ? l.latencyMs.toLocaleString('en') + ' ms' : '-'}</b><small>median HEAD, last epoch</small></div>
    <div><span>Objects</span><b class="num">${l ? `${l.objectsOk} of ${l.objectsChecked}` : '-'}</b><small>ok of checked, last epoch</small></div>
  </div>
  ${l ? `<p class="faint" style="margin:14px 0 0;font-size:13px">Last epoch's five checks: ${bitsTxt(l.bits)}. Failed rounds in a row: ${l.state}.</p>` : ''}</section>
  <section class="section"><div class="head"><h2>Last 7 days</h2><span class="faint">${WINDOW} hourly epochs, oldest left</span></div><div class="nstrip strip">${strip}</div></section>
  <section class="section"><div class="head"><h2>On chain</h2></div><div class="rows">
    <div class="row"><b>Scorecard</b><span class="what mono"><a href="https://www.oklink.com/x-layer/address/${SCORECARD}" target="_blank" rel="noopener">${SCORECARD}</a></span><span class="why">history(), latest()</span></div>
    ${d.tx ? `<div class="row"><b>Latest write</b><span class="what mono"><a href="https://www.oklink.com/x-layer/tx/${h.esc(d.tx)}" target="_blank" rel="noopener">${h.esc(d.tx)}</a></span><span class="why">NodeRecorded event</span></div>` : ''}
  </div><p class="faint" style="margin:10px 0 0;font-size:13px">Read at ${when(d.readAt)}. No wallet, no transaction.</p></section>
  <section class="section"><div class="head"><h2>Badge for this node</h2><span class="faint">static image, live page</span></div>
    <p class="muted" style="margin:0 0 10px">Operators can show this on their own site. The image is static; the page it links to (this one) is live.</p>
    <p class="mono" style="font-size:12px;word-break:break-all">[![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/${h.esc(n.host)})</p></section>`;
}
