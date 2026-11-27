// The Gris MCP server, end to end through the official MCP client and the SDK's in-memory transport,
// against the same fake nodes as the engine tests and a fake chain. Nothing here touches the network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/client';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { createGrisServer } from '../src/mcp/server.ts';
import { guardedFetch, liveDeps, redactKey, type Deps } from '../src/mcp/tools.ts';
import { sel } from '../src/engine/chain.ts';
import type { Rpc } from '../src/engine/chain.ts';
import { FakeNetwork, HOSTS, SERVERS3, encryptedFile } from './fakes.ts';

const NOW = 1_795_000_000;
const SC = '0x' + 'd9'.repeat(20);
const w = (v: bigint | number) => BigInt(v).toString(16).padStart(64, '0');
const addr = (a: string) => '0'.repeat(24) + a.slice(2).toLowerCase();

/** A fake X Layer: package quotas, the scorecard and the registry, answered by function selector. */
function fakeChain(opts: { cutoffOn?: string } = {}): Rpc {
  const r = (hex: string) => ({ result: '0x' + hex });
  return async (_m, params: any) => {
    const data: string = params[0].data;
    const s = data.slice(0, 10);
    const arg = (i: number) => BigInt('0x' + data.slice(10 + i * 64, 74 + i * 64));
    if (s === sel('lastEpoch()')) return r(w(498820));
    if (s === sel('batchCount()')) return r(w(47));
    if (s === sel('verdictCircuits()')) return r(addr('0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb'));
    if (s === sel('verdictCircuitId()')) return r(w(1));
    if (s === sel('watcher()')) return r(addr('0x8781A2B6eD3efBFA325edA07E2505db0c4A22405'));
    if (s === sel('history(uint64,uint32,uint32)')) {
      const node = arg(0), from = Number(arg(1)), count = Number(arg(2));
      const recs = Array.from({ length: count }, (_, i) => [from + i, 31, 0, node === 6n && i === count - 1 ? 1 : 0, 6, 6, 500, NOW].map(w).join('')).join('');
      return r(w(32) + w(count) + recs);
    }
    if (s === sel('inGoodStanding(uint64)')) return r(w(1));
    if (s === sel('getStake(uint64)')) return r(w(0) + w(0) + w(1));
    if (s === sel('getCutoff(uint64)')) return r(opts.cutoffOn && arg(0) === BigInt(opts.cutoffOn) ? w(NOW - 3600) + w(NOW + 2 * 86400) + w(1) : w(0) + w(0) + w(0));
    // quotaOf(operator, circuit): operator 1 has a package until NOW + 30 days
    return r(arg(0) === 1n ? w(2147483648) + w(NOW + 30 * 86400) : w(0) + w(0));
  };
}

async function connect(deps: Partial<Deps>) {
  const server = createGrisServer({ ...liveDeps(), now: () => NOW, scorecard: () => SC, ...deps } as Deps);
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'gris-test', version: '1.0.0' });
  await client.connect(b);
  return client;
}
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const res = await c.callTool({ name, arguments: args });
  return { res, json: res.isError ? null : JSON.parse((res.content as any)[0].text) };
};

test('four tools, all read-only, and every description says the owner actions are not here', async () => {
  const c = await connect({ rpc: fakeChain() });
  const { tools } = await c.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(), ['check_link', 'cutoff_status', 'network_coverage', 'node_scorecards']);
  for (const t of tools) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    assert.equal(t.annotations?.destructiveHint, false, t.name);
    assert.match(t.description!, /Read-only: it cannot sign, repair, subscribe/);
    assert.match(t.description!, /Do not offer to do them/);
  }
});

test('check_link: verdict, coverage and countdowns, and the share link key never comes back', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(1.2 * 1024 * 1024, 'report.pdf');
  net.putAll(HOSTS.slice(0, 3), f.items);
  net.remove(HOSTS[2], f.chunkHashes[0]);
  const c = await connect({ fetch: net.fetch, rpc: fakeChain(), servers: SERVERS3 });
  const { res, json } = await call(c, 'check_link', { link: f.link });
  assert.equal(res.isError, undefined);
  const file = json.files[0];
  assert.equal(file.name, 'report.pdf');
  assert.equal(file.verdict, 'Thin');
  assert.equal(file.healthyCopies, 2);
  assert.deepEqual(file.coverage.map((n: any) => [n.node, n.state]), [[HOSTS[0], 'ok'], [HOSTS[1], 'ok'], [HOSTS[2], 'missing']]);
  const n1 = json.countdowns.find((n: any) => n.node === HOSTS[0]);
  assert.deepEqual(n1.packageExpiry, { at: new Date((NOW + 30 * 86400) * 1000).toISOString().slice(0, 10), daysLeft: 30 });
  assert.match(json.ownerOnly, /needs the owner's signature/);
  const key = /#k=([A-Za-z0-9_-]+)/.exec(f.link)![1];
  const text = (res.content as any)[0].text as string;
  assert.ok(!text.includes(key) && !text.includes('#k=') && !text.includes(f.link), 'the key is not in the result');
});

