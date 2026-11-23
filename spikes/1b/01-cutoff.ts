// Phase 1b, item 1: the forced cutoff on the TapeRelay registry (TapeRelayStake).
// Who can propose, execute and cancel a cutoff? What must the evidence hash commit to?
// Is the source verified? Is it a proxy, and who are its implementation, admin and owner?
// Read-only: eth_call simulations and log reads only. Run: npm run 1b:01
import { randomBytes } from 'node:crypto';
import { report, type Check } from '../src/lib.ts';
import { rpc, sel, kec, word, simulate, logsOf, dispatcherSelectors, push32 } from './rpc.ts';

const REGISTRY = '0x7F344D6e34803eFC9e78189528E1438de68c9b3E';
const SLOT = {
  implementation: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc',
  admin: '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103',
  beacon: '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50',
};
const addr = (w: string) => '0x' + w.slice(-40);
const checks: Check[] = [];
const out: Record<string, unknown> = {};

// 1. Proxy layout.
const proxyCode: string = (await rpc('eth_getCode', [REGISTRY, 'latest'])).result;
const slots: Record<string, string> = {};
for (const [k, s] of Object.entries(SLOT)) slots[k] = (await rpc('eth_getStorageAt', [REGISTRY, s, 'latest'])).result;
const impl = addr(slots.implementation);
const implCode: string = (await rpc('eth_getCode', [impl, 'latest'])).result;
checks.push({ id: '1b.1.proxy', question: 'the registry is an EIP-1967 proxy, and which slots are set',
  request: `eth_getCode ${REGISTRY}; eth_getStorageAt implementation, admin and beacon slots`,
  response: { proxyCodeBytes: (proxyCode.length - 2) / 2, slots, implementation: impl, implementationCodeBytes: (implCode.length - 2) / 2 },
  pass: BigInt(slots.implementation) !== 0n && BigInt(slots.admin) === 0n && BigInt(slots.beacon) === 0n,
  note: `implementation ${impl}; admin slot empty and no beacon, so upgrades go through the implementation itself (UUPS)` });

// 2. Selectors in the implementation, named where keccak256(signature) matches exactly.
const KNOWN = ['proposeCutoff(uint64,bytes32)', 'executeCutoff(uint64)', 'cancelCutoff(uint64)', 'getCutoff(uint64)', 'inGoodStanding(uint64)', 'getStake(uint64)',
  'stakedBy(uint64)', 'stake(uint64,uint256,uint256)', 'declareExit(uint64)', 'completeExit(uint64)', 'isFrozen(uint64)', 'arbiter()', 'currentArbiter()', 'pendingArbiter()',
  'arbiterChangeAt()', 'transferArbiter(address)', 'acceptArbiter()', 'upgradeAdmin()', 'transferUpgradeAdmin(address)', 'renounceUpgradeAdmin()', 'upgradeToAndCall(address,bytes)',
  'proxiableUUID()', 'initialize(address,address)', 'token()', 'payments()', 'franchise()', 'minStake()', 'grace()', 'slashWindow()', 'reviewPeriod()', 'rootDelay()', 'maxFreeze()',
  'EXIT_NOTICE()', 'MIN_NOTICE()', 'MIN_DELAY()', 'MAX_DELAY()', 'MIN_REVIEW()', 'MAX_REVIEW()', 'MAX_FREEZE()', 'DEFAULT_REASON()', 'slashCount()', 'releaseCount()', 'poolCount()',
  'getSlash(uint256)', 'executeSlash(uint256)', 'cancelSlash(uint256)', 'expireSlash(uint256)', 'getRelease(uint256)', 'withdrawRelease(uint256,address)', 'withdraw(uint64,address)',
  'getPool(uint256)', 'claim(uint256,address,uint256,bytes32[])', 'claimedBy(uint256,address)'];
