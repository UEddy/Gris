#!/usr/bin/env node
// Fork test of the watcher's self-alerts, end to end: the real watcher (dry run) writes to a scorecard on a LOCAL
// fork, and its Telegram alerts go to a mock Telegram server on 127.0.0.1. Nothing reaches Telegram or mainnet.
// Needs the fork from contracts/script/fork-rehearsal.sh running on 127.0.0.1:8545.
// Local (WSL Ubuntu), from the repo root:   node scripts/fork-selfalerts.mjs
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FORK = 'http://127.0.0.1:8545';
const EPOCH = 30;
const TOKEN = 'test-token-not-a-real-bot';
const dep = JSON.parse(readFileSync('contracts/deployments/196-fork.json', 'utf8'));
const WATCHER = dep.watcher;

const rpc = async (method, params) => (await (await fetch(FORK, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json()).result;
if (parseInt(await rpc('eth_chainId', []), 16) !== 196) { console.error('no X Layer fork on 127.0.0.1:8545'); process.exit(1); }

// Mock Telegram: records every message, checks the path carries the token, answers like the Bot API.
const got = [];
const server = createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    const j = JSON.parse(body || '{}');
    got.push({ path: req.url, chat: j.chat_id, text: String(j.text ?? '') });
    res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}');
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.on('listening', r));
const API = `http://127.0.0.1:${server.address().port}`;

const dataDir = mkdtempSync(join(tmpdir(), 'gris-selfalerts-'));
const run = async (extraEnv = {}, extraArgs = [], dir = dataDir) => new Promise((resolve) => {
  const env = { ...process.env, TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '1', GRIS_TELEGRAM_API: API, GRIS_DATA_DIR: dir, GRIS_SUMMARY_AT: '00:00', ...extraEnv };
  // spawnSync would block the mock server, so run the watcher asynchronously.
  import('node:child_process').then(({ spawn }) => {
    const p = spawn('node', ['bin/gris-watcher.mjs', '--dry-run', '--once', '--fork-rpc', FORK, '--scorecard', dep.scorecard, '--watcher', extraEnv.WATCHER ?? WATCHER, '--epoch-seconds', String(EPOCH), ...extraArgs], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('close', () => resolve(out));
  });
});
const waitForEpoch = async (skip = 0) => { const s = Math.floor(Date.now() / 1000); const next = (Math.floor(s / EPOCH) + 1 + skip) * EPOCH + 1; await new Promise((r) => setTimeout(r, (next - s) * 1000)); };
const since = (n) => got.slice(n).map((m) => m.text);
const results = [];
const check = (name, pass, detail) => { results.push({ name, pass }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `\n      ${detail}` : ''}`); };

const before = await rpc('eth_getBalance', [WATCHER, 'latest']);
try {
  // Round 1: balance below the floor, relay3 forced down, first run of the day.
  await rpc('anvil_setBalance', [WATCHER, '0x38D7EA4C68000']);   // 0.001 OKB
  await waitForEpoch();
  let n = got.length;
  let out = await run({ GRIS_TEST_UNREACHABLE: 'relay3.taperelay.com' });
  let m = since(n);
  check('write reached the fork', /write fork ok/.test(out), out.split('\n').find((l) => /epoch \d+:/.test(l)));
  check('daily summary sent', m.some((t) => /Daily summary/.test(t) && /Epochs written: 1/.test(t) && /7-day window: day 1 of 7/.test(t)), m.find((t) => /Daily summary/.test(t))?.replace(/\n/g, ' | '));
  check('low balance alert sent', m.some((t) => /has 0\.00\d+ OKB left for gas, below 0\.002 OKB/.test(t)));
  check('relay3 degraded alert sent', m.some((t) => /relay3\.taperelay\.com is degraded/.test(t)));
  check('every message went to the bot path with the token, chat 1', got.every((g) => g.path === `/bot${TOKEN}/sendMessage` && g.chat === '1'));

  // Round 2: the next epoch, same conditions. Nothing repeats (low balance once per dip, summary once per day).
  await waitForEpoch();
  n = got.length;
  out = await run({ GRIS_TEST_UNREACHABLE: 'relay3.taperelay.com' });
  m = since(n);
  check('no repeated low balance or summary', !m.some((t) => /left for gas|Daily summary/.test(t)), `messages: ${JSON.stringify(m)}`);

  // Round 3: a third failure in a row, so relay3 is down.
  await waitForEpoch();
  n = got.length;
  out = await run({ GRIS_TEST_UNREACHABLE: 'relay3.taperelay.com' });
  m = since(n);
  check('relay3 down alert sent', m.some((t) => /relay3\.taperelay\.com is now down \(was degraded\)/.test(t)), `messages: ${JSON.stringify(m)}`);

  // Round 4: skip one epoch, then run with relay3 back. Gap alert, and the recovery.
  await waitForEpoch(1);
  n = got.length;
  out = await run();
  m = since(n);
  check('missed epoch alert sent', m.some((t) => /missed 1 epoch/.test(t)), `messages: ${JSON.stringify(m)}`);
  check('relay3 recovery alert sent', m.some((t) => /relay3\.taperelay\.com is now healthy \(was down\)/.test(t)));

  // A write the chain refuses: the fork does not sign for this address, so the transaction is refused.
  const dir2 = mkdtempSync(join(tmpdir(), 'gris-selfalerts-'));
  n = got.length;
  out = await run({ WATCHER: '0x000000000000000000000000000000000000dEaD' }, [], dir2);
  m = since(n);
  check('write failure alert sent', m.some((t) => /was not recorded on chain: the write was not accepted/.test(t)), out.split('\n').find((l) => /epoch \d+:/.test(l)));
  rmSync(dir2, { recursive: true, force: true });
} finally {
  await rpc('anvil_setBalance', [WATCHER, before]);
  server.close();
  rmSync(dataDir, { recursive: true, force: true });
}
const failed = results.filter((r) => !r.pass).length;
console.log(`\n${results.length - failed} of ${results.length} passed`);
process.exit(failed ? 1 : 0);
