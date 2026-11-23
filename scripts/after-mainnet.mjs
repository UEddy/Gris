#!/usr/bin/env node
// After the mainnet deploy: reads contracts/deployments/196.json and, in one run,
//  - sets the dashboard's default scorecard (web/config.json);
//  - fills the "On mainnet" section of README.md (between the gris:mainnet markers);
//  - fills the processor, circuit id and scorecard rows of docs/submission.md, and the scorecard in its checklist.
// Before writing anything it checks, read only, that the scorecard on X Layer really points at that circuit and
// watcher (skip with --offline). It is safe to run again: each run rewrites the same places.
//
// Local (WSL Ubuntu), from the repo root:
//   node scripts/after-mainnet.mjs --dry-run      shows every change, writes nothing
//   node scripts/after-mainnet.mjs                writes the changes
// Options: --deployment <file> (default contracts/deployments/196.json), --offline, --rpc <url>,
//          --gris-circuit <id>.2.<processor index> (Gris's circuit, printed by check.sh processor; sets it in the dashboard)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const EXPLORER = 'https://www.oklink.com/x-layer/address/';
const SELECTORS = { watcher: '0xd6b74865', verdictCircuits: '0x7a12f66c', verdictCircuitId: '0x495fd893' };   // cast sig

export function readDeployment(text) {
  const d = JSON.parse(text);
  const bad = (why) => { throw new Error(`deployment file: ${why}`); };
  if (d.chainId !== 196) bad(`chainId is ${d.chainId}, not 196 (X Layer mainnet)`);
  for (const k of ['deployer', 'watcher', 'verdictCircuits', 'scorecard']) if (!ADDR.test(String(d[k]))) bad(`${k} is not an address`);
  if (!Number.isSafeInteger(d.verdictCircuitId) || d.verdictCircuitId < 1) bad('verdictCircuitId is not a positive whole number');
  return d;
}

const link = (a) => `[\`${a}\`](${EXPLORER}${a})`;

export function mainnetSection(d) {
  return `<!-- gris:mainnet:start -->
| What | Address on X Layer |
|---|---|
| Verdict processor (TapeOut circuits contract) | ${link(d.verdictCircuits)} |
| Verdict circuit id | ${d.verdictCircuitId} |
| Scorecard | ${link(d.scorecard)} |
| Watcher (writes records, holds only gas) | ${link(d.watcher)} |
| Deployer | ${link(d.deployer)} |

The dashboard reads this scorecard by default. Anyone can check it, read only: \`contracts/script/check.sh watcher ${d.scorecard}\`.
<!-- gris:mainnet:end -->`;
}

/** Every file change as { file, before, after }. Pure: reads the given texts, returns the new ones. */
export function plan(files, d) {
  const out = [];
  const cfg = JSON.parse(files['web/config.json']);
  cfg.scorecard = d.scorecard;
  cfg.scorecardRpc = null;
  if (d.grisCircuit) cfg.grisCircuit = d.grisCircuit;
  out.push({ file: 'web/config.json', before: files['web/config.json'], after: JSON.stringify(cfg, null, 2) + '\n' });

  const readme = files['README.md'];
  const re = /<!-- gris:mainnet:start -->[\s\S]*?<!-- gris:mainnet:end -->/;
  if (!re.test(readme)) throw new Error('README.md has no gris:mainnet markers');
  out.push({ file: 'README.md', before: readme, after: readme.replace(re, mainnetSection(d)) });

  let sub = files['docs/submission.md'];
  const row = (label, value) => { const r = new RegExp(`^\\| ${label} \\|.*\\|$`, 'm'); if (!r.test(sub)) throw new Error(`docs/submission.md has no "${label}" row`); sub = sub.replace(r, `| ${label} | \`${value}\` |`); };
  row('Verdict processor', d.verdictCircuits);
  row('Verdict circuit id', String(d.verdictCircuitId));
  row('Scorecard contract', d.scorecard);
  sub = sub.replace(/check\.sh watcher (<scorecard>|0x[0-9a-fA-F]{40})/g, `check.sh watcher ${d.scorecard}`);
  out.push({ file: 'docs/submission.md', before: files['docs/submission.md'], after: sub });
  return out.filter((c) => c.before !== c.after);
}

