// Item 2: does a ranged GET return exact bytes, so a sampled range can be hashed against the known object?
// Objects are named by the SHA-256 of their bytes, so I fetch the whole object once, confirm its hash
// equals its name, then compare ranged reads against slices of it. Keyless. Run: npm run 02
import { NODES, probe, report, sha256hex, type Check } from './lib.ts';

const HASH = process.argv[2] ?? 'c6d5257342c998359ac01835c116a4ea1d1203faaa194c4e08e41a41ef9f1feb';
const checks: Check[] = [];

for (const host of NODES) {
  const url = `https://${host}/v1/objects/${HASH}`;
  const full = await probe(url);
  if (!full.ok || full.status !== 200) {
    checks.push({ id: `2.${host}.full`, question: 'full GET returns the object', request: `GET ${url}`,
      response: { status: full.status, error: 'error' in full ? full.error : undefined }, pass: full.status === 404 ? null : false,
      note: full.status === 404 ? 'object not on this node (not a range failure)' : 'full read failed' });
    continue;
  }
  const whole = full.body;
  const nameMatches = sha256hex(whole) === HASH;
  checks.push({ id: `2.${host}.full`, question: 'full GET bytes hash to the object name', request: `GET ${url}`,
    response: { status: full.status, bytes: whole.length, sha256: sha256hex(whole) }, pass: nameMatches });

  const n = whole.length;
  const ranges: Array<[number, number]> = [[0, 0], [0, 99], [Math.floor(n / 2), Math.floor(n / 2) + 4095], [n - 64, n - 1]];
  for (const [a, b0] of ranges) {
    const b = Math.min(b0, n - 1);
    const r = await probe(url, { headers: { Range: `bytes=${a}-${b}` } });
    const expected = whole.slice(a, b + 1);
    const same = r.status === 206 && r.body.length === expected.length && sha256hex(r.body) === sha256hex(expected);
    checks.push({ id: `2.${host}.range.${a}-${b}`, question: 'ranged GET returns exactly the requested bytes',
      request: `GET ${url}  Range: bytes=${a}-${b}`,
      response: { status: r.status, contentRange: r.headers['content-range'] ?? null, contentLength: r.headers['content-length'] ?? null,
        got: r.body.length, want: expected.length, sha256Got: sha256hex(r.body), sha256Want: sha256hex(expected) },
      pass: same, note: `status ${r.status}, ${r.headers['content-range'] ?? 'no content-range'}` });
  }
  // Edge: a range past the end should not return wrong bytes.
  const past = await probe(url, { headers: { Range: `bytes=${n + 10}-${n + 20}` } });
  checks.push({ id: `2.${host}.range.past-end`, question: 'a range past the end is refused (416), not filled with other bytes',
    request: `GET ${url}  Range: bytes=${n + 10}-${n + 20}`, response: { status: past.status, contentRange: past.headers['content-range'] ?? null },
    pass: past.status === 416, note: `status ${past.status}` });
}

report('02-range', checks, { hash: HASH });
