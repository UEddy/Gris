// Item 10 (research only: nothing is taped out). Builds the Gris verdict circuit, prints its full
// truth table, and checks my reading of step() against a real latch circuit already on X Layer.
// Keyless. Run: npm run 10
import { writeFileSync } from 'node:fs';
import { report, type Check } from './lib.ts';
import { call, plain } from './chain.ts';
import { Builder, decode, step, pack, unpack, hex } from './netlist.ts';

// ---- The verdict circuit ----
// Inputs (one node, one check round): 0 reachable, 1 recorded, 2 size match, 3 range hash match, 4 latency in band.
// State: a 2-bit count of consecutive failed rounds (q0, q1), saturating at 3.
// Next count n: all checks pass -> 0; otherwise q + 1, capped at 3.
//   n0 = fail AND (NOT q0 OR q1);  n1 = fail AND (q0 OR q1)
// Outputs (one-hot, from the next count): healthy (n = 0), degraded (n = 1 or 2), down (n = 3).
// So one failed round reads "degraded", three in a row read "down", one pass resets to "healthy".
const b = new Builder(5);
const q0 = b.latch(), q1 = b.latch();
const [r, c, s, h, l] = [0, 1, 2, 3, 4].map((i) => b.input(i));
const a3 = b.and(b.and(b.and(r, c), s), h);
const fail = b.nand(a3, l);                       // NOT (all five pass)
const n0 = b.and(fail, b.nand(q0, b.not(q1)));    // NAND(q0, NOT q1) = NOT q0 OR q1
const n1 = b.and(fail, b.or(q0, q1));
b.setD(q0, n0); b.setD(q1, n1);
const m = b.nand(n1, n0), p = b.nand(n1, m), q = b.nand(n0, m);
const hh = b.nand(b.not(n1), b.not(n0));
b.not(hh);                // output 0: healthy
b.nand(p, q);             // output 1: degraded (n1 XOR n0)
b.nand(m, m);             // output 2: down (n1 AND n0)
const NIN = 5, NOUT = 3;
const netlist = b.bytes();
const els = decode(netlist, NIN);
const nNand = els.filter((e) => e.op === 'nand').length, nLatch = els.filter((e) => e.op === 'latch').length;

const label = (o: number[]) => (o[0] ? 'healthy' : o[1] ? 'degraded' : o[2] ? 'down' : '?');
const table: Array<{ inputs: string; state: number; nextState: number; verdict: string; inputsHex: string; stateHex: string; newStateHex: string; outputsHex: string }> = [];
let oneHotOk = true, specOk = true;
for (let st = 0; st < 4; st++) {
  for (let x = 0; x < 32; x++) {
    const inputs = [0, 1, 2, 3, 4].map((i) => (x >> i) & 1);
    const state = [st & 1, (st >> 1) & 1];
    const [ns, out] = step(els, NIN, NOUT, inputs, state);
    if (out.reduce((a, v) => a + v, 0) !== 1) oneHotOk = false;
    const allPass = inputs.every(Boolean);
    const want = allPass ? 0 : Math.min(st + 1, 3);
    const got = ns[0] | (ns[1] << 1);
    if (got !== want || label(out) !== (want === 0 ? 'healthy' : want === 3 ? 'down' : 'degraded')) specOk = false;
    table.push({ inputs: inputs.join(''), state: st, nextState: got, verdict: label(out), inputsHex: hex(pack(inputs)), stateHex: hex(pack(state)), newStateHex: hex(pack(ns)), outputsHex: hex(pack(out)) });
  }
}
// Scenario: pass, fail, fail, fail, pass.
let st = [0, 0];
const scenario = [];
for (const allOk of [true, false, false, false, true]) {
  const inputs = allOk ? [1, 1, 1, 1, 1] : [1, 0, 1, 1, 1];
  const [ns, out] = step(els, NIN, NOUT, inputs, st);
  scenario.push({ inputs: inputs.join(''), verdict: label(out) });
  st = ns;
}
writeFileSync(new URL('../results/10-verdict-truth-table.json', import.meta.url), JSON.stringify({ netlistHex: hex(netlist), nIn: NIN, nOut: NOUT, nNand, nLatch, table }, null, 2) + '\n');