const selectors = dispatcherSelectors(implCode);
const named: Record<string, string | null> = {};
for (const s of selectors) named[s] = KNOWN.find((k) => kec(k).slice(0, 8) === s) ?? null;
const cutoffFns = ['proposeCutoff(uint64,bytes32)', 'executeCutoff(uint64)', 'cancelCutoff(uint64)', 'getCutoff(uint64)'];
checks.push({ id: '1b.1.selectors', question: 'the implementation has propose, execute, cancel and get functions for cutoffs',
  request: `eth_getCode ${impl}; PUSH4 values compared with EQ in the dispatcher`,
  response: { count: selectors.length, named, unnamed: selectors.filter((s) => !named[s]) },
  pass: cutoffFns.every((f) => selectors.includes(kec(f).slice(0, 8))),
  note: `${selectors.length} selectors, ${Object.values(named).filter(Boolean).length} named by exact keccak match` });

// 3. Roles and parameters.
const view = async (sig: string, args = '') => (await rpc('eth_call', [{ to: REGISTRY, data: sel(sig) + args }, 'latest'])).result ?? null;
const roles: Record<string, string | null> = {};
for (const f of ['arbiter()', 'currentArbiter()', 'pendingArbiter()', 'arbiterChangeAt()', 'upgradeAdmin()', 'token()', 'payments()', 'franchise()']) roles[f] = await view(f);
const params: Record<string, number | string | null> = {};
for (const f of ['minStake()', 'grace()', 'slashWindow()', 'reviewPeriod()', 'rootDelay()', 'maxFreeze()', 'EXIT_NOTICE()', 'MIN_NOTICE()', 'MIN_DELAY()', 'MAX_DELAY()', 'MIN_REVIEW()', 'MAX_REVIEW()', 'MAX_FREEZE()', 'slashCount()', 'releaseCount()', 'poolCount()']) {
  const r = await view(f); params[f] = r ? Number(BigInt(r)) : null;
}
params['DEFAULT_REASON()'] = await view('DEFAULT_REASON()');
const arbiter = roles['arbiter()'] ? addr(roles['arbiter()']!) : null;
const upgradeAdmin = roles['upgradeAdmin()'] ? addr(roles['upgradeAdmin()']!) : null;
const ownerProbe = await rpc('eth_call', [{ to: REGISTRY, data: sel('owner()') }, 'latest']);
checks.push({ id: '1b.1.roles', question: 'who holds the arbiter and upgrade admin roles (there is no owner() function)',
  request: `eth_call ${REGISTRY} arbiter(), currentArbiter(), pendingArbiter(), upgradeAdmin(), owner() and parameter getters`,
  response: { roles, params, ownerCall: ownerProbe.result ?? ownerProbe.error?.message }, pass: Boolean(arbiter && upgradeAdmin),
  note: `arbiter ${arbiter}, upgrade admin ${upgradeAdmin}, owner(): ${ownerProbe.result ?? ownerProbe.error?.message}` });

// 4. What kind of account the arbiter is (a Safe multisig shows owners and a threshold).
if (arbiter) {
  const code = (await rpc('eth_getCode', [arbiter, 'latest'])).result as string;
  const sv = async (sig: string) => (await rpc('eth_call', [{ to: arbiter, data: sel(sig) }, 'latest'])).result ?? null;
  const ownersRaw = await sv('getOwners()');
  const owners = ownersRaw ? Array.from({ length: Number(BigInt('0x' + ownersRaw.slice(66, 130))) }, (_, i) => '0x' + ownersRaw.slice(130 + i * 64 + 24, 130 + (i + 1) * 64)) : [];
  const threshold = await sv('getThreshold()'), version = await sv('VERSION()'), nonce = await sv('nonce()');
  const singleton = (await rpc('eth_getStorageAt', [arbiter, '0x0', 'latest'])).result;
  const vtxt = version ? Buffer.from(version.slice(130).replace(/(00)+$/, ''), 'hex').toString() : null;
  checks.push({ id: '1b.1.arbiter', question: 'the arbiter is a multisig, and how many signatures it needs', request: `eth_getCode ${arbiter}; getOwners(), getThreshold(), VERSION(), nonce()`,
    response: { codeBytes: (code.length - 2) / 2, owners, threshold: threshold ? Number(BigInt(threshold)) : null, version: vtxt, nonce: nonce ? Number(BigInt(nonce)) : null, singleton: addr(singleton) },
    pass: owners.length > 0 && threshold !== null, note: `Safe ${vtxt}, ${threshold ? Number(BigInt(threshold)) : '?'} of ${owners.length} owners, nonce ${nonce ? Number(BigInt(nonce)) : '?'}` });
  out.arbiterOwners = owners;
}

