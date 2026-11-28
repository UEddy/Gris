// A mock TapeRelay node for scripts/bench-epoch.mjs, run as its own process so its memory is not counted.
// It serves N files of 3 objects each (2 KiB index, 200 KiB block, 1 KiB end) on relay1, relay2 and relay5, with
// HEAD latency drawn around each relay's median HEAD latency recorded in the scorecard on Nov 27 (relay1 767 ms,
// relay2 889 ms, relay5 601 ms), and GET adding transfer time at about 4 MB/s.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
const n = Number(process.argv[2] ?? 100);
const MEDIAN = { relay1: 767, relay2: 889, relay5: 601 };
const SIZES = [2048, 200 * 1024, 1024];
const bytesOf = (i, j) => { const b = Buffer.alloc(SIZES[j]); let x = (i * 7919 + j * 104729 + 1) >>> 0; for (let k = 0; k < b.length; k++) { x = (x * 1664525 + 1013904223) >>> 0; b[k] = x >>> 24; } return b; };
const index = new Map();
const files = [];
for (let i = 0; i < n; i++) {
  const hashes = SIZES.map((_, j) => { const h = createHash('sha256').update(bytesOf(i, j)).digest('hex'); index.set(h, [i, j]); return h; });
  files.push(hashes);
}
const jitter = (m) => m * (0.6 + Math.random() * 0.8);
const server = createServer((req, res) => {
  const [, host, , , hash] = req.url.split('/');   // /relay1/v1/objects/<hash>
  const node = host.split('.')[0];
  const hit = index.get(hash);
  const wait = jitter(MEDIAN[node] ?? 700);
  if (!hit) { setTimeout(() => { res.writeHead(404); res.end(); }, wait); return; }
  const size = SIZES[hit[1]];
  if (req.method === 'HEAD') { setTimeout(() => { res.writeHead(200, { 'content-length': size }); res.end(); }, wait); return; }
  setTimeout(() => { const b = bytesOf(hit[0], hit[1]); res.writeHead(200, { 'content-length': b.length }); res.end(b); }, wait + size / 4096);
});
server.listen(0, '127.0.0.1', () => { process.stdout.write(JSON.stringify({ port: server.address().port, files }) + '\n'); });
