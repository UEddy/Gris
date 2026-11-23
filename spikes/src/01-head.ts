// Item 1: does HEAD /v1/objects/{sha256} answer on all five official nodes without a key,
// and what are the exact status codes for a present and an absent object?
// Keyless. Run: npm run 01
import { createKernel, serversOf } from '@taperelay/client';
import { NODES, probe, randomHash, report, type Check } from './lib.ts';

// A public object I know exists: the envelope of a share link on the TapeRelay home page
// (circuit 1.2.0.tape). Override with: npm run 01 -- <sha256>
const PRESENT = process.argv[2] ?? 'c6d5257342c998359ac01835c116a4ea1d1203faaa194c4e08e41a41ef9f1feb';
const CIRCUIT = process.argv[3] ?? '1.2.0';
const ABSENT = randomHash();
// Where the object should be: the circuit's nodes from its on-chain discovery file.
let expected: string[] = [];
try { expected = (await serversOf(createKernel(), CIRCUIT)).map((s: string) => s.split(':')[0]); } catch (e) { console.error('serversOf failed:', String(e)); }
const expectedHosts = [...new Set(expected)];
const checks: Check[] = [];
const rows: unknown[] = [];

for (const host of NODES) {
  for (const [label, hash] of [['present', PRESENT], ['absent', ABSENT]] as const) {
    const url = `https://${host}/v1/objects/${hash}`;
    const r = await probe(url, { method: 'HEAD' });
    const pick = (k: string) => r.headers[k] ?? null;
    const row = { host, label, hash, status: r.status, ms: r.ms, contentLength: pick('content-length'), contentType: pick('content-type'),
      acceptRanges: pick('accept-ranges'), etag: pick('etag'), cacheControl: pick('cache-control'), error: 'error' in r ? r.error : undefined };
    rows.push(row);
    // Present: 200 on the circuit's own nodes, 404 elsewhere (each file lives on 3 nodes, not all 5).
    const want = label === 'absent' ? 404 : expectedHosts.includes(host) ? 200 : 404;
    const pass = r.ok && r.status === want;
    checks.push({ id: `1.${host}.${label}`, question: `HEAD answers without a key for a ${label} object (expect ${want})`,
      request: `HEAD ${url}`, response: row, pass: r.ok ? pass : false,
      note: r.ok ? `status ${r.status}, content-length ${row.contentLength}` : `request failed: ${'error' in r ? r.error : ''}` });
  }
}

report('01-head', checks, { present: PRESENT, circuit: CIRCUIT, discoveryNodes: expected, absent: ABSENT, rows });
