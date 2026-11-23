// Phase 2: forced cutoff on a LOCAL FORK of X Layer (Hardhat in-process network). Free: no transaction reaches
// the real chain. Questions: once a cutoff is open, can anyone but the arbiter execute or cancel it? What is the
// real delay between propose and execute? What does execute change?
// Run: npm run fork   (from spikes/fork). Writes ../results/2-fork-cutoff.json
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const require = createRequire(import.meta.url);
const { keccak_256 } = await import('@noble/hashes/sha3.js').catch(() => ({ keccak_256: null }));

const RPC = process.env.XLAYER_RPC || 'https://rpc.xlayer.tech';
const head = await (await fetch(RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }) })).json();
process.env.FORK_BLOCK = String(parseInt(head.result, 16) - 5);
const hre = require('hardhat');
const p = hre.network.provider;

const REGISTRY = '0x7f344d6e34803efc9e78189528e1438de68c9b3e';
const ARBITER = '0xb3d85b42a045c1a88d800cad0f55d2566a4d3138';
const STAKER1 = '0x571d447f4f24688ec35ccf07f1d6993655f6af15';
const RANDOM = '0x' + randomBytes(20).toString('hex');
const OPERATOR = 1n;
const EVIDENCE = '11'.repeat(32);

const ethers = null; void ethers;
const kec = (s) => Buffer.from(keccak_256(new TextEncoder().encode(s))).toString('hex');
const sel = (s) => '0x' + kec(s).slice(0, 8);
const w = (v) => BigInt(v).toString(16).padStart(64, '0');
const ERR = { ccb665a6: 'NotArbiter()', cacf989a: 'NoStake()', '085de625': 'TooEarly()' };
// Event topics seen on the fork (names unknown; recorded so a watcher can follow cutoffs on mainnet).
const TOPICS = { '0xcefdf73d': 'emitted by proposeCutoff', '0xcd7decf0': 'emitted by executeCutoff and by declareExit', '0x924e7209': 'emitted by executeCutoff', '0xb1f49a15': 'emitted by cancelCutoff' };
const steps = [];

async function as(from, data, label) {
  await p.request({ method: 'hardhat_impersonateAccount', params: [from] });
  await p.request({ method: 'hardhat_setBalance', params: [from, '0x56BC75E2D63100000'] });
  try {
    const tx = await p.request({ method: 'eth_sendTransaction', params: [{ from, to: REGISTRY, data, gas: '0x989680' }] });
    const rc = await p.request({ method: 'eth_getTransactionReceipt', params: [tx] });
    const out = { label, from, ok: rc.status === '0x1', logs: rc.logs.map((l) => ({ topic0: l.topics[0], topics: l.topics.slice(1), data: l.data })) };
    steps.push(out); return out;
  } catch (e) {
    const data = e?.data?.data ?? e?.data ?? e?.error?.data ?? null;
    const raw = typeof data === 'string' ? data : (String(e?.message ?? '').match(/0x[0-9a-f]{8,}/i)?.[0] ?? null);
    const code = raw ? raw.slice(2, 10) : null;
    const out = { label, from, ok: false, revert: code, revertName: code ? (ERR[code] ?? 'unnamed') : null, message: String(e?.message ?? e).slice(0, 200) };
    steps.push(out); return out;
  }
}
const view = async (data) => p.request({ method: 'eth_call', params: [{ to: REGISTRY, data }, 'latest'] });
const words = (hex) => Array.from({ length: (hex.length - 2) / 64 }, (_, i) => BigInt('0x' + hex.slice(2 + i * 64, 2 + (i + 1) * 64)));
const STATUS = ['none', 'active', 'exiting', 'completed', 'defaulted'];
const stakeOf = async () => { const v = words(await view(sel('getStake(uint64)') + w(OPERATOR))); return { stake: v[0].toString(), status: STATUS[Number(v[2])], frozenUntil: Number(v[4]), exitAt: Number(v[6]) }; };
const good = async () => words(await view(sel('inGoodStanding(uint64)') + w(OPERATOR)))[0] === 1n;
const cutoff = async () => { const v = words(await view(sel('getCutoff(uint64)') + w(OPERATOR))); return { proposedAt: Number(v[0]), executableAt: Number(v[1]), open: v[2] === 1n, evidence: '0x' + v[3].toString(16).padStart(64, '0') }; };
const now = async () => Number((await p.request({ method: 'eth_getBlockByNumber', params: ['latest', false] })).timestamp);

