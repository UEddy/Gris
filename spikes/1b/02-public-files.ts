// Phase 1b, item 2: can a keyless reader go from a share link to the full list of object hashes,
// then HEAD each object on the circuit's nodes (from serversOf)?
// Two kinds of keyless input:
//  - a share link whose file key is in the link (#k=...), like the TapeRelay whitepaper link;
//  - a public file's manifest hash (store.upload), which needs no key at all.
// The official client reads and verifies the file; a wrapped fetch records every object it asks for.
// Read-only. Run: npm run 1b:02 -- [share link] [--manifest <sha256> --circuit <name>]
import { createClient, createKernel, serversOf, parseShareLink, readEncryptedFileWithKey, fileObjects, readFile } from '@taperelay/client';
import { NODES, probe, report, sha256hex, type Check } from '../src/lib.ts';

// The English whitepaper link from https://www.taperelay.com/ (read 2026-11-23).
const WHITEPAPER = 'https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs&s=relay1.taperelay.com:4246,relay1.taperelay.com:443,relay2.taperelay.com:4246';
const args = process.argv.slice(2);
const flag = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);
const link = args.find((a) => a.startsWith('http')) ?? WHITEPAPER;
const manifestArg = flag('--manifest'), circuitArg = flag('--circuit');

const kernel = createKernel();
const seen: string[] = [];
const recordingFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const m = /\/v1\/objects\/([0-9a-f]{64})/.exec(url);
  if (m && !seen.includes(m[1])) seen.push(m[1]);
  return fetch(input, init);
};
const client = createClient({ fetch: recordingFetch });
const checks: Check[] = [];
const extra: Record<string, unknown> = {};

async function coverage(objects: string[], circuitNodes: string[]) {
  const hosts = [...new Set(circuitNodes.map((s) => s.slice(0, s.lastIndexOf(':'))))];
  const grid: Record<string, Record<string, number>> = {};
  for (const h of NODES) { grid[h] = {}; for (const o of objects) grid[h][o] = (await probe(`https://${h}/v1/objects/${o}`, { method: 'HEAD' })).status; }
  const copies = Object.fromEntries(objects.map((o) => [o, NODES.filter((h) => grid[h][o] === 200).length]));
  const onOwnNodes = objects.every((o) => hosts.every((h) => grid[h][o] === 200));
  return { hosts, grid, copies, onOwnNodes, minCopies: Math.min(...Object.values(copies)) };
}

// A. Share link with the file key in it.
{
  const s = parseShareLink(link);
  const nodes: string[] = await serversOf(kernel, s.circuit);
  const servers = [...nodes].sort((a, b) => Number(b.endsWith(':443')) - Number(a.endsWith(':443'))); // 443 first (4246 did not answer from my machine)
  seen.length = 0;
  const t0 = Date.now();
  const { bytes, manifest } = await readEncryptedFileWithKey(client, servers, s.envelope, s.fileKey);
  const objects = [...seen];
  checks.push({ id: '1b.2.link-read', question: 'a keyless reader with the share link can open and verify the whole file', request: `parseShareLink + serversOf("${s.circuit}") + readEncryptedFileWithKey`,
    response: { circuit: s.circuit, envelope: s.envelope, nodes, size: bytes.length, manifestSize: manifest?.size, name: manifest?.name, contentType: manifest?.contentType, sha256: sha256hex(bytes), ms: Date.now() - t0 },
    pass: bytes.length === manifest?.size, note: `${bytes.length} bytes, "${manifest?.name}" (${manifest?.contentType})` });
  checks.push({ id: '1b.2.link-objects', question: 'that read yields the full list of object hashes (envelope, index objects, blocks)', request: 'hashes recorded from every GET /v1/objects/{sha256} the client made',
    response: { count: objects.length, objects }, pass: objects.length >= 2 && objects[0] === s.envelope, note: `${objects.length} objects, envelope first` });
  const cov = await coverage(objects, nodes);
  checks.push({ id: '1b.2.link-coverage', question: 'every object is on every node listed in the discovery file (HEAD 200)', request: 'HEAD /v1/objects/{sha256} for each object on relay1 to relay5',
    response: cov, pass: cov.onOwnNodes, note: `own nodes ${cov.hosts.join(', ')}; fewest copies of any object: ${cov.minCopies}` });
  extra.link = { circuit: s.circuit, envelope: s.envelope, objects };
}

// B. A public manifest hash (no key at all), when given.
if (manifestArg && circuitArg) {
  const nodes: string[] = await serversOf(kernel, circuitArg);
  const servers = [...nodes].sort((a, b) => Number(b.endsWith(':443')) - Number(a.endsWith(':443')));
  const objects: string[] = await fileObjects(client, servers, 'manifest', manifestArg);
  const cov = await coverage(objects, nodes);
  checks.push({ id: '1b.2.manifest-objects', question: 'a public manifest hash alone gives the full object list (fileObjects, no key)', request: `serversOf("${circuitArg}") + fileObjects(client, servers, "manifest", ${manifestArg})`,
    response: { objects, coverage: cov }, pass: objects.length >= 1 && cov.onOwnNodes, note: `${objects.length} objects; fewest copies: ${cov.minCopies}` });
  void readFile;
}

report('1b-02-public-files', checks, extra);