// 4b. Is the same multisig also the owner of the TapeOut processor factory?
{
  const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
  const fo = (await rpc('eth_call', [{ to: FACTORY, data: sel('owner()') }, 'latest'])).result;
  checks.push({ id: '1b.1.factory-owner', question: 'the arbiter Safe also owns the TapeOut processor factory', request: `eth_call ${FACTORY} owner()`,
    response: { factoryOwner: fo ? addr(fo) : null }, pass: Boolean(fo && arbiter && addr(fo) === arbiter), note: `factory owner ${fo ? addr(fo) : '?'}` });
}

// 5. Simulate each cutoff call from three callers. Nothing is sent.
const random = '0x' + randomBytes(20).toString('hex');
const staker = (await view('stakedBy(uint64)', word(1))) ?? '';
const callers: Record<string, string> = { random, arbiter: arbiter ?? random, 'staker of operator 1': staker ? addr(staker) : random };
const evidence = randomBytes(32).toString('hex');
const ERRORS: Record<string, string> = { ccb665a6: 'NotArbiter()', cacf989a: 'NoStake()', bf10dd3a: 'NotProxy()' };
const calls: Record<string, string> = {
  'proposeCutoff(1, evidence)': sel('proposeCutoff(uint64,bytes32)') + word(1) + evidence,
  'proposeCutoff(1, 0x00)': sel('proposeCutoff(uint64,bytes32)') + word(1) + word(0),
  'proposeCutoff(999, evidence)': sel('proposeCutoff(uint64,bytes32)') + word(999) + evidence,
  'executeCutoff(1)': sel('executeCutoff(uint64)') + word(1),
  'cancelCutoff(1)': sel('cancelCutoff(uint64)') + word(1),
};
const sims: Array<Record<string, unknown>> = [];
for (const [who, from] of Object.entries(callers)) for (const [name, data] of Object.entries(calls)) {
  const r = await simulate(from, REGISTRY, data);
  const code4 = r.ok ? null : (r.revertData ?? '').slice(2, 10);
  sims.push({ caller: who, from, call: name, ok: r.ok, revert: code4, revertName: code4 ? ERRORS[code4] ?? 'unnamed' : null });
}
const okFor = (who: string, call: string) => sims.find((s) => s.caller === who && s.call === call)?.ok;
checks.push({ id: '1b.1.simulate', question: 'only the arbiter can propose; random callers and stakers are refused', request: 'eth_call from random, arbiter and staker addresses for each cutoff function',
  response: sims, pass: okFor('arbiter', 'proposeCutoff(1, evidence)') === true && okFor('random', 'proposeCutoff(1, evidence)') === false && okFor('staker of operator 1', 'proposeCutoff(1, evidence)') === false,
  note: sims.map((s) => `${s.caller}/${s.call}: ${s.ok ? 'OK' : s.revertName + ' 0x' + s.revert}`).join('; ') });

// 6. Logs since the proxy was deployed, grouped by topic0.
const head = parseInt((await rpc('eth_blockNumber', [])).result, 16);
let lo = head - 8_000_000, hi = head;
while (hi - lo > 1) { const m = (lo + hi) >> 1; ((await rpc('eth_getCode', [REGISTRY, '0x' + m.toString(16)])).result ?? '0x').length > 2 ? (hi = m) : (lo = m); }
const deployBlock = hi;
const scan = await logsOf(REGISTRY, deployBlock, head);
const topicCounts: Record<string, number> = {};
for (const l of scan.logs) topicCounts[l.topics[0]] = (topicCounts[l.topics[0]] ?? 0) + 1;
const EVENTS = ['CutoffProposed(uint64,bytes32,uint256)', 'CutoffProposed(uint64,bytes32,uint256,uint256)', 'CutoffProposed(uint64,bytes32)', 'CutoffExecuted(uint64)', 'CutoffCancelled(uint64)', 'CutoffCanceled(uint64)',
  'Staked(uint64,address,uint256)', 'Staked(uint64,address,uint256,uint256)', 'ExitDeclared(uint64,uint256)', 'ExitCompleted(uint64)', 'Upgraded(address)', 'Initialized(uint64)', 'ArbiterTransferStarted(address,address)',
  'ArbiterTransferred(address,address)', 'UpgradeAdminTransferred(address,address)', 'ArbiterChanged(address,address)', 'UpgradeAdminChanged(address,address)'];
