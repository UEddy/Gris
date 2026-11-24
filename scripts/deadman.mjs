#!/usr/bin/env node
// Dead-watcher check, run from outside the droplet (a scheduled GitHub Action, .github/workflows/deadman.yml).
// It reads the scorecard on X Layer without a key and alerts my Telegram if no epoch was written in the last
// 2 hours: the case the watcher cannot report itself, because it is not running.
//  - Off until scripts/after-mainnet.mjs sets the scorecard in web/config.json (it exits 0 and says so).
//  - TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID come from the environment (the repo's Actions secrets). They are
//    never printed. Without them, a dead watcher still fails the job, so GitHub emails me.
//  - Plain Node, no dependencies, so the Action needs no npm install.
// Local (WSL Ubuntu):  node scripts/deadman.mjs [--scorecard 0x...] [--rpc <url>] [--max-hours 2]
import { readFileSync } from 'node:fs';

const NODES = { relay1: 1, relay2: 6, relay3: 7, relay4: 8, relay5: 9 };   // operator ids in the registry
const SEL = { batchCount: '0x06f13056', lastEpoch: '0x06a4c983', latest: '0xb0d665f7' };   // cast sig

export async function lastWrite(rpc, scorecard) {
  const call = async (data) => {
    const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: scorecard, data }, 'latest'] }), signal: AbortSignal.timeout(20000) });
    const j = await r.json();
    if (typeof j.result !== 'string' || j.result.length < 66) throw new Error(`eth_call failed${j.error ? `: ${j.error.message}` : ''}`);
    return j.result;
  };
  const batches = Number(BigInt((await call(SEL.batchCount)).slice(0, 66)));
  const lastEpoch = Number(BigInt((await call(SEL.lastEpoch)).slice(0, 66)));
  let writtenAt = 0;
  for (const id of Object.values(NODES)) {
    const out = await call(SEL.latest + BigInt(id).toString(16).padStart(64, '0'));
    const word = (i) => BigInt('0x' + out.slice(2 + i * 64, 2 + (i + 1) * 64));
    writtenAt = Math.max(writtenAt, Number(word(7)));   // Record.writtenAt, the block time of the write
  }
  return { batches, lastEpoch, writtenAt };
}

/** The verdict: null when all is well, otherwise the alert text. */
export function deadVerdict({ batches, lastEpoch, writtenAt }, nowSec, maxHours, scorecard) {
  if (batches === 0 || writtenAt === 0) return `Gris watcher: the scorecard ${scorecard} has no epoch written yet. Is the watcher running?`;
  const hours = (nowSec - writtenAt) / 3600;
  if (hours <= maxHours) return null;
  return `Gris watcher looks dead: no epoch written for ${hours.toFixed(1)} hours (last epoch ${lastEpoch}, written ${new Date(writtenAt * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC, ${batches} in total). Check the droplet: systemctl status gris-watcher`;
}

async function telegram(text, env) {
  const token = env.TELEGRAM_BOT_TOKEN, chat = env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  // Only for the fork test: a local mock instead of Telegram. Anything else is ignored, so the token only goes to Telegram.
  const api = env.TELEGRAM_API && /^http:\/\/127\.0\.0\.1:\d+$/.test(env.TELEGRAM_API) ? env.TELEGRAM_API : 'https://api.telegram.org';
  try {
    const r = await fetch(`${api}/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }), signal: AbortSignal.timeout(15000) });
    return r.ok;
  } catch { return false; }
}

async function main(argv, env) {
  const opt = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
  const scorecard = opt('--scorecard') ?? JSON.parse(readFileSync(new URL('../web/config.json', import.meta.url), 'utf8')).scorecard;
  if (!scorecard) { console.log('Off: no scorecard in web/config.json yet. scripts/after-mainnet.mjs sets it after the mainnet deploy.'); return 0; }
  if (!/^0x[0-9a-fA-F]{40}$/.test(scorecard)) { console.error(`not an address: ${scorecard}`); return 1; }
  const rpc = opt('--rpc') ?? env.XLAYER_RPC ?? 'https://rpc.xlayer.tech';
  const maxHours = Number(opt('--max-hours') ?? 2);
  let state;
  try { state = await lastWrite(rpc, scorecard); }
  catch (e) { console.error(`Could not read the scorecard (${e.message}). Not alerting on Telegram for an RPC problem; the job fails so GitHub tells me.`); return 1; }
  // "Now" is the later of this machine's clock and the chain's latest block time.
  let chainNow = 0;
  try {
    const r = await fetch(rpc, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getBlockByNumber', params: ['latest', false] }), signal: AbortSignal.timeout(20000) });
    chainNow = Number(BigInt((await r.json()).result.timestamp));
  } catch { chainNow = 0; }
  const nowSec = Math.max(Math.floor(Date.now() / 1000), chainNow);
  const text = deadVerdict(state, nowSec, maxHours, scorecard);
  if (!text) { console.log(`Alive: last epoch ${state.lastEpoch} written ${Math.round((nowSec - state.writtenAt) / 60)} min ago, ${state.batches} in total.`); return 0; }
  console.log(text);
  const sent = await telegram(text, env);
  console.log(sent ? 'Telegram alert sent.' : 'Telegram alert NOT sent (no secrets, or Telegram refused). The failed job is the alert.');
  return 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2), process.env).then((c) => process.exit(c));
