#!/usr/bin/env node
// Fork test of the dead-watcher check (scripts/deadman.mjs, run hourly by .github/workflows/deadman.yml).
// Everything is local: the scorecard is on a fork of X Layer on 127.0.0.1:8545, and Telegram is a mock on 127.0.0.1.
// Needs the fork from contracts/script/fork-rehearsal.sh running (it deploys a scorecard and unlocks the watcher).
// Local (WSL Ubuntu), from the repo root:   node scripts/fork-deadman.mjs
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FORK = 'http://127.0.0.1:8545';
const TOKEN = 'test-token-not-a-real-bot';
const dep = JSON.parse(readFileSync('contracts/deployments/196-fork.json', 'utf8'));
const rpc = async (method, params) => (await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
if (parseInt(await rpc('eth_chainId', []), 16) !== 196) { console.error('no X Layer fork on 127.0.0.1:8545'); process.exit(1); }

const got = [];
const server = createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { got.push({ path: req.url, ...JSON.parse(b || '{}') }); res.writeHead(200); res.end('{"ok":true}'); }); }).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const MOCK = `http://127.0.0.1:${server.address().port}`;

const run = (cmd, args, env = {}) => new Promise((resolve) => {
  const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  p.on('close', (code) => resolve({ code, out: out.trim() }));
});
const secrets = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '1', TELEGRAM_API: MOCK };
const deadman = (scorecard, env = secrets) => run('node', ['scripts/deadman.mjs', '--scorecard', scorecard, '--rpc', FORK, '--max-hours', '2'], env);
const results = [];
const check = (name, pass, detail) => { results.push(pass); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${detail}` : ''}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'gris-deadman-'));

try {
  // 1. Off while web/config.json has no scorecard (the state before the mainnet deploy).
  let r = await run('node', ['scripts/deadman.mjs'], secrets);
  check('off until after-mainnet sets the scorecard', r.code === 0 && /^Off:/.test(r.out) && got.length === 0, r.out);

  // 2. A fresh epoch from the real watcher: alive, no alert.
  const w = await run('node', ['bin/gris-watcher.mjs', '--dry-run', '--once', '--fork-rpc', FORK, '--scorecard', dep.scorecard, '--watcher', dep.watcher, '--epoch-seconds', '3600'], { GRIS_DATA_DIR: dataDir });
  r = await deadman(dep.scorecard);
  check('alive right after a write: no alert', r.code === 0 && /^Alive: last epoch \d+ written 0 min ago/.test(r.out) && got.length === 0, `${w.out.split('\n').find((l) => /write fork/.test(l))}\n      ${r.out}`);

  // 3. The fork's clock moves 1.5 hours: still inside the 2-hour limit.
  await rpc('evm_increaseTime', [5400]); await rpc('evm_mine', []);
  r = await deadman(dep.scorecard);
  check('1.5 hours of silence: still no alert', r.code === 0 && got.length === 0, r.out);

  // 4. Another 1.5 hours: 3 hours of silence. Alert to the mock Telegram, and the job fails.
  await rpc('evm_increaseTime', [5400]); await rpc('evm_mine', []);
  r = await deadman(dep.scorecard);
  const msg = got.at(-1);
  check('3 hours of silence: Telegram alert and a failed job', r.code === 1 && got.length === 1 && /no epoch written for 3\.0 hours/.test(msg?.text ?? ''), msg?.text);
  check('the alert went to the bot path with the token, chat 1', msg?.path === `/bot${TOKEN}/sendMessage` && msg?.chat_id === '1');
  check('the token never appears in the output', !r.out.includes(TOKEN));

  // 5. No secrets: no Telegram, but the job still fails, so GitHub emails me.
  r = await deadman(dep.scorecard, {});
  check('without secrets the job still fails', r.code === 1 && /NOT sent/.test(r.out) && got.length === 1, r.out.split('\n').at(-1));

  // 6. A scorecard that was never written to.
  const forge = process.env.FOUNDRY_BIN ? `${process.env.FOUNDRY_BIN}/forge` : 'forge';
  const d = spawnSync(forge, ['script', 'script/Deploy.s.sol', '--rpc-url', FORK, '--broadcast', '--unlocked', '--sender', dep.deployer, '-q'],
    { cwd: 'contracts', env: { ...process.env, STAGE: 'scorecard', CIRCUITS: dep.verdictCircuits, CIRCUIT_ID: String(dep.verdictCircuitId), WATCHER: dep.watcher, DEPLOY_LABEL: '196-fork-deadman' }, encoding: 'utf8' });
  const empty = JSON.parse(readFileSync('contracts/deployments/196-fork-deadman.json', 'utf8')).scorecard;
  rmSync('contracts/deployments/196-fork-deadman.json');
  r = await deadman(empty);
  check('a scorecard with no epoch at all: alert', d.status === 0 && r.code === 1 && /has no epoch written yet/.test(got.at(-1)?.text ?? ''), got.at(-1)?.text);

  // 7. A wrong address: the job fails without a Telegram message (an RPC or config problem, not a dead watcher).
  const n = got.length;
  r = await deadman('0x000000000000000000000000000000000000dEaD');
  check('unreadable scorecard: the job fails, no Telegram', r.code === 1 && got.length === n, r.out);
} finally {
  server.close();
  rmSync(dataDir, { recursive: true, force: true });
}
const failed = results.filter((x) => !x).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
