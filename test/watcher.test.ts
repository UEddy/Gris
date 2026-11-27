import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, readFileSync as rf } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { epochOf, epochStart, gapsBetween, buildBatch, packBits, evidenceOf } from '../src/watcher/epoch.ts';
import { decodeCutoffLogs, cutoffMessage, CUTOFF_TOPICS } from '../src/watcher/cutoff.ts';
import { diffAlerts, telegramSink } from '../src/watcher/alerts.ts';
import { calldataFor, isLocalFork, writeToMainnet, appendLog } from '../src/watcher/writer.ts';
import { configFrom, run } from '../src/watcher/main.ts';
import type { FileReport } from '../src/engine/types.ts';

test('epochs: number, start, and the gaps between two epochs', () => {
  assert.equal(epochOf(7199, 3600), 1);
  assert.equal(epochStart(2, 3600), 7200);
  assert.equal(gapsBetween(null, 10), null);
  assert.equal(gapsBetween(9, 10), null);
  assert.deepEqual(gapsBetween(5, 10), { from: 6, to: 9 });
});

const cell = (host: string, state: any, ms = 200) => ({ host, state, recorded: null, head: { status: 200, length: 1, ms, error: null } });
const rep = (cells: any[], expected: string[]) => ({ cells, perNode: [...new Set(cells.map((c) => c.host))].map((h) => ({ host: h, expected: expected.includes(h) })) } as unknown as FileReport);

test('buildBatch grades tested nodes from their cells and untested nodes on reachability only', () => {
  const nodes = [
    { host: 'a', operatorId: '1', reachable: true, infoMs: 100 },
    { host: 'b', operatorId: '6', reachable: true, infoMs: 100 },
    { host: 'c', operatorId: '7', reachable: false, infoMs: 15000 },
    { host: 'd', operatorId: null, reachable: true, infoMs: 100 },
  ];
  const rows = buildBatch(nodes, [rep([cell('a', 'ok'), cell('a', 'ok'), cell('b', 'missing')], ['a', 'b'])], { b: 2 });
  assert.equal(rows.length, 3, 'a node without an operator id is left out');
  const [a, b, c] = rows;
  assert.deepEqual([a.tested, a.record.bits, a.record.objectsChecked, a.record.objectsOk, a.localVerdict], [true, 31, 2, 2, 'healthy']);
  assert.equal(b.record.bits, 31 - 4); // size match fails on a missing object
  assert.equal(b.localVerdict, 'down');  // previous count 2 + 1 = 3
  assert.deepEqual([c.tested, c.record.objectsChecked, c.bits.reachable, c.bits.latencyInBand, c.localVerdict], [false, 0, false, false, 'degraded']);
  assert.equal(a.record.node, 1n);
});

test('packBits follows the circuit input order', () => {
  assert.equal(packBits({ reachable: true, recorded: false, sizeMatch: true, hashMatch: false, latencyInBand: true }), 1 + 4 + 16);
});

test('evidence is the SHA-256 of the canonical JSON, BigInts included', () => {
  const a = evidenceOf({ x: 1n, y: 'z' }), b = evidenceOf({ x: 1n, y: 'z' });
  assert.equal(a.sha256, b.sha256);
  assert.equal(a.json, '{"x":"1","y":"z"}');
  assert.match(a.sha256, /^0x[0-9a-f]{64}$/);
});

test('cutoff logs recorded on the Phase 2 fork decode into the right events and messages', () => {
  const fork = JSON.parse(readFileSync(new URL('../spikes/results/2-fork-cutoff.json', import.meta.url), 'utf8'));
  const logs = fork.steps.filter((s: any) => s.ok).flatMap((s: any, i: number) => s.logs.map((l: any) => ({ topics: [l.topic0, ...l.topics], data: l.data, blockNumber: '0x' + (100 + i).toString(16), transactionHash: '0x' + String(i).padStart(64, '0') })));
  const ev = decodeCutoffLogs(logs, { 100: fork.opened.cutoff.proposedAt });
  assert.deepEqual(ev.map((e) => e.kind), ['proposed', 'executed', 'cancelled']);
  assert.ok(ev.every((e) => e.operatorId === '1'));
  assert.equal(ev[0].executableAt, fork.opened.cutoff.executableAt);
  assert.equal(ev[0].evidence, '0x' + '11'.repeat(32));
  const msg = cutoffMessage(ev[0], (id) => (id === '1' ? 'relay1.taperelay.com' : null));
  assert.match(msg, /^A forced cutoff was proposed on operator 1 \(relay1\.taperelay\.com\)\. The TapeRelay arbiter can execute it from \d{4}-\d\d-\d\d \d\d:\d\d UTC\./);
  assert.match(cutoffMessage(ev[1], () => null), /was executed: the node is leaving TapeRelay now/);
  assert.match(cutoffMessage(ev[2], () => null), /was cancelled/);
  assert.equal(decodeCutoffLogs([{ topics: ['0x' + 'ab'.repeat(32)], data: '0x', blockNumber: '0x1', transactionHash: '0x1' }]).length, 0);
  assert.equal(Object.keys(CUTOFF_TOPICS).length, 3);
});

test('diffAlerts reports verdict changes, lost copies and first-seen problems only', () => {
  const labels = { f: 'Whitepaper' };
  assert.deepEqual(diffAlerts(null, { verdicts: { a: 'healthy' }, copies: { f: 3 }, labels }), []);
  assert.deepEqual(diffAlerts(null, { verdicts: { a: 'down' }, copies: { f: 1 }, labels }).map((x) => x.text), ['a is down.', 'Whitepaper has only 1 healthy copy.']);
  const prev = { verdicts: { a: 'healthy' }, copies: { f: 3 } };
  assert.deepEqual(diffAlerts(prev, { verdicts: { a: 'degraded' }, copies: { f: 2 }, labels }).map((x) => x.text), ['a is now degraded (was healthy).', 'Whitepaper lost a copy: 2 healthy copies left (was 3).']);
  assert.deepEqual(diffAlerts(prev, { verdicts: { a: 'healthy' }, copies: { f: 3 }, labels }), []);
});

