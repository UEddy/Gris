// "Prove every case": batching (Multicall3, then a JSON-RPC batch, then one by one) and the comparison with the local
// simulator. The RPC is a fake that answers like the circuit (from the netlist), with optional wrong answers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeFunctionData, encodeAbiParameters, parseAbi, keccak256 } from 'viem';
import { allCases, compare, decodeStep, localCase, outLetter, proveAll, stepCall } from '../src/web/proof.ts';
import { builtInNetlist } from '../src/web/circuit.ts';
import { uptime } from '../src/web/nodepage.ts';

const ELS = builtInNetlist().els;
const PINS = { nIn: 5, nOut: 3, nState: 2 };
const CIRCUITS = '0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb';
const stepAbi = parseAbi(['function step(uint256 id, bytes state, bytes inputs) view returns (bytes, bytes)']);
const aggAbi = parseAbi(['function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[])']);
const hex = (n: number) => '0x' + n.toString(16).padStart(2, '0');

/** The circuit's answer to one step() call, as ABI-encoded (bytes, bytes). `flip` corrupts one case. */
function answer(data: string, flip?: (state: number, inputs: number) => boolean) {
  const { args } = decodeFunctionData({ abi: stepAbi, data: data as `0x${string}` });
  const state = parseInt((args[1] as string).slice(2, 4), 16), inputs = parseInt((args[2] as string).slice(2, 4), 16);
  let { out, next } = localCase(ELS, { state, inputs }, PINS);
  if (flip?.(state, inputs)) out = out === 1 ? 2 : 1;
  return encodeAbiParameters([{ type: 'bytes' }, { type: 'bytes' }], [hex(next) as `0x${string}`, hex(out) as `0x${string}`]);
}

function fakeRpc(opts: { multicallCode?: string; batch?: boolean; flip?: (s: number, i: number) => boolean; hang?: boolean }) {
  const log: string[] = [];
  const post = async (_url: string, body: any) => {
    if (opts.hang) throw new Error('timeout');
    if (Array.isArray(body)) {
      log.push(`batch ${body.length}`);
      if (!opts.batch) return { error: 'batch not supported' };
      return body.map((b) => ({ id: b.id, result: answer(b.params[0].data, opts.flip) })).reverse();   // out of order on purpose
    }
    const { method, params } = body;
    log.push(method);
    if (method === 'eth_blockNumber') return { result: '0x4970000' };
    if (method === 'eth_getCode') return { result: opts.multicallCode ?? '0x' };
    if (method === 'eth_call') {
      const data: string = params[0].data;
      if (data.startsWith('0x8a3fb6b3') || params[0].to === CIRCUITS && data.slice(0, 10) === '0x' + keccak256(new TextEncoder().encode('circuitInfo(uint256)')).slice(2, 10)) {
        return { result: encodeAbiParameters([{ type: 'uint32' }, { type: 'uint32' }, { type: 'uint32' }, { type: 'uint32' }], [5, 3, 2, 27]) };
      }
      if (params[0].to.toLowerCase() === '0xca11bde05977b3631167028862be2a173976ca11') {
        const { args } = decodeFunctionData({ abi: aggAbi, data: data as `0x${string}` });
        const items = (args[0] as any[]).map((c) => ({ success: true, returnData: answer(c.callData, opts.flip) as `0x${string}` }));
        return { result: encodeAbiParameters([{ type: 'tuple[]', components: [{ name: 'success', type: 'bool' }, { name: 'returnData', type: 'bytes' }] }], [items]) };
      }
      return { result: answer(data, opts.flip) };
    }
    return { error: { message: 'unknown' } };
  };
  return { post, log };
}

test('every case: 4 states x 32 input patterns = 128, state major', () => {
  const c = allCases(5, 2);
  assert.equal(c.length, 128);
  assert.deepEqual(c[0], { state: 0, inputs: 0 });
  assert.deepEqual(c[127], { state: 3, inputs: 31 });
  assert.equal(decodeStep(answer(stepCall(1, { state: 0, inputs: 31 }, 5, 2)), 3, 2).out, 1, 'all five pass at state 0: healthy');
  assert.equal(outLetter(1) + outLetter(2) + outLetter(4) + outLetter(3), 'HDX?');
});

