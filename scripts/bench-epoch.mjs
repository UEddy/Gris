// Benchmark of one check epoch for subscribed files, as the watcher runs it: checkSubscribed (a pool of files) over
// checkFile (8 requests at a time per file, the sampled objects downloaded and hashed). Mock nodes run in their own
// process (scripts/bench-node.mjs). Reports wall time and this process's peak RSS and heap.
//   node --import tsx scripts/bench-epoch.mjs 100 1000
import { spawn } from 'node:child_process';
import { checkFile } from '../src/engine/checks.ts';
import { checkSubscribed, FILE_CONCURRENCY } from '../src/watcher/relay-alerts.ts';

async function run(n) {
  const child = spawn(process.execPath, ['scripts/bench-node.mjs', String(n)], { stdio: ['ignore', 'pipe', 'inherit'] });
  const first = await new Promise((resolve) => { let buf = ''; child.stdout.on('data', (d) => { buf += d; const i = buf.indexOf('\n'); if (i >= 0) resolve(buf.slice(0, i)); }); });
  const { port, files } = JSON.parse(first);
  const hosts = ['relay1.taperelay.com', 'relay2.taperelay.com', 'relay5.taperelay.com'];
  const f = (url, init) => fetch(url.replace(/^https:\/\/([a-z0-9.]+)\//, (_, h) => `http://127.0.0.1:${port}/${h}/`), init);
  const refs = files.map((hashes, i) => ({ id: hashes[0], kind: 'encrypted', source: 'listing', name: `file-${i}`, size: null, circuit: '1.2.449.tape', servers: hosts.map((h) => `${h}:443`), objects: hashes.map((hash) => ({ hash, role: 'chunk' })) }));
  global.gc?.();
  let peakRss = 0, peakHeap = 0;
  const probe = setInterval(() => { const m = process.memoryUsage(); peakRss = Math.max(peakRss, m.rss); peakHeap = Math.max(peakHeap, m.heapUsed); }, 20);
  const t0 = Date.now();
  const results = await checkSubscribed(refs, (r) => checkFile(r, { epoch: 498900, sampleSize: 4, fetch: f }));
  const ms = Date.now() - t0;
  clearInterval(probe);
  child.kill();
  const ok = results.filter((x) => x.ok && x.value.healthyCopies === 3).length;
  return { files: n, objects: n * 3, seconds: ms / 1000, peakRssMB: peakRss / 2 ** 20, peakHeapMB: peakHeap / 2 ** 20, alive: ok };
}

const sizes = process.argv.slice(2).map(Number);
console.log(`file concurrency ${FILE_CONCURRENCY}, 8 requests per file, sampleSize 4 (all 3 objects hashed on all 3 nodes)`);
for (const n of sizes.length ? sizes : [100, 1000]) {
  const r = await run(n);
  console.log(`${r.files} files (${r.objects} objects, ${r.objects * 3} HEADs + ${r.objects * 3} GETs): ${r.seconds.toFixed(1)} s, peak RSS ${r.peakRssMB.toFixed(0)} MB, peak heap ${r.peakHeapMB.toFixed(0)} MB, ${r.alive}/${r.files} alive`);
}
