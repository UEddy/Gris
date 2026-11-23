import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, rotatingSample, worst, expectedSizes, overallSummary, epochOf, checkFile } from '../src/engine/checks.ts';
import { fromShareLink } from '../src/engine/node-deps.ts';
import { fixedRecordSource } from '../src/engine/listing.ts';
import { createClient } from '@taperelay/client';
import type { HeadResult, SampleResult, FileReport } from '../src/engine/types.ts';
import { FakeNetwork, HOSTS, SERVERS3, encryptedFile } from './fakes.ts';

const H = 'a'.repeat(64);
const head = (status: number, length: number | null = 10, error: string | null = null): HeadResult => ({ status, length, ms: 5, error });
const sample = (status: number, sha256: string | null = H, bytes = 10): SampleResult => ({ status, sha256, bytes, ms: 5, error: null });
const c = (h: HeadResult, s: SampleResult | null = null, recorded: boolean | null = null, expectedSize: number | null = 10) => classify({ object: H, head: h, sample: s, recorded, expectedSize });

test('classify: each state', () => {
  assert.equal(c(head(200)), 'ok');
  assert.equal(c(head(200), sample(200)), 'ok');
  assert.equal(c(head(404)), 'missing');
  assert.equal(c(head(451)), 'taken-down');
  assert.equal(c(head(0, null, 'timeout')), 'unreachable');
  assert.equal(c(head(429)), 'unreachable');
  assert.equal(c(head(503)), 'unreachable');
  assert.equal(c(head(200, 11)), 'size-mismatch');
  assert.equal(c(head(200), sample(200, 'b'.repeat(64))), 'hash-mismatch');
  assert.equal(c(head(200), sample(200, H, 9)), 'size-mismatch');
  assert.equal(c(head(200), sample(404, null)), 'missing');
  assert.equal(c(head(200), sample(451, null)), 'taken-down');
  assert.equal(c(head(200), sample(403, null)), 'unreadable');
  assert.equal(c(head(404), null, true), 'recorded-unreadable');
  assert.equal(c(head(200), sample(403, null), true), 'recorded-unreadable');
  assert.equal(c(head(200), null, false), 'unrecorded');
  assert.equal(c(head(200), null, true), 'ok');
});

test('classify: precedence', () => {
  // A node that does not answer is unreachable even if the listing says recorded.
  assert.equal(c(head(0, null, 'down'), null, true), 'unreachable');
  // 451 with a record is still "recorded but unreadable": the owner must act on this node.
  assert.equal(c(head(451), null, true), 'recorded-unreadable');
  // A corrupt copy outranks "unrecorded".
  assert.equal(c(head(200), sample(200, 'c'.repeat(64)), false), 'hash-mismatch');
  // Unknown expected size never causes a size mismatch.
  assert.equal(c(head(200, 999), null, null, null), 'ok');
  // A sample that fails because the node went down is unreachable, not unreadable.
  assert.equal(c(head(200), sample(0, null)), 'unreachable');
});

test('worst picks the most serious state', () => {
  assert.equal(worst(['ok', 'missing', 'unreachable']), 'missing');
  assert.equal(worst(['ok', 'hash-mismatch', 'taken-down']), 'hash-mismatch');
  assert.equal(worst([]), 'ok');
});

test('rotatingSample covers every object within ceil(n / size) epochs, and is stable', () => {
  const objs = Array.from({ length: 10 }, (_, i) => i.toString(16).padStart(64, '0'));
  const seen = new Set<string>();
  for (let e = 0; e < 3; e++) for (const o of rotatingSample(objs, e, 4)) seen.add(o);
  assert.equal(seen.size, 10);
  assert.deepEqual(rotatingSample(objs, 7, 4), rotatingSample([...objs].reverse(), 7, 4));
  assert.equal(rotatingSample(objs, 0, 4).length, 4);
  assert.deepEqual(rotatingSample(objs, 5, 20).length, 10);
  assert.deepEqual(rotatingSample(objs, 0, 0), []);
  assert.equal(rotatingSample(objs, -3, 4).length, 4);
  assert.equal(epochOf(7200 * 1000, 3600), 2);
});

test('expectedSizes: a verified sample wins, then a clear majority, and a tie gives nothing', () => {
  const s = expectedSizes(
    [{ object: 'x', head: head(200, 5) }, { object: 'x', head: head(200, 6) }, { object: 'y', head: head(200, 7) }, { object: 'y', head: head(200, 7) }, { object: 'y', head: head(200, 8) }, { object: 'z', head: head(200, 1) }, { object: 'z', head: head(200, 2) }],
    [{ object: 'x', sample: { status: 200, sha256: 'x', bytes: 6, ms: 1, error: null } }],
  );
  assert.equal(s.get('x'), 6);
  assert.equal(s.get('y'), 7);
  assert.equal(s.has('z'), false);
});

