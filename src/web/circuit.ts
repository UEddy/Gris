// The circuit page (#/circuit): the proof behind the grades.
// Everything here is read from X Layer, read-only:
//  - the netlist comes from the tapeout transaction's own calldata (what was taped out, byte for byte);
//  - its shape is checked against circuitInfo(1) on the circuits contract;
//  - "Rerun it yourself" reads the latest scorecard record for each node and calls the circuit's step() with
//    eth_call, then compares the circuit's answer with the grade the scorecard stored. No wallet, no transaction.
import { decode, step as simulate, type El } from '../engine/netlist.ts';
import { VERDICT_NETLIST_HEX } from '../engine/verdict.ts';
import { enc, dec, type Rpc } from '../engine/chain.ts';
import { ethCall, historyOf, scorecardInfo, type ScoreRecord } from './readers.ts';
import { outLetter, type ProofResult } from './proof.ts';
import { T, list } from '../i18n/site.ts';

export const CIRCUITS = '0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb';
export const CIRCUIT_ID = 1;
export const CIRCUIT_NAME = '1.2.449';
export const TAPEOUT_TX = '0x15ae084640ae7079ad20cf4bf3385d7281673b84afaf05e9695f0669e9458302';
const OKLINK = 'https://www.oklink.com/x-layer';
const N_IN = 5, N_OUT = 3;

/** The five inputs, in pin order, with what each one means (in the page's language). */
export const INPUTS = () => list(T.checks5).map((n, i) => [n, list(T.ciIn)[i]] as const);
const V = () => list(T.verdicts);

type Netlist = { hex: string; bytes: number; nand: number; latch: number; els: El[]; source: 'chain' | 'built-in'; info: { nIn: number; nOut: number; nState: number; gates: number } | null; sameAsBuild: boolean };
export type RerunRow = { host: string; epoch: number; bits: number; prevState: number; outState: number; outVerdict: number; recState: number; recVerdict: number; stepHex: string; matches: boolean };
export type CircuitState = {
  netlist: Netlist | null; netlistError: string;
  rerun: { state: 'idle' | 'running' | 'done' | 'error'; epoch: number; rows: RerunRow[]; error: string };
  proof: { state: 'idle' | 'running' | 'done' | 'error'; result: ProofResult | null; error: string };
};
export const newCircuitState = (): CircuitState => ({ netlist: null, netlistError: '', rerun: { state: 'idle', epoch: 0, rows: [], error: '' }, proof: { state: 'idle', result: null, error: '' } });

const hexToBytes = (h: string | Uint8Array) => (h instanceof Uint8Array ? h : Uint8Array.from((h.replace(/^0x/, '').match(/../g) ?? []).map((x) => parseInt(x, 16))));
const toHex = (b: Uint8Array) => '0x' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const word = (hex: string, i: number) => BigInt('0x' + hex.slice(2 + i * 64, 2 + (i + 1) * 64));

/** The netlist from the tapeout transaction's calldata: tapeout(bytes nl, uint32 nIn, uint32 nOut). */
export async function loadNetlist(rpc: Rpc): Promise<Netlist> {
  const [tx, infoHex] = await Promise.all([
    rpc('eth_getTransactionByHash', [TAPEOUT_TX]),
    ethCall(rpc, CIRCUITS, enc('circuitInfo(uint256)', ['uint256'], [BigInt(CIRCUIT_ID)])).catch(() => null),
  ]);
  const input: string | undefined = tx?.result?.input;
  if (!input || input.length < 10) throw new Error('the tapeout transaction could not be read');
  const [raw, nIn, nOut] = dec(['bytes', 'uint', 'uint'], '0x' + input.slice(10)) as [string | Uint8Array, bigint, bigint];
  const nl = typeof raw === 'string' ? raw : toHex(raw);
  if (Number(nIn) !== N_IN || Number(nOut) !== N_OUT) throw new Error(`unexpected shape: ${nIn} inputs, ${nOut} outputs`);
  const bytes = hexToBytes(nl);
  const els = decode(bytes, N_IN);
  const info = infoHex ? { nIn: Number(word(infoHex, 0)), nOut: Number(word(infoHex, 1)), nState: Number(word(infoHex, 2)), gates: Number(word(infoHex, 3)) } : null;
  return { hex: nl.toLowerCase(), bytes: bytes.length, nand: els.filter((e) => e.op === 'nand').length, latch: els.filter((e) => e.op === 'latch').length, els, source: 'chain', info, sameAsBuild: nl.toLowerCase() === VERDICT_NETLIST_HEX.toLowerCase() };
}