test('without the canonical Multicall3 code, all 128 cases go as one JSON-RPC batch, and the answers are put back in order', async () => {
  const f = fakeRpc({ multicallCode: '0x6080', batch: true });
  const r = await proveAll({ rpcs: ['https://a'], circuits: CIRCUITS, circuitId: 1, els: ELS, post: f.post });
  assert.equal(r.via, 'json-rpc batch');
  assert.equal(r.block, 0x4970000);
  assert.deepEqual(r.pins, PINS, 'pin counts come from circuitInfo, not from the page');
  assert.equal(r.results.filter((x) => x.match).length, 128);
  assert.deepEqual(f.log.filter((x) => x.startsWith('batch')), ['batch 128']);
});

test('no batch support: one by one, still 128 of 128', async () => {
  const f = fakeRpc({ batch: false });
  const r = await proveAll({ rpcs: ['https://a'], circuits: CIRCUITS, circuitId: 1, els: ELS, post: f.post });
  assert.equal(r.via, 'one by one');
  assert.equal(r.results.length, 128);
  assert.ok(r.results.every((x) => x.match));
});

test('a wrong answer on chain is caught and marked, case by case', async () => {
  const f = fakeRpc({ batch: true, flip: (s, i) => s === 2 && i === 7 });
  const r = await proveAll({ rpcs: ['https://a'], circuits: CIRCUITS, circuitId: 1, els: ELS, post: f.post });
  const bad = r.results.filter((x) => !x.match);
  assert.deepEqual(bad.map((x) => [x.state, x.inputs]), [[2, 7]]);
  assert.notEqual(bad[0].chainOut, bad[0].localOut);
});

test('Multicall3 path: all 128 cases in one aggregate3 eth_call; fake code is refused unless trusted', async () => {
  const { isCanonicalMulticall } = await import('../src/web/proof.ts');
  assert.equal(isCanonicalMulticall('0x6080'), false, 'code that is not the canonical Multicall3 is not used');
  const f = fakeRpc({ multicallCode: '0x6080', batch: false });
  const r = await proveAll({ rpcs: ['https://a'], circuits: CIRCUITS, circuitId: 1, els: ELS, post: f.post, trustCode: () => true });
  assert.equal(r.via, 'multicall3');
  assert.equal(f.log.filter((x) => x === 'eth_call').length, 2, 'circuitInfo, then one aggregate3 for every case');
  assert.equal(r.results.filter((x) => x.match).length, 128);
  const cases = allCases(5, 2);
  assert.equal(compare(ELS, cases, cases.map((c) => decodeStep(answer(stepCall(1, c, 5, 2)), 3, 2)), PINS).length, 128);
});

test('an RPC that hangs is skipped for the next one in config.json', async () => {
  const bad = fakeRpc({ hang: true }), good = fakeRpc({ batch: true });
  const post = async (url: string, body: any, ms: number) => (url === 'https://slow' ? bad.post(url, body) : good.post(url, body));
  const r = await proveAll({ rpcs: ['https://slow', 'https://fast'], circuits: CIRCUITS, circuitId: 1, els: ELS, post, capMs: 50 });
  assert.equal(r.rpc, 'https://fast');
});

test('node uptime counts from the first record in the window; later gaps count as not up', () => {
  const rec = (epoch: number, verdict = 0) => ({ epoch, bits: 31, state: 0, verdict, objectsChecked: 6, objectsOk: 6, latencyMs: 500, writtenAt: epoch * 3600 });
  const empty = { epoch: 0, bits: 0, state: 0, verdict: 0, objectsChecked: 0, objectsOk: 0, latencyMs: 0, writtenAt: 0 };
  const h = [empty, empty, rec(10), rec(11), empty, rec(13, 1), rec(14)];
  const u = uptime(h);
  assert.deepEqual({ span: u.span, healthy: u.healthy, missed: u.missed, since: u.since }, { span: 5, healthy: 3, missed: 1, since: 10 });
  assert.equal(u.pct, 60);
});