const checks: Check[] = [];
checks.push({ id: '10.netlist', question: 'the verdict netlist builds with forward-pointing latch d and outputs as the last 3 signals',
  request: 'local build (src/netlist.ts)', response: { netlistHex: hex(netlist), bytes: netlist.length, nNand, nLatch, nIn: NIN, nOut: NOUT }, pass: true,
  note: `${nNand} NAND + ${nLatch} LATCH, ${netlist.length} bytes` });
checks.push({ id: '10.truth-table', question: 'all 128 rows (32 inputs x 4 states) follow the rule and are one-hot', request: 'local simulation',
  response: { oneHotOk, specOk, rows: table.length, file: 'results/10-verdict-truth-table.json' }, pass: oneHotOk && specOk });
checks.push({ id: '10.scenario', question: 'pass, fail, fail, fail, pass reads healthy, degraded, degraded, down, healthy', request: 'local simulation',
  response: scenario, pass: scenario.map((x) => x.verdict).join(',') === 'healthy,degraded,degraded,down,healthy' });

// ---- Check my simulator against a real latch circuit on X Layer ----
// Cerebr processor (circuits contract) circuit #14 "Integrate-and-Fire Neuron": 2 inputs, 1 output, 17 NAND + 2 LATCH.
const CPU = '0xB04EB79D1A5EECaabAAfF7B77d7c27578EE693FF', ID = 14n;
const info = await call(CPU, 'circuitInfo(uint256)', ['uint256'], [ID], ['uint', 'uint', 'uint', 'uint']);
const nl = await call(CPU, 'netlist(uint256)', ['uint256'], [ID], ['bytes']);
const [cIn, cOut, cState] = (info.values ?? []).map(Number);
const remoteEls = decode(nl.values?.[0] as Uint8Array, cIn);
let agree = 0, total = 0;
const samples = [];
for (let sv = 0; sv < 1 << cState; sv++) {
  for (let x = 0; x < 1 << cIn; x++) {
    const inputs = Array.from({ length: cIn }, (_, i) => (x >> i) & 1);
    const state = Array.from({ length: cState }, (_, i) => (sv >> i) & 1);
    const [ns, out] = step(remoteEls, cIn, cOut, inputs, state);
    const r = await call(CPU, 'step(uint256,bytes,bytes)', ['uint256', 'bytes', 'bytes'], [ID, hex(pack(state)), hex(pack(inputs))], ['bytes', 'bytes']);
    const chainNs = unpack(r.values?.[0] as Uint8Array, cState), chainOut = unpack(r.values?.[1] as Uint8Array, cOut);
    total++;
    if (r.ok && chainNs.join('') === ns.join('') && chainOut.join('') === out.join('')) agree++;
    samples.push({ state: state.join(''), inputs: inputs.join(''), local: { ns: ns.join(''), out: out.join('') }, chain: { ns: chainNs.join(''), out: chainOut.join('') } });
  }
}
checks.push({ id: '10.step-matches-chain', question: 'my simulator matches on-chain step() for a real 2-latch circuit (Cerebr #14)',
  request: `eth_call ${CPU} circuitInfo(14), netlist(14), step(14, state, inputs) for every state and input`,
  response: plain({ circuitInfo: info.values, agree, total, samples }), pass: total > 0 && agree === total, note: `${agree}/${total} combinations agree` });

report('10-verdict-circuit', checks, { netlistHex: hex(netlist) });

// ---- Live fees for the call plan (read only) ----
const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const deployFee = await call(FACTORY, 'deployFee()', [], [], ['uint']);
const protocolFee = await call(FACTORY, 'protocolFee()', [], [], ['uint']);
const tapeoutFee = await call(CPU, 'TAPEOUT_FEE()', [], [], ['uint']);
const fees = plain({ factory: FACTORY, deployFeeWei: deployFee.values?.[0], mintProtocolFeeWei: protocolFee.values?.[0], tapeoutFeeWeiOnCerebr: tapeoutFee.values?.[0], readAt: new Date().toISOString() });
console.log('live fees:', JSON.stringify(fees));
writeFileSync(new URL('../results/10-fees.json', import.meta.url), JSON.stringify(fees, null, 2) + '\n');