export function builtInNetlist(): Netlist {
  const bytes = hexToBytes(VERDICT_NETLIST_HEX);
  const els = decode(bytes, N_IN);
  return { hex: VERDICT_NETLIST_HEX, bytes: bytes.length, nand: els.filter((e) => e.op === 'nand').length, latch: els.filter((e) => e.op === 'latch').length, els, source: 'built-in', info: null, sameAsBuild: true };
}

/** The rule, computed by running the netlist over all 128 rows (32 input patterns x 4 states) and grouping them. */
export function ruleTable(els: El[]) {
  const rows: Array<{ state: number; pass: boolean; next: number; out: number; count: number }> = [];
  let consistent = true;
  for (let st = 0; st < 4; st++) for (const pass of [true, false]) {
    let seen: { next: number; out: number } | null = null; let count = 0;
    for (let b = 0; b < 32; b++) {
      if ((b === 31) !== pass) continue;
      const [ns, out] = simulate(els, N_IN, N_OUT, [0, 1, 2, 3, 4].map((i) => (b >> i) & 1), [st & 1, (st >> 1) & 1]);
      const r = { next: ns[0] | (ns[1] << 1), out: out.indexOf(1) };
      if (out.filter(Boolean).length !== 1) consistent = false;
      if (seen && (seen.next !== r.next || seen.out !== r.out)) consistent = false;
      seen = r; count++;
    }
    rows.push({ state: st, pass, next: seen!.next, out: seen!.out, count });
  }
  return { rows, consistent };
}

/** For the latest epoch: the circuit's own answer for each node, next to the grade the scorecard stored. */
export async function rerunLatest(rpc: Rpc, scorecard: string, nodes: Array<[host: string, operator: string]>): Promise<{ epoch: number; rows: RerunRow[] }> {
  const info = await scorecardInfo(rpc, scorecard);
  const epoch = info.lastEpoch;
  const rows: RerunRow[] = [];
  for (const [host, op] of nodes) {
    const hist: ScoreRecord[] = await historyOf(rpc, scorecard, op, epoch, 24);
    const rec = hist.find((r) => r.epoch === epoch);
    if (!rec) continue;
    // The scorecard feeds the circuit the node's state from its previous record (0 before the first one).
    const prev = [...hist].reverse().find((r) => r.epoch && r.epoch < epoch);
    const prevState = prev ? prev.state : 0;
    const res = await ethCall(rpc, CIRCUITS, enc('step(uint256,bytes,bytes)', ['uint256', 'bytes', 'bytes'], [BigInt(CIRCUIT_ID), '0x' + prevState.toString(16).padStart(2, '0'), '0x' + rec.bits.toString(16).padStart(2, '0')]));
    const [ns, out] = (dec(['bytes', 'bytes'], res) as Array<string | Uint8Array>).map((x) => (typeof x === 'string' ? x : toHex(x)));
    const outState = hexToBytes(ns)[0] & 3;
    const o = hexToBytes(out)[0] & 7;
    const outVerdict = o === 1 ? 0 : o === 2 ? 1 : o === 4 ? 2 : -1;
    rows.push({ host, epoch, bits: rec.bits, prevState, outState, outVerdict, recState: rec.state, recVerdict: rec.verdict, stepHex: `${ns} ${out}`, matches: outState === rec.state && outVerdict === rec.verdict });
  }
  return { epoch, rows };
}

// ---------- the diagram ----------