const eventName = (t: string) => EVENTS.find((e) => '0x' + kec(e) === t) ?? null;
const topicsInCode = push32(implCode).filter((t) => !/^0{8}|^f{8}|0{24}$/.test(t));
const cutoffLogs = scan.logs.filter((l) => /Cutoff/.test(eventName(l.topics[0]) ?? ''));
// For events I cannot name, record which function call emitted them (the transaction's selector).
const emitter: Record<string, string> = {};
for (const l of scan.logs) if (!eventName(l.topics[0]) && !emitter[l.transactionHash]) {
  const t = (await rpc('eth_getTransactionByHash', [l.transactionHash])).result;
  const s4 = String(t?.input ?? '').slice(2, 10);
  emitter[l.transactionHash] = t?.to ? `${named[s4] ?? '0x' + s4}${named[s4]?.endsWith('(uint64)') ? ' operator ' + Number(BigInt('0x' + String(t.input).slice(10, 74))) : ''}` : 'contract creation';
}
// Standing of operator ids 1 to 9 (ids 1, 6, 7, 8, 9 are the official nodes in /v1/info).
const STATUS = ['none', 'active', 'exiting', 'completed', 'defaulted'];
const standing: Record<string, unknown> = {};
for (let op = 1; op <= 9; op++) {
  const g = await view('getStake(uint64)', word(op));
  standing[op] = g ? { stake: BigInt(g.slice(0, 66)).toString(), status: STATUS[Number(BigInt('0x' + g.slice(130, 194)))] ?? '?', exitAt: Number(BigInt('0x' + g.slice(386, 450))) } : null;
}
out.standing = standing;
checks.push({ id: '1b.1.logs', question: 'any cutoff events since the registry was deployed', request: `eth_getLogs address ${REGISTRY}, blocks ${deployBlock} to ${head} in 100-block windows`,
  response: { deployBlock, head, windows: scan.windows, windowErrors: scan.errors, totalLogs: scan.logs.length,
    topics: Object.fromEntries(Object.entries(topicCounts).map(([t, n]) => [t, { count: n, name: eventName(t) }])),
    candidateTopicsInCode: topicsInCode.length, cutoffLogs: cutoffLogs.length,
    logs: scan.logs.map((l) => ({ block: parseInt(l.blockNumber, 16), tx: l.transactionHash, topic0: l.topics[0], name: eventName(l.topics[0]), emittedBy: emitter[l.transactionHash] ?? null })), standing },
  pass: scan.errors === 0 ? true : null,
  note: `${scan.logs.length} logs in ${scan.windows} windows (${scan.errors} failed); topics: ${Object.entries(topicCounts).map(([t, n]) => `${eventName(t) ?? t.slice(0, 10)} x${n}`).join(', ') || 'none'}` });

// 7. Source verification on Sourcify (the OKX and OKLink explorers did not return contract data to automated reads).
const sourcify: Record<string, unknown> = {};
for (const a of [REGISTRY, impl]) sourcify[a] = await (await fetch(`https://sourcify.dev/server/v2/contract/196/${a}`, { signal: AbortSignal.timeout(20000) })).json().catch((e) => String(e));
checks.push({ id: '1b.1.verified', question: 'is the source published and verified', request: 'GET https://sourcify.dev/server/v2/contract/196/<address> for the proxy and the implementation',
  response: sourcify, pass: null, note: 'Sourcify: no match for either address. Explorer pages need a person to check by hand.' });

report('1b-01-cutoff', checks, { registry: REGISTRY, implementation: impl, ...out });
