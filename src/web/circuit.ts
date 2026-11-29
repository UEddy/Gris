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

export const CIRCUITS = '0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb';
export const CIRCUIT_ID = 1;
export const CIRCUIT_NAME = '1.2.449';
export const TAPEOUT_TX = '0x15ae084640ae7079ad20cf4bf3385d7281673b84afaf05e9695f0669e9458302';
const OKLINK = 'https://www.oklink.com/x-layer';
const N_IN = 5, N_OUT = 3;

export const INPUTS = [
  ['reachable', 'the node answers /v1/info and every HEAD request'],
  ['recorded', 'the node still records every block under the app (the owner\'s signed listing; the keyless watcher counts this as passed and says so)'],
  ['right size', 'every block has the size its name says'],
  ['right bytes', 'the sampled blocks hash to their names'],
  ['fast enough', 'the median HEAD answer is 3,000 ms or less'],
] as const;
const VERDICT = ['healthy', 'degraded', 'down'];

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
  const names = ['reachable', 'recorded', 'right size', 'right bytes', 'fast enough'];
  const outNames = ['healthy', 'degraded', 'down'];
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
    boxes += `<g class="in"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text x="${p.x - 8}" y="${p.y + 4}" text-anchor="end">${names[i]}</text><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">in ${i}</text></g>`;
  }
  let li = 0;
  els.forEach((e, k) => {
    const sig = first + k, p = pos.get(sig)!;
    if (e.op === 'latch') boxes += `<g class="latch"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">LATCH q${li++}</text></g>`;
    else {
      const o = outs.has(sig) ? sig - (first + els.length - N_OUT) : -1;
      boxes += `<g class="${o >= 0 ? 'out' : 'nand'}"><rect x="${p.x}" y="${p.y - boxH / 2}" width="${boxW}" height="${boxH}" rx="6"/><text class="t" x="${p.x + boxW / 2}" y="${p.y + 4}" text-anchor="middle">NAND</text>${o >= 0 ? `<text x="${p.x + boxW + 8}" y="${p.y + 4}">${outNames[o]}</text>` : ''}</g>`;
    }
  });
  return `<svg class="netlist" viewBox="0 0 ${W} ${H}" role="img" aria-label="The verdict circuit: 5 inputs, 2 latches, 25 NAND gates, 3 outputs"><g class="w">${wires}</g>${boxes}</svg>`;
}

// ---------- prove every case ----------