test('telegram: off without env; posts the alert; never prints the token', async () => {
  assert.equal(telegramSink({}), null);
  const calls: Array<{ url: string; body: any }> = [];
  const f = (async (url: any, init: any) => { calls.push({ url: String(url), body: JSON.parse(init.body) }); return new Response('{}', { status: 200 }); }) as typeof fetch;
  const sink = telegramSink({ TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '42' }, f)!;
  const errors: string[] = [];
  const orig = console.error; console.error = (...a: unknown[]) => { errors.push(a.join(' ')); };
  await sink({ at: 'now', kind: 'x', text: 'relay1 is down.' });
  const bad = telegramSink({ TELEGRAM_BOT_TOKEN: 'secret-token', TELEGRAM_CHAT_ID: '42' }, (async () => { throw new Error('boom secret-token'); }) as typeof fetch)!;
  await bad({ at: 'now', kind: 'x', text: 'y' });
  console.error = orig;
  assert.equal(calls[0].url, 'https://api.telegram.org/botsecret-token/sendMessage');
  assert.deepEqual(calls[0].body, { chat_id: '42', text: 'Gris: relay1 is down.', disable_web_page_preview: true });
  assert.ok(errors.every((e) => !e.includes('secret-token')), 'the token never reaches the log');
});

test('calldata uses the writeEpoch selector of the deployed contract', () => {
  const sig = 'writeEpoch(uint32,(uint64,uint8,uint32,uint32,uint32)[],bytes32)';
  const sel = '0x' + Buffer.from(keccak_256(new TextEncoder().encode(sig))).toString('hex').slice(0, 8);
  const data = calldataFor({ epoch: 7, records: [{ node: 1n, bits: 31, objectsChecked: 3, objectsOk: 3, latencyMs: 200 }], evidence: ('0x' + '00'.repeat(32)) as `0x${string}` });
  assert.equal(data.slice(0, 10), sel);
});

test('dry-run only writes to a local fork; mainnet needs both the key and the explicit flag', async () => {
  assert.equal(await isLocalFork('https://rpc.xlayer.tech'), false);
  assert.equal(await isLocalFork('http://127.0.0.1:1'), false, 'localhost that is not an Anvil node is refused');
  const w = { epoch: 1, records: [], evidence: ('0x' + '00'.repeat(32)) as `0x${string}` };
  await assert.rejects(writeToMainnet('https://rpc.xlayer.tech', '0x0000000000000000000000000000000000000001', w, {}), /GRIS_I_UNDERSTAND_THIS_SPENDS_OKB/);
  await assert.rejects(writeToMainnet('https://rpc.xlayer.tech', '0x0000000000000000000000000000000000000001', w, { GRIS_I_UNDERSTAND_THIS_SPENDS_OKB: 'yes' }), /WATCHER_PRIVATE_KEY/);
  assert.equal(configFrom([], {}).mode, 'dry-run', 'the default is a dry run');
  await assert.rejects(run(['--mainnet', '--data', mkdtempSync(join(tmpdir(), 'gris-'))], {}), /refusing to start in mainnet mode/);
});

test('appendLog writes one JSON line per entry', () => {
  const p = join(mkdtempSync(join(tmpdir(), 'gris-')), 'x', 'log.jsonl');
  appendLog(p, { a: 1n }); appendLog(p, { b: 2 });
  assert.deepEqual(rf(p, 'utf8').trim().split('\n').map((l) => JSON.parse(l)), [{ a: '1' }, { b: 2 }]);
});

test('alert text never cuts an address or hash in half', async () => {
  const { clip } = await import('../src/watcher/alerts.ts');
  const sc = '0xD99BBb647770e78AD7139F005c6900afB5fbdc02', w = '0x8781A2B6eD3efBFA325edA07E2505db0c4A22405';
  const long = `Execution reverted for an unknown reason. Request Arguments: from: ${w} to: ${sc} data: 0x${'ab'.repeat(300)}`;
  for (const n of [60, 100, 130, 160, 400]) {
    const out = clip(long, n);
    for (const a of [sc, w]) { const i = out.indexOf(a.slice(0, 12)); if (i >= 0) assert.ok(out.includes(a), `cut ${a} at ${n}: ${out}`); }
    assert.ok(!/0x[0-9a-fA-F]{1,39}(\s|$)/.test(out.replace(/0x[0-9a-fA-F]{40,}/g, '')), `partial hex at ${n}`);
  }
  assert.equal(clip('short', 100), 'short');
});

test('mainnet gas limit has headroom and revert reasons are named', async () => {
  const { withHeadroom, revertReason } = await import('../src/watcher/writer.ts');
  assert.equal(withHeadroom(647084n), 841209n);
  assert.ok(withHeadroom(640831n) > 640831n * 12n / 10n);
  const { BaseError } = await import('viem');
  assert.match(revertReason({ shortMessage: 'Execution reverted for an unknown reason.', walk: () => undefined }), /unknown reason/);
  const { encodeErrorResult } = await import('viem');
  const { SCORECARD_ABI } = await import('../src/watcher/abi.ts');
  const data = encodeErrorResult({ abi: SCORECARD_ABI, errorName: 'EpochNotAfterLast', args: [498823, 498823] });
  const e = new BaseError('x', { cause: Object.assign(new Error('rpc'), { data }) as any });
  assert.equal(revertReason(e), 'EpochNotAfterLast(498823, 498823)');
});