/** The netlist drawn gate by gate: columns by logic depth, latches with their feedback drawn dashed. */
export function netlistSvg(els: El[]): string {
  const first = 2 + N_IN;
  const depth = new Map<number, number>();
  for (let i = 0; i < N_IN; i++) depth.set(2 + i, 0);
  els.forEach((e, k) => { if (e.op === 'latch') depth.set(first + k, 0); });
  els.forEach((e, k) => { if (e.op === 'nand') depth.set(first + k, Math.max(depth.get(e.a) ?? 0, depth.get(e.b) ?? 0) + 1); });
  const outs = new Set(Array.from({ length: N_OUT }, (_, i) => first + els.length - N_OUT + i));
  const cols = new Map<number, number[]>();
  const put = (sig: number, d: number) => { if (!cols.has(d)) cols.set(d, []); cols.get(d)!.push(sig); };
  for (let i = 0; i < N_IN; i++) put(2 + i, 0);
  els.forEach((e, k) => put(first + k, e.op === 'latch' ? 0 : depth.get(first + k)!));
  const maxD = Math.max(...cols.keys());
  const colW = 92, rowH = 46, padX = 118, padY = 26, boxW = 58, boxH = 26;
  const maxRows = Math.max(...[...cols.values()].map((c) => c.length));
  const W = padX * 2 + maxD * colW + boxW + 70, H = padY * 2 + maxRows * rowH;
  const pos = new Map<number, { x: number; y: number }>();
  for (const [d, sigs] of cols) {
    const off = (maxRows - sigs.length) * rowH / 2;
    sigs.forEach((s, i) => pos.set(s, { x: padX + d * colW, y: padY + off + i * rowH + rowH / 2 }));
  }
  const names = list(T.checks5);
  const outNames = V();
  const wire = (from: number, to: number, dy: number, back = false) => {
    const a = pos.get(from), b = pos.get(to);
    if (!a || !b) return '';
    const x1 = a.x + boxW, y1 = a.y, x2 = b.x, y2 = b.y + dy;
    if (back) return `<path class="fb" d="M${x1} ${y1} C ${x1 + 40} ${y1}, ${x1 + 40} ${H - 6}, ${(x1 + x2) / 2} ${H - 6} S ${x2 - 40} ${y2}, ${x2} ${y2}"/>`;
    const mx = (x1 + x2) / 2;
    return `<path d="M${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}"/>`;
  };
  let wires = '', boxes = '';
  els.forEach((e, k) => {
    const sig = first + k;
    if (e.op === 'nand') { wires += wire(e.a, sig, -6) + wire(e.b, sig, 6); }
    else wires += wire(e.d, sig, 0, true);
  });
  for (let i = 0; i < N_IN; i++) {
    const p = pos.get(2 + i)!;
    boxes += `<g class="in"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text x="${p.x - 8}" y="${p.y + 4}" text-anchor="end">${names[i]}</text><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">${T.ciInN(i)}</text></g>`;
  }
  let li = 0;
  els.forEach((e, k) => {
    const sig = first + k, p = pos.get(sig)!;
    if (e.op === 'latch') boxes += `<g class="latch"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">${T.ciSvgLatch(li++)}</text></g>`;
    else {
      const o = outs.has(sig) ? sig - (first + els.length - N_OUT) : -1;
      boxes += `<g class="${o >= 0 ? 'out' : 'nand'}"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">${T.ciSvgNand}</text>${o >= 0 ? `<text x="${p.x + boxW + 8}" y="${p.y + 4}">${outNames[o]}</text>` : ''}</g>`;
    }
  });
  return `<svg class="netlist" viewBox="0 0 ${W} ${H}" role="img" aria-label="${T.ciSvgAria}"><g class="w">${wires}</g>${boxes}</svg>`;
}

// ---------- prove every case ----------

