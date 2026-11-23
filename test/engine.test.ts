import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkInput } from '../src/engine/index.ts';
import { main, parseArgs, formatCheck } from '../src/cli/main.ts';
import type { Rpc } from '../src/engine/chain.ts';
import { FakeNetwork, HOSTS, SERVERS3, encryptedFile } from './fakes.ts';

const NOW = 1_795_000_000;
// A fake chain: quotaOf answers "2 GiB until NOW + 30 days" for operator 1 and nothing for the others.
const fakeRpc: Rpc = async (_m, params: any) => {
  const data: string = params[0].data;
  const op = BigInt('0x' + data.slice(10, 74));
  const w = (v: bigint | number) => BigInt(v).toString(16).padStart(64, '0');
  return { result: '0x' + (op === 1n ? w(2147483648) + w(NOW + 30 * 86400) : w(0) + w(0)) };
};

test('checkInput: share link end to end, with nodes, package countdown and verdicts', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(1.2 * 1024 * 1024, 'report.pdf');
  net.putAll(HOSTS.slice(0, 3), f.items);
  net.remove(HOSTS[2], f.chunkHashes[0]);
  const r = await checkInput(f.link, { fetch: net.fetch, rpc: fakeRpc, servers: SERVERS3, now: NOW, epoch: 0, sampleSize: 10 });
  assert.equal(r.input.kind, 'share-link');
  assert.equal(r.files.length, 1);
  assert.equal(r.files[0].healthyCopies, 2);
  assert.equal(r.summary, 'Your file has at least 2 healthy copies, but is missing a copy on one of its nodes.');
  const n1 = r.nodes.find((n) => n.host === HOSTS[0])!;
  assert.equal(n1.operatorId, '1');
  assert.equal(n1.countdowns[0].rule, 'package-expiry');
  assert.equal(n1.verdict, 'healthy');
  const n3 = r.nodes.find((n) => n.host === HOSTS[2])!;
  assert.equal(n3.verdict, 'degraded');
  assert.equal(n3.bits!.sizeMatch, false);
  assert.ok(r.notes.some((x) => /owner's signature/.test(x)));

  // The failure count carries over: two more bad rounds make relay3 "down".
  let state = Object.fromEntries(r.nodes.map((n) => [n.host, n.state]));
  for (let i = 0; i < 2; i++) state = Object.fromEntries((await checkInput(f.link, { fetch: net.fetch, rpc: fakeRpc, servers: SERVERS3, now: NOW, previousState: state })).nodes.map((n) => [n.host, n.state]));
  const again = await checkInput(f.link, { fetch: net.fetch, rpc: fakeRpc, servers: SERVERS3, now: NOW, previousState: state });
  assert.equal(again.nodes.find((n) => n.host === HOSTS[2])!.verdict, 'down');
});

test('checkInput: invalid input and a manifest hash without nodes give plain answers', async () => {
  assert.match((await checkInput('nope')).summary, /paste a share link/);
  const r = await checkInput('a'.repeat(64), { fetch: new FakeNetwork().fetch, rpc: fakeRpc });
  assert.match(r.summary, /needs the nodes/);
});

test('parseArgs reads commands, values and switches', () => {
  assert.deepEqual(parseArgs(['check', 'x', '--sample', '3', '--json', '--nodes', 'a,b']), { cmd: 'check', rest: ['x'], flags: { sample: '3', json: true, nodes: 'a,b' } });
  assert.deepEqual(parseArgs([]), { cmd: null, rest: [], flags: {} });
});

test('formatCheck prints one line per node and the plain summary', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(1000, 'a.txt');
  net.putAll(HOSTS.slice(0, 3), f.items);
  const r = await checkInput(f.link, { fetch: net.fetch, rpc: fakeRpc, servers: SERVERS3, now: NOW });
  const text = formatCheck(r);
  assert.match(text, /File: a\.txt \(1000 bytes, encrypted, 3 objects, from a share link\)/);
  assert.match(text, /relay1\.taperelay\.com\s+healthy\s+3\/3 objects ok/);
  assert.match(text, /package expires on/);
  assert.match(text, /Your file has every copy it should have\./);
});

test('gris verdict and gris help', async () => {
  let out = '';
  assert.equal(await main(['verdict', '1', '1', '1', '1', '1'], (s) => { out += s; }), 0);
  assert.match(out, /^healthy \(failure count 0 -> 0\)\. On chain: step\(id, 0x00, 0x1f\)/);
  out = '';
  await main(['verdict', '0', '1', '1', '1', '1', '--state', '2'], (s) => { out += s; });
  assert.match(out, /^down \(failure count 2 -> 3\)/);
  let err = '';
  assert.equal(await main(['verdict', '1'], () => {}, (s) => { err += s; }), 2);
  assert.match(err, /five bits/);
  out = '';
  assert.equal(await main(['help'], (s) => { out += s; }), 0);
  assert.match(out, /gris check <input>/);
  assert.equal(await main(['frobnicate'], () => {}, () => {}), 2);
});