await p.request({ method: 'evm_mine', params: [] }); // work on a local block, after the fork point
const before = { stake: await stakeOf(), inGoodStanding: await good(), cutoff: await cutoff(), blockTime: await now() };
const propose = await as(ARBITER, sel('proposeCutoff(uint64,bytes32)') + w(OPERATOR) + EVIDENCE, 'arbiter proposes a cutoff on operator 1');
const opened = { cutoff: await cutoff(), inGoodStanding: await good(), stake: await stakeOf(), blockTime: await now() };
const delay = opened.cutoff.executableAt - opened.cutoff.proposedAt;
const snap = await p.request({ method: 'evm_snapshot', params: [] });

await as(RANDOM, sel('executeCutoff(uint64)') + w(OPERATOR), 'random address executes while open, before the delay');
await as(ARBITER, sel('executeCutoff(uint64)') + w(OPERATOR), 'arbiter executes while open, before the delay');
await p.request({ method: 'evm_setNextBlockTimestamp', params: [opened.cutoff.executableAt + 1] });
await p.request({ method: 'evm_mine', params: [] });
await as(RANDOM, sel('executeCutoff(uint64)') + w(OPERATOR), 'random address executes after the delay');
await as(STAKER1, sel('executeCutoff(uint64)') + w(OPERATOR), "operator 1's own staker executes after the delay");
const exec = await as(ARBITER, sel('executeCutoff(uint64)') + w(OPERATOR), 'arbiter executes after the delay');
const afterExecute = { stake: await stakeOf(), inGoodStanding: await good(), cutoff: await cutoff() };

await p.request({ method: 'evm_revert', params: [snap] });
await as(RANDOM, sel('cancelCutoff(uint64)') + w(OPERATOR), 'random address cancels an open cutoff');
await as(STAKER1, sel('cancelCutoff(uint64)') + w(OPERATOR), "operator 1's staker cancels an open cutoff");
const cancel = await as(ARBITER, sel('cancelCutoff(uint64)') + w(OPERATOR), 'arbiter cancels an open cutoff');
const afterCancel = { stake: await stakeOf(), inGoodStanding: await good(), cutoff: await cutoff() };

const eventTopics = Object.fromEntries(steps.filter((s) => s.ok).flatMap((s) => s.logs.map((l) => [l.topic0, TOPICS[l.topic0.slice(0, 10)] ?? s.label])));
const result = { eventTopics, ranAt: new Date().toISOString(), forkBlock: Number(process.env.FORK_BLOCK), hardhat: require('hardhat/package.json').version, registry: REGISTRY, arbiter: ARBITER, random: RANDOM, operator: Number(OPERATOR),
  before, opened, delaySeconds: delay, steps, afterExecute, afterCancel, proposeOk: propose.ok, executeOk: exec.ok, cancelOk: cancel.ok };
writeFileSync(new URL('../results/2-fork-cutoff.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
for (const s of steps) console.log(`${s.ok ? 'OK    ' : 'REVERT'} ${s.label}${s.ok ? '' : `: ${s.revertName} 0x${s.revert}`}`);
console.log(`delay ${delay} s (${(delay / 86400).toFixed(2)} days); before ${JSON.stringify(before.stake)} good=${before.inGoodStanding}`);
console.log(`after execute ${JSON.stringify(afterExecute)}`);
console.log(`after cancel ${JSON.stringify(afterCancel)}`);