const OUT_WORD = ['', 'healthy', 'degraded', '', 'down'];
function proofSection(c: CircuitState, esc: (s: unknown) => string): string {
  const p = c.proof, r = p.result;
  const n = r ? r.results.length : 128, ok = r ? r.results.filter((x) => x.match).length : 0;
  const head = p.state === 'running' ? '<p class="muted" style="margin:0"><span class="skel">Running every case through step() on X Layer…</span></p>'
    : p.state === 'error' ? `<p class="bad-t" style="margin:0">Could not prove just now: ${esc(p.error)}. Try again.</p>`
    : !r ? '<p class="muted" style="margin:0">Runs every (state, input) case through the circuit\'s own <span class="mono">step()</span> on X Layer, read-only, and compares each answer with this page\'s simulator.</p>'
    : `<div class="proof-big ${ok === n ? '' : 'bad'}"><b>${ok} of ${n}</b> match on X Layer</div>
       <p class="faint" style="margin:6px 0 0;font-size:13px">Block ${r.block.toLocaleString('en')}, ${r.ms.toLocaleString('en')} ms, ${r.via === 'multicall3' ? 'one eth_call through Multicall3' : r.via}, from ${esc(r.rpc.replace(/^https:\/\//, ''))}. Pins read from circuitInfo(1): ${r.pins.nIn} inputs, ${r.pins.nOut} outputs, ${r.pins.nState} state bits.</p>`;
  const grid = r ? `<div class="pgrid" role="table" aria-label="Every case: one row per state, one cell per input pattern">
      <div class="pg-row pg-h" role="row"><span role="columnheader">state</span><span class="pg-cells">${Array.from({ length: 2 ** r.pins.nIn }, (_, i) => `<i role="columnheader" title="inputs ${i.toString(2).padStart(r.pins.nIn, '0').split('').reverse().join('')}">${i % 8 === 0 ? i : ''}</i>`).join('')}</span></div>
      ${Array.from({ length: 2 ** r.pins.nState }, (_, st) => `<div class="pg-row" role="row"><span role="rowheader">${st}</span><span class="pg-cells">${r.results.filter((x) => x.state === st).map((x) => `<i class="o${x.chainOut} ${x.match ? '' : 'miss'}" title="state ${x.state}, inputs ${x.inputs.toString(2).padStart(r.pins.nIn, '0').split('').reverse().join('')} (reachable to fast enough): ${OUT_WORD[x.chainOut] || '?'}, next state ${x.chainNext}${x.match ? '' : ` (simulator: ${OUT_WORD[x.localOut] || '?'}, next ${x.localNext})`}">${outLetter(x.chainOut)}<small>${x.chainNext}</small></i>`).join('')}</span></div>`).join('')}
    </div>
    <p class="faint" style="margin:8px 0 0;font-size:12.5px">Each cell is one case: the letter is the circuit's output on chain (H healthy, D degraded, X down), the small number the next state. Column 31 is all five checks passing. A mismatch with the simulator would be red.</p>
    <details class="key"><summary>All ${n} cases as a table</summary><div class="tbl ptable"><div class="tr th"><span>State</span><span>Inputs</span><span>Outputs (chain)</span><span>Next state</span><span></span></div>${r.results.map((x) => `<div class="tr ${x.match ? '' : 'miss'}"><span class="num">${x.state}</span><span class="mono">${Array.from({ length: r.pins.nIn }, (_, i) => (x.inputs >> i) & 1).join(' ')}</span><span class="mono">${Array.from({ length: r.pins.nOut }, (_, i) => (x.chainOut >> i) & 1).join(' ')} ${OUT_WORD[x.chainOut] || '?'}</span><span class="num">${x.chainNext}</span><span class="${x.match ? 'ok-t' : 'bad-t'}">${x.match ? 'matches' : `simulator says ${OUT_WORD[x.localOut] || '?'}, ${x.localNext}`}</span></div>`).join('')}</div></details>` : '';
  return `<section class="section"><div class="head"><h2>Prove every case</h2><span class="faint">no wallet, no transaction</span></div>
    ${head}
    ${r ? '<p style="margin:12px 0 0">This proves the grading rule is fixed on chain: anyone can run every possible case through the same circuit and get the same answers.</p>' : ''}
    ${grid}
    <div class="actions"><button class="btn primary" data-act="prove" ${p.state === 'running' ? 'disabled' : ''}>${r ? 'Prove again' : 'Prove every case'}</button></div></section>`;
}

// ---------- the view ----------

