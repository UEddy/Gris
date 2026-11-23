import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@taperelay/client';
import { parseInput, prefer443 } from '../src/engine/inputs.ts';
import { fromShareLink, fromManifest } from '../src/engine/node-deps.ts';
import { FakeNetwork, HOSTS, SERVERS3, encryptedFile, publicFile } from './fakes.ts';

test('parseInput tells a share link, a manifest hash and a circuit apart', async () => {
  const { link } = await encryptedFile(10);
  assert.equal(parseInput(link).kind, 'share-link');
  assert.equal(parseInput('A'.repeat(64)).kind, 'manifest');
  assert.equal(parseInput('0x' + 'b'.repeat(64)).kind, 'manifest');
  assert.deepEqual(parseInput('1.2.0'), { kind: 'circuit', circuit: '1.2.0.tape' });
  assert.deepEqual(parseInput('tape://1.2.0.tape/'), { kind: 'circuit', circuit: '1.2.0.tape' });
  assert.equal(parseInput('hello').kind, 'invalid');
  assert.equal(parseInput('https://example.com/').kind, 'invalid');
});

test('prefer443 puts port 443 first', () => {
  assert.deepEqual(prefer443(['a:4246', 'a:443', 'b:4246', 'b:443']), ['a:443', 'b:443', 'a:4246', 'b:4246']);
});

test('a share link yields every object of a multi-block encrypted file without reading the blocks', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(2.5 * 1024 * 1024);
  net.putAll(HOSTS.slice(0, 3), f.items);
  const ref = await fromShareLink(f.link, { client: createClient({ fetch: net.fetch }) }, SERVERS3);
  assert.equal(ref.kind, 'encrypted');
  assert.equal(ref.name, 'test.bin');
  assert.equal(ref.size, 2.5 * 1024 * 1024);
  assert.deepEqual(new Set(ref.objects.map((o) => o.hash)), new Set([...f.chunkHashes, ...f.indexHashes, f.envelope]));
  assert.equal(ref.objects.at(-1)!.role, 'envelope');
  assert.equal(ref.objects.filter((o) => o.role === 'chunk').length, 3);
  // Only the envelope and the index were read, never a data block.
  const reads = net.requests.filter((r) => r.startsWith('GET')).map((r) => r.split('/').pop()!);
  assert.ok(reads.every((h) => !f.chunkHashes.includes(h)), 'no data block was downloaded');
});

test('a share link without a file key is refused with a plain reason', async () => {
  const f = await encryptedFile(10);
  const noKey = f.link.split('#')[0];
  await assert.rejects(fromShareLink(noKey, { client: createClient({ fetch: new FakeNetwork().fetch }) }, SERVERS3), /no file key/);
});

test('a public manifest hash yields every object without any key', async () => {
  const net = new FakeNetwork();
  const p = await publicFile(1.5 * 1024 * 1024);
  net.putAll(HOSTS.slice(0, 3), p.items);
  const ref = await fromManifest(p.manifest, SERVERS3, '1.2.0.tape', { client: createClient({ fetch: net.fetch }) });
  assert.equal(ref.kind, 'public');
  assert.equal(ref.objects.filter((o) => o.role === 'chunk').length, 2);
  assert.deepEqual(ref.objects.filter((o) => o.role === 'chunk').map((o) => o.hash), p.chunkHashes);
  assert.equal(ref.objects.at(-1)!.hash, p.manifest);
});

test('a hash that is not a public manifest is refused', async () => {
  const net = new FakeNetwork();
  const f = await encryptedFile(10);
  net.putAll(HOSTS.slice(0, 3), f.items);
  await assert.rejects(fromManifest(f.envelope, SERVERS3, null, { client: createClient({ fetch: net.fetch }) }));
});