const OUT_WORD = () => { const v = V(); return ['', v[0], v[1], '', v[2]]; };
function proofSection(c: CircuitState, esc: (s: unknown) => string): string {
  const p = c.proof, r = p.result, OW = OUT_WORD();
  const n = r ? r.results.length : 128, ok = r ? r.results.filter((x) => x.match).length : 0;
  const via = r ? list(T.ciVia)[r.via === 'multicall3' ? 0 : r.via === 'json-rpc batch' ? 1 : 2] : '';
  const head = p.state === 'running' ? `<p class="muted" style="margin:0"><span class="skel">${T.ciRunning}</span></p>`
    : p.state === 'error' ? `<p class="bad-t" style="margin:0">${T.ciProveErr(esc(T.err(p.error)))}</p>`
    : !r ? `<p class="muted" style="margin:0">${T.ciProveIdle}</p>`
    : `<div class="proof-big ${ok === n ? '' : 'bad'}">${T.ciMatch(ok, n)}</div>
       <p class="faint" style="margin:6px 0 0;font-size:13px">${T.ciMeta(r.block.toLocaleString('en'), r.ms.toLocaleString('en'), via, `<span translate="no">${esc(r.rpc.replace(/^https:\/\//, ''))}</span>`, r.pins.nIn, r.pins.nOut, r.pins.nState)}</p>`;
  const grid = r ? `<div class="pgrid" role="table" aria-label="${T.ciGridAria}">
      <div class="pg-row pg-h" role="row"><span role="columnheader">${T.ciState}</span><span class="pg-cells">${Array.from({ length: 2 ** r.pins.nIn }, (_, i) => `<i role="columnheader" title="${T.ciInputsT(i.toString(2).padStart(r.pins.nIn, '0').split('').reverse().join(''))}">${i % 8 === 0 ? i : ''}</i>`).join('')}</span></div>
      ${Array.from({ length: 2 ** r.pins.nState }, (_, st) => `<div class="pg-row" role="row"><span role="rowheader">${st}</span><span class="pg-cells">${r.results.filter((x) => x.state === st).map((x) => `<i class="o${x.chainOut} ${x.match ? '' : 'miss'}" title="${T.ciCellT(x.state, x.inputs.toString(2).padStart(r.pins.nIn, '0').split('').reverse().join(''), OW[x.chainOut] || '?', x.chainNext)}${x.match ? '' : T.ciCellMiss(OW[x.localOut] || '?', x.localNext)}">${outLetter(x.chainOut)}<small>${x.chainNext}</small></i>`).join('')}</span></div>`).join('')}
    </div>
    <p class="faint" style="margin:8px 0 0;font-size:12.5px">${T.ciGridNote}</p>
    <details class="key"><summary>${T.ciAllAsTable(n)}</summary><div class="tbl ptable"><div class="tr th"><span>${T.ciColState}</span><span>${T.ciColInputs}</span><span>${T.ciColOut}</span><span>${T.ciColNext}</span><span></span></div>${r.results.map((x) => `<div class="tr ${x.match ? '' : 'miss'}"><span class="num">${x.state}</span><span class="mono">${Array.from({ length: r.pins.nIn }, (_, i) => (x.inputs >> i) & 1).join(' ')}</span><span class="mono">${Array.from({ length: r.pins.nOut }, (_, i) => (x.chainOut >> i) & 1).join(' ')} ${OW[x.chainOut] || '?'}</span><span class="num">${x.chainNext}</span><span class="${x.match ? 'ok-t' : 'bad-t'}">${x.match ? T.ciMatches : T.ciSimSays(OW[x.localOut] || '?', x.localNext)}</span></div>`).join('')}</div></details>` : '';
  return `<section class="section"><div class="head"><h2>${T.ciProveH}</h2><span class="faint">${T.ciNoWallet}</span></div>
    ${head}
    ${r ? `<p style="margin:12px 0 0">${T.ciProves}</p>` : ''}
    ${grid}
    <div class="actions"><button class="btn primary" data-act="prove" ${p.state === 'running' ? 'disabled' : ''}>${r ? T.ciProveAgain : T.ciProveH}</button></div></section>`;
}

// ---------- the view ----------

export function viewCircuit(c: CircuitState, h: { esc: (s: unknown) => string; scorecard: string | null; short: (s: string) => string }): string {
  const nl = c.netlist;
  const tt = nl ? ruleTable(nl.els) : null;
  const link = (path: string, text: string) => `<a href="${OKLINK}/${path}" target="_blank" rel="noopener">${text}</a>`;
  const r = c.rerun, VERDICT = V();
  const rerunBody = r.state === 'idle' ? `<p class="muted" style="margin:0">${T.ciRerunIdle}</p>`
    : r.state === 'running' ? `<p class="muted" style="margin:0"><span class="skel">${T.ciRerunning}</span></p>`
    : r.state === 'error' ? `<p class="bad-t" style="margin:0">${T.ciRerunErr(h.esc(T.err(r.error)))}</p>`
    : `<div class="tbl rerun"><div class="tr th"><span>${T.ndColNode}</span><span>${T.ciColInputs}</span><span>${T.ciColStateIn}</span><span>${T.ciColCircuit}</span><span>${T.ciColScore}</span><span></span></div>${r.rows.map((x) => `<div class="tr"><span><b>${h.short(x.host)}</b></span><span class="mono">${[0, 1, 2, 3, 4].map((i) => (x.bits >> i) & 1).join(' ')}</span><span class="num">${x.prevState}</span><span>${VERDICT[x.outVerdict] ?? '?'} <span class="faint num">${T.ciStateN(x.outState)}</span></span><span>${VERDICT[x.recVerdict]} <span class="faint num">${T.ciStateN(x.recState)}</span></span><span class="${x.matches ? 'ok-t' : 'bad-t'}">${x.matches ? T.ciMatches : T.ciNoMatch}</span></div>`).join('')}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">${T.ciEpochLine(r.epoch, T.when(r.epoch * 3600))}${r.rows.every((x) => x.matches) ? T.ciAllMatch(r.rows.length) : T.ciMismatchMeans}</p>`;
  return `<p class="kicker">${T.ciKicker}</p><h1>${T.ciH1}</h1>
  <p class="lede">${T.ciLede(CIRCUIT_NAME)}</p>
  ${proofSection(c, h.esc)}
  <section class="section"><div class="head"><h2>${T.ciRerunH}</h2><span class="faint">${T.ciNoWallet}</span></div>
    ${rerunBody}
    <div class="actions"><button class="btn primary" data-act="rerun" ${r.state === 'running' ? 'disabled' : ''}>${r.state === 'done' ? T.ciRerunAgain : T.ciRerunLatest}</button></div></section>
  <section class="section"><div class="head"><h2>${T.ciFiveH}</h2></div>
    <div class="rows">${INPUTS().map(([n, w], i) => `<div class="row"><b>${n}</b><span class="what muted">${w}</span><span class="why mono">${T.ciInN(i)}</span></div>`).join('')}
      <div class="row"><b>${T.ciOutput}</b><span class="what">${T.ciOutputW}</span><span class="why mono">${T.ciOutN}</span></div></div></section>
  <section class="section"><div class="head"><h2>${T.ciRuleH}</h2><span class="faint">${tt ? T.ciRuleSub(tt.consistent) : ''}</span></div>
    <p style="margin:0 0 12px;font-size:17px">${T.ciRule}</p>
    ${tt ? `<div class="tbl rule"><div class="tr th"><span>${T.ciColBefore}</span><span>${T.ciColThis}</span><span>${T.ciColAfter}</span><span>${T.ciColGrade}</span><span class="faint">${T.ciColRows}</span></div>${tt.rows.map((x) => `<div class="tr"><span class="num">${x.state}</span><span>${x.pass ? T.ciAllPass : T.ciAnyFail}</span><span class="num">${x.next}</span><span class="${x.out === 0 ? '' : x.out === 1 ? 'warn-t' : 'bad-t'}">${VERDICT[x.out]}</span><span class="faint num">${x.count}</span></div>`).join('')}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">${T.ciLatches}</p>` : ''}</section>
  <section class="section"><div class="head"><h2>${T.ciNetH}</h2><span class="faint">${nl ? T.ciNetSub(nl.bytes, nl.nand, nl.latch, nl.source === 'chain') : ''}</span></div>
    ${nl ? `<div class="netwrap">${netlistSvg(nl.els)}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">${nl.source === 'chain' ? `${T.ciDecoded}${nl.info ? T.ciInfo(CIRCUIT_ID, nl.info.nIn, nl.info.nOut, nl.info.nState, nl.info.gates) : ''}${nl.sameAsBuild ? T.ciSame : T.ciDiffers}` : h.esc(c.netlistError)}${T.ciDashed}</p>
      <details class="key"><summary>${T.ciRaw}</summary><p class="mono" style="word-break:break-all;font-size:12px">${nl.hex}</p></details>` : '<div class="skel" style="height:160px"></div>'}</section>
  <section class="section"><div class="head"><h2>${T.ciOkl}</h2></div>
    <div class="rows">
      <div class="row"><b>${T.ciTapeout}</b><span class="what mono">${link(`tx/${TAPEOUT_TX}`, TAPEOUT_TX)}</span><span class="why">${T.ciTx}</span></div>
      <div class="row"><b>${T.ciContract}</b><span class="what mono">${link(`address/${CIRCUITS}`, CIRCUITS)}</span><span class="why">${T.ciId(CIRCUIT_ID)}</span></div>
      ${h.scorecard ? `<div class="row"><b>${T.ciScorecard}</b><span class="what mono">${link(`address/${h.scorecard}`, h.scorecard)}</span><span class="why">${T.ciCalls}</span></div>` : ''}
    </div></section>`;
}