const report = (healthy: number, expected = 3) => ({ healthyCopies: healthy, expectedCopies: expected } as FileReport);
test('overallSummary speaks plainly', () => {
  assert.equal(overallSummary([report(1), report(3), report(1)]), '2 of your 3 files have only 1 copy.');
  assert.equal(overallSummary([report(0)]), 'Your file has no healthy copy.');
  assert.equal(overallSummary([report(1)]), 'Your file has only 1 copy.');
  assert.equal(overallSummary([report(2)]), 'Your file has at least 2 healthy copies, but is missing a copy on one of its nodes.');
  assert.equal(overallSummary([report(2), report(3)]), 'All 2 files have at least 2 healthy copies; 1 is missing a copy on one of its nodes.');
  assert.equal(overallSummary([report(3)]), 'Your file has every copy it should have.');
  assert.equal(overallSummary([]), 'No files checked.');
});

async function setup() {
  const net = new FakeNetwork();
  const f = await encryptedFile(2.2 * 1024 * 1024);
  net.putAll(HOSTS.slice(0, 3), f.items);
  const ref = await fromShareLink(f.link, { client: createClient({ fetch: net.fetch }) }, SERVERS3);
  return { net, f, ref };
}

test('checkFile: a healthy file has 3 copies on its 3 nodes', async () => {
  const { net, ref } = await setup();
  const r = await checkFile(ref, { fetch: net.fetch, epoch: 0, sampleSize: 2 });
  assert.equal(r.healthyCopies, 3);
  assert.equal(r.expectedCopies, 3);
  assert.equal(r.sampled.length, 2);
  assert.ok(r.cells.every((x) => x.state === 'ok'));
  assert.match(r.summary, /has 3 healthy copies of 3 expected\.$/);
});

test('checkFile: a missing block, a 451, a corrupt copy and a down node are each caught', async () => {
  const { net, f, ref } = await setup();
  const all = ref.objects.map((o) => o.hash);
  net.remove(HOSTS[0], f.chunkHashes[1]);
  net.status.set(`${HOSTS[1]}|${f.chunkHashes[0]}`, 451);
  const r1 = await checkFile(ref, { fetch: net.fetch, epoch: 0, sampleSize: all.length });
  const node = (h: string) => r1.perNode.find((n) => n.host === h)!;
  assert.equal(node(HOSTS[0]).state, 'missing');
  assert.equal(node(HOSTS[1]).state, 'taken-down');
  assert.equal(node(HOSTS[2]).state, 'ok');
  assert.equal(r1.healthyCopies, 1);
  assert.match(r1.summary, /1 healthy copy of 3 expected\. relay1\.taperelay\.com: missing; relay2\.taperelay\.com: taken down for legal reasons \(451\)\./);

  const net2 = (await setup());
  net2.net.corrupt.add(`${HOSTS[2]}|${net2.f.chunkHashes[2]}`);
  net2.net.down.add(HOSTS[1]);
  const r2 = await checkFile(net2.ref, { fetch: net2.net.fetch, epoch: 0, sampleSize: net2.ref.objects.length });
  assert.equal(r2.perNode.find((n) => n.host === HOSTS[2])!.state, 'hash-mismatch');
  assert.equal(r2.perNode.find((n) => n.host === HOSTS[1])!.state, 'unreachable');
  assert.equal(r2.healthyCopies, 1);
});

test('checkFile: a wrong length is a size mismatch; extra hosts are reported but not expected', async () => {
  const { net, f, ref } = await setup();
  net.wrongLength.add(`${HOSTS[0]}|${f.indexHashes[0]}`);
  const r = await checkFile(ref, { fetch: net.fetch, epoch: 0, sampleSize: 0, extraHosts: [HOSTS[3]] });
  assert.equal(r.perNode.find((n) => n.host === HOSTS[0])!.state, 'size-mismatch');
  const extra = r.perNode.find((n) => n.host === HOSTS[3])!;
  assert.equal(extra.expected, false);
  assert.equal(extra.state, 'missing');
  assert.equal(r.healthyCopies, 2);
});

test('checkFile with the owner listing: recorded but unreadable, and unrecorded', async () => {
  const { net, f, ref } = await setup();
  const all = ref.objects.map((o) => o.hash);
  net.remove(HOSTS[0], f.chunkHashes[0]);                         // recorded on relay1, but the bytes are gone
  const records = fixedRecordSource({
    [`${HOSTS[0]}:443`]: all,
    [`${HOSTS[1]}:443`]: all.filter((h) => h !== f.envelope),     // relay2 dropped the envelope record
    [`${HOSTS[2]}:443`]: { code: 'rate-limited' },               // relay3 could not be asked
  });
  const r = await checkFile(ref, { fetch: net.fetch, epoch: 0, sampleSize: 0, records });
  const node = (h: string) => r.perNode.find((n) => n.host === h)!;
  assert.equal(node(HOSTS[0]).state, 'recorded-unreadable');
  assert.equal(node(HOSTS[1]).state, 'unrecorded');
  assert.equal(node(HOSTS[2]).state, 'ok');
  assert.equal(r.cells.find((x) => x.host === HOSTS[2])!.recorded, null);
});
