// Builds the dashboard into dist/web and reports its size in DeWEB terms: every file is stored on chain in
// 24,000-byte chunks, one transaction per chunk (putFile, then appendChunk). Run: npm run build:web
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = 'dist/web';
const CHUNK = 24000;
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
// The one switch for signed features lives in src/signed/flag.ts. While it is false, the dashboard's signed module
// (src/web/owner.ts) is replaced by an empty stub, so none of the signing code ships.
const SIGNED = /export const SIGNED_FEATURES = true;/.test(readFileSync('src/signed/flag.ts', 'utf8'));
const signedOff = {
  name: 'signed-off',
  setup(b) {
    if (SIGNED) return;
    b.onResolve({ filter: /^\.\/owner\.ts$/ }, () => ({ path: 'owner-off', namespace: 'signed-off' }));
    b.onLoad({ filter: /.*/, namespace: 'signed-off' }, () => ({ contents: 'export {};', loader: 'js' }));
  },
};
await build({
  entryPoints: ['src/web/app.ts'], outfile: join(OUT, 'app.js'), bundle: true, minify: true, format: 'esm', platform: 'browser',
  target: ['es2022'], external: ['node:*'], legalComments: 'none', logLevel: 'warning', charset: 'utf8', plugins: [signedOff],
});
console.log(`signed features: ${SIGNED ? 'ON (signing code included)' : 'off (signing code left out)'}`);
const css = readFileSync('web/app.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ').replace(/\s*([{}:;,>])\s*/g, '$1').replace(/;}/g, '}').trim();
writeFileSync(join(OUT, 'app.css'), css);
writeFileSync(join(OUT, 'index.html'), readFileSync('web/index.html', 'utf8').replace(/\n\s*/g, '\n'));
copyFileSync('web/config.json', join(OUT, 'config.json'));
const map = JSON.parse(readFileSync('data/network-map.json', 'utf8'));
writeFileSync(join(OUT, 'network.json'), JSON.stringify({ at: map.at, processors: map.processors, circuits: map.circuits, taperelay: map.taperelay.map((c) => ({ circuit: c.circuit, nodes: c.nodes, title: c.title ?? null })) }));

let total = 0, txs = 0;
const rows = [];
for (const f of readdirSync(OUT).sort()) {
  const b = statSync(join(OUT, f)).size;
  const n = Math.max(1, Math.ceil(b / CHUNK));
  total += b; txs += n;
  rows.push(`${f.padEnd(14)} ${String(b).padStart(8)} bytes  ${n} tx`);
}
const report = `${rows.join('\n')}\n${'total'.padEnd(14)} ${String(total).padStart(8)} bytes  ${txs} tx (24,000-byte chunks, one transaction each)\n`;
writeFileSync('dist/web-size.txt', report);
process.stdout.write(report);