export function viewCircuit(c: CircuitState, h: { esc: (s: unknown) => string; scorecard: string | null; short: (s: string) => string }): string {
  const nl = c.netlist;
  const tt = nl ? ruleTable(nl.els) : null;
  const link = (path: string, text: string) => `<a href="${OKLINK}/${path}" target="_blank" rel="noopener">${text}</a>`;
  const r = c.rerun;
  const rerunBody = r.state === 'idle' ? '<p class="muted" style="margin:0">Reads the latest record for each node from the scorecard, feeds its five inputs and the previous state to the circuit\'s <span class="mono">step()</span> with a read-only call, and compares the answer with the stored grade.</p>'
    : r.state === 'running' ? '<p class="muted" style="margin:0"><span class="skel">Reading the scorecard and calling step() on X Layer…</span></p>'
    : r.state === 'error' ? `<p class="bad-t" style="margin:0">Could not rerun just now: ${h.esc(r.error)}. Try again.</p>`
    : `<div class="tbl rerun"><div class="tr th"><span>Node</span><span>Inputs</span><span>State in</span><span>Circuit says</span><span>Scorecard says</span><span></span></div>${r.rows.map((x) => `<div class="tr"><span><b>${h.short(x.host)}</b></span><span class="mono">${[0, 1, 2, 3, 4].map((i) => (x.bits >> i) & 1).join(' ')}</span><span class="num">${x.prevState}</span><span>${VERDICT[x.outVerdict] ?? '?'} <span class="faint num">(state ${x.outState})</span></span><span>${VERDICT[x.recVerdict]} <span class="faint num">(state ${x.recState})</span></span><span class="${x.matches ? 'ok-t' : 'bad-t'}">${x.matches ? 'matches' : 'does not match'}</span></div>`).join('')}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">Epoch ${r.epoch} (${new Date(r.epoch * 3600 * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC). Inputs in order: reachable, recorded, right size, right bytes, fast enough. ${r.rows.every((x) => x.matches) ? `All ${r.rows.length} match.` : 'A mismatch would mean the scorecard did not store what the circuit says.'}</p>`;
  return `<p class="kicker">Independent proof · live</p><h1>The grade comes from a circuit, not from Gris.</h1>
  <p class="lede">Gris only reports five yes-or-no checks per node. A TapeOut circuit on X Layer, <span class="mono">${CIRCUIT_NAME}</span>, turns them into the grade, inside the scorecard contract. Anyone can call the same circuit and get the same answer.</p>
  ${proofSection(c, h.esc)}
  <section class="section"><div class="head"><h2>Rerun it yourself</h2><span class="faint">no wallet, no transaction</span></div>
    ${rerunBody}
    <div class="actions"><button class="btn primary" data-act="rerun" ${r.state === 'running' ? 'disabled' : ''}>${r.state === 'done' ? 'Rerun again' : 'Rerun the latest epoch'}</button></div></section>
  <section class="section"><div class="head"><h2>Five inputs, one grade</h2></div>
    <div class="rows">${INPUTS.map(([n, w], i) => `<div class="row"><b>${n}</b><span class="what muted">${h.esc(w)}</span><span class="why mono">in ${i}</span></div>`).join('')}
      <div class="row"><b>output</b><span class="what">healthy, degraded or down: exactly one of the three is on</span><span class="why mono">3 out</span></div></div></section>
  <section class="section"><div class="head"><h2>The rule</h2><span class="faint">${tt ? `computed from the netlist over all 128 rows${tt.consistent ? '' : ' (inconsistent!)'}` : ''}</span></div>
    <p style="margin:0 0 12px;font-size:17px">All five pass: <b>healthy</b>, and the failure count resets. One failed round: <b class="warn-t">degraded</b>. Three failed rounds in a row: <b class="bad-t">down</b>. One good round brings it back to healthy.</p>
    ${tt ? `<div class="tbl rule"><div class="tr th"><span>Failed rounds before</span><span>This round</span><span>Failed rounds after</span><span>Grade</span><span class="faint">rows</span></div>${tt.rows.map((x) => `<div class="tr"><span class="num">${x.state}</span><span>${x.pass ? 'all five pass' : 'any check fails'}</span><span class="num">${x.next}</span><span class="${x.out === 0 ? '' : x.out === 1 ? 'warn-t' : 'bad-t'}">${VERDICT[x.out]}</span><span class="faint num">${x.count}</span></div>`).join('')}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">The two latches hold the failure count (0 to 3), lowest bit first. "Any check fails" covers 31 input patterns; each one gives the same answer.</p>` : ''}</section>
  <section class="section"><div class="head"><h2>The netlist, as taped out</h2><span class="faint">${nl ? `${nl.bytes} bytes · ${nl.nand} NAND · ${nl.latch} LATCH · ${nl.source === 'chain' ? 'read from the tapeout transaction' : 'built-in copy, the chain could not be read'}` : ''}</span></div>
    ${nl ? `<div class="netwrap">${netlistSvg(nl.els)}</div>
      <p class="faint" style="margin:10px 0 0;font-size:13px">${nl.source === 'chain' ? `Decoded from the calldata of the tapeout transaction. ${nl.info ? `circuitInfo(${CIRCUIT_ID}) on the circuits contract: ${nl.info.nIn} inputs, ${nl.info.nOut} outputs, ${nl.info.nState} state bits, ${nl.info.gates} gates. ` : ''}${nl.sameAsBuild ? 'It is byte for byte the netlist in this site\'s code (src/engine/verdict.ts).' : 'It differs from the netlist in this site\'s code.'}` : h.esc(c.netlistError)} Dashed lines feed the latches for the next round.</p>
      <details class="key"><summary>The raw netlist (hex)</summary><p class="mono" style="word-break:break-all;font-size:12px">${nl.hex}</p></details>` : '<div class="skel" style="height:160px"></div>'}</section>
  <section class="section"><div class="head"><h2>On OKLink</h2></div>
    <div class="rows">
      <div class="row"><b>Tapeout</b><span class="what mono">${link(`tx/${TAPEOUT_TX}`, TAPEOUT_TX)}</span><span class="why">transaction</span></div>
      <div class="row"><b>Circuits contract</b><span class="what mono">${link(`address/${CIRCUITS}`, CIRCUITS)}</span><span class="why">circuit id ${CIRCUIT_ID}</span></div>
      ${h.scorecard ? `<div class="row"><b>Scorecard</b><span class="what mono">${link(`address/${h.scorecard}`, h.scorecard)}</span><span class="why">calls step() each write</span></div>` : ''}
    </div></section>`;
}