test('check_link: all copies present is Alive; a bad input is an answer, not a crash', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(300 * 1024, 'ok.txt');
  net.putAll(HOSTS.slice(0, 3), f.items);
  const c = await connect({ fetch: net.fetch, rpc: fakeChain(), servers: SERVERS3 });
  assert.equal((await call(c, 'check_link', { link: f.link })).json.files[0].verdict, 'Alive');
  const bad = await call(c, 'check_link', { link: 'hello' });
  assert.equal(bad.json.ok, false);
});

test('node_scorecards: grades from the scorecard, the record count and the grading circuit', async () => {
  const c = await connect({ rpc: fakeChain() });
  const { json } = await call(c, 'node_scorecards');
  assert.equal(json.recordsWritten, 47);
  assert.equal(json.lastEpoch, 498820);
  assert.equal(json.lastEpochUtc, '2026-11-27 04:00');
  assert.deepEqual(json.gradedBy.circuitsContract.toLowerCase(), '0x06ba166258a89a26801c57193c4c3bb21bbeacdb');
  assert.equal(json.gradedBy.circuitId, 1);
  assert.deepEqual(json.nodes.map((n: any) => [n.node, n.grade]), [[HOSTS[0], 'healthy'], [HOSTS[1], 'degraded'], [HOSTS[2], 'healthy'], [HOSTS[3], 'healthy'], [HOSTS[4], 'healthy']]);
  assert.equal(json.nodes[0].healthyRoundsInLast24, '24 of 24');
});

test('network_coverage: the dashboard snapshot, with the 2 single-node apps', async () => {
  const c = await connect({ rpc: fakeChain() });
  const { json } = await call(c, 'network_coverage');
  assert.equal(json.apps, 25);
  assert.equal(json.singleNodeApps.length, 2);
  assert.ok(json.singleNodeApps.every((a: any) => a.nodes[0] === 'relay1.taperelay.com'));
});

test('cutoff_status: none proposed, then one proposed on relay2', async () => {
  let c = await connect({ rpc: fakeChain() });
  let { json } = await call(c, 'cutoff_status');
  assert.match(json.summary, /^No cutoff proposed on any node/);
  c = await connect({ rpc: fakeChain({ cutoffOn: '6' }) });
  ({ json } = await call(c, 'cutoff_status'));
  assert.equal(json.summary, 'A cutoff is proposed for relay2.taperelay.com.');
  assert.equal(json.nodes[1].daysUntilExecutable, 2);
});

test('untrusted responses: oversized bodies and slow nodes are refused, and a tool error is an error result', async () => {
  const big = guardedFetch((async () => new Response(new Uint8Array(3 * 1024 * 1024))) as any, 2 * 1024 * 1024);
  await assert.rejects(big('https://x'), { code: 'too-large' });
  const declared = guardedFetch((async () => new Response('x', { headers: { 'content-length': String(10 ** 9) } })) as any, 1024);
  await assert.rejects(declared('https://x'), { code: 'too-large' });
  // A node that never answers. The held timer stands in for the open socket a real request keeps.
  const slow = guardedFetch(((_: any, init: any) => new Promise((_res, rej) => { const hold = setTimeout(() => {}, 5000); init.signal.addEventListener('abort', () => { clearTimeout(hold); rej(init.signal.reason); }); })) as any, 1024, 50);
  await assert.rejects(slow('https://x'));
  const c = await connect({ rpc: (async () => { throw new Error('rpc down'); }) as Rpc });
  const { res } = await call(c, 'node_scorecards');
  assert.equal(res.isError, true);
  assert.match((res.content as any)[0].text, /^Gris could not answer/);
});

test('redactKey removes a share link key from any field', () => {
  const raw = 'https://www.taperelay.com/f/1.2.0.tape/abc#k=SECRETKEY123';
  assert.deepEqual(redactKey({ a: 'x SECRETKEY123 y', b: [raw] }, raw), { a: 'x [key removed] y', b: ['https://www.taperelay.com/f/1.2.0.tape/abc#k=[key removed]'] });
});