/** A short line-by-line diff for the dry run. */
export function diff(before, after) {
  const a = before.split('\n'), b = after.split('\n');
  const lines = [];
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    const k = b.indexOf(a[i], j);
    if (i < a.length && k !== -1 && k - j < 40) { while (j < k) lines.push(`+ ${b[j++]}`); continue; }
    if (i < a.length) lines.push(`- ${a[i++]}`);
    else lines.push(`+ ${b[j++]}`);
  }
  return lines.join('\n');
}

async function call(rpc, to, data) {
  const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to, data }, 'latest'] }) });
  const j = await r.json();
  if (!j.result || j.result === '0x') throw new Error(`eth_call to ${to} failed`);
  return j.result;
}

/** Read only: the scorecard on chain must name the same watcher, circuits contract and circuit id. */
export async function checkOnChain(rpc, d) {
  const chain = await (await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_chainId', params: [] }) })).json();
  if (parseInt(chain.result, 16) !== 196) throw new Error(`the RPC is chain ${parseInt(chain.result, 16)}, not 196`);
  const word = (h) => h.slice(-40).toLowerCase();
  const watcher = word(await call(rpc, d.scorecard, SELECTORS.watcher));
  const circuits = word(await call(rpc, d.scorecard, SELECTORS.verdictCircuits));
  const id = Number(BigInt(await call(rpc, d.scorecard, SELECTORS.verdictCircuitId)));
  const problems = [];
  if (watcher !== d.watcher.slice(2).toLowerCase()) problems.push(`scorecard.watcher() is 0x${watcher}`);
  if (circuits !== d.verdictCircuits.slice(2).toLowerCase()) problems.push(`scorecard.verdictCircuits() is 0x${circuits}`);
  if (id !== d.verdictCircuitId) problems.push(`scorecard.verdictCircuitId() is ${id}`);
  if (problems.length) throw new Error(`the deployment file does not match the chain: ${problems.join('; ')}`);
}

async function main(argv) {
  const opt = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
  const dry = argv.includes('--dry-run');
  const root = opt('--root') ?? '.';
  const depFile = opt('--deployment') ?? 'contracts/deployments/196.json';
  if (!existsSync(join(root, depFile))) throw new Error(`${depFile} not found. It is written by the scorecard step of docs/mainnet-steps.md.`);
  const d = readDeployment(readFileSync(join(root, depFile), 'utf8'));
  const gc = opt('--gris-circuit');
  if (gc !== undefined) { if (!/^[1-9][0-9]*\.2\.[0-9]+$/.test(gc)) throw new Error('--gris-circuit must look like <circuit id>.2.<processor index>, for example 1.2.443'); d.grisCircuit = gc; }
  if (!argv.includes('--offline')) { await checkOnChain(opt('--rpc') ?? 'https://rpc.xlayer.tech', d); console.log('ok    the scorecard on X Layer matches the deployment file'); }
  const names = ['web/config.json', 'README.md', 'docs/submission.md'];
  const files = Object.fromEntries(names.map((n) => [n, readFileSync(join(root, n), 'utf8')]));
  const changes = plan(files, d);
  if (!changes.length) { console.log('Nothing to change: everything already has these addresses.'); return; }
  for (const c of changes) {
    console.log(`\n${dry ? 'would change' : 'changed'} ${c.file}\n${diff(c.before, c.after)}`);
    if (!dry) writeFileSync(join(root, c.file), c.after);
  }
  console.log(dry ? '\nDry run: nothing was written.' : '\nDone. Next: npm run build:web, then review and commit.');
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch((e) => { console.error(`after-mainnet: ${e.message}`); process.exit(1); });
