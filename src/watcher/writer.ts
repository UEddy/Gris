// Where an epoch goes. Two modes:
//  dry-run  the epoch is appended to a local JSON log and, if a fork RPC is given, written to the scorecard on that
//           LOCAL fork with eth_sendTransaction from the fork's unlocked watcher account. It refuses any RPC whose
//           chain is not a local node: it checks the URL is localhost and that the node answers anvil_nodeInfo.
//  mainnet  signs with WATCHER_PRIVATE_KEY (read from the environment, never logged) and sends to X Layer.
//           Only used when started with --mainnet and GRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes. Not run in Phase 3.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createPublicClient, createWalletClient, decodeErrorResult, encodeFunctionData, formatEther, http, parseAbi, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { SCORECARD_ABI } from './abi.ts';
import type { BatchRecord } from './epoch.ts';

export type EpochWrite = { epoch: number; records: BatchRecord[]; evidence: Hex };
export type WriteResult = { mode: 'log-only' | 'fork' | 'mainnet'; tx: string | null; gasUsed: number | null; status: string };

export const calldataFor = (w: EpochWrite) => encodeFunctionData({ abi: SCORECARD_ABI, functionName: 'writeEpoch', args: [w.epoch, w.records.map((r) => ({ ...r })), w.evidence] });

export function appendLog(path: string, entry: unknown) {
  mkdirSync(dirname(path), { recursive: true });
  appendFileSync(path, JSON.stringify(entry, (_, v) => (typeof v === 'bigint' ? v.toString() : v)) + '\n');
}
export function saveEvidence(dir: string, epoch: number, json: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/${epoch}.json`, json + '\n');
}

async function jrpc(url: string, method: string, params: unknown[]) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(30000) });
  return r.json() as Promise<any>;
}

/** True only for a local Anvil node: a localhost URL that answers anvil_nodeInfo. */
export async function isLocalFork(url: string): Promise<boolean> {
  try {
    const h = new URL(url).hostname;
    if (!['127.0.0.1', 'localhost', '::1', '[::1]'].includes(h)) return false;
    const r = await jrpc(url, 'anvil_nodeInfo', []);
    return Boolean(r.result);
  } catch { return false; }
}

export async function writeToFork(url: string, scorecard: string, watcher: string, w: EpochWrite): Promise<WriteResult> {
  if (!(await isLocalFork(url))) throw new Error('dry-run refuses to write: the RPC is not a local Anvil fork');
  const sent = await jrpc(url, 'eth_sendTransaction', [{ from: watcher, to: scorecard, data: calldataFor(w) }]);
  if (!sent.result) return { mode: 'fork', tx: null, gasUsed: null, status: `refused: ${JSON.stringify(sent.error ?? null).slice(0, 200)}` };
  for (let i = 0; i < 30; i++) {
    const rc = (await jrpc(url, 'eth_getTransactionReceipt', [sent.result])).result;
    if (rc) return { mode: 'fork', tx: sent.result, gasUsed: Number(BigInt(rc.gasUsed)), status: rc.status === '0x1' ? 'ok' : 'reverted' };
    await new Promise((s) => setTimeout(s, 500));
  }
  return { mode: 'fork', tx: sent.result, gasUsed: null, status: 'no receipt' };
}

/** The second public X Layer RPC, tried when the first cannot estimate the write. */
export const XLAYER_RPC_FALLBACK = 'https://xlayerrpc.okx.com';
/**
 * Gas limit = estimate x 1.3. The estimate is the bare minimum (epoch 498823 used 640,831 of a 647,084 limit), and the
 * circuit's gas depends on each node's state, so a write landing a block later could run out of gas. Only gas used is
 * charged, so the headroom costs nothing unless it is needed.
 */
export const withHeadroom = (estimate: bigint) => (estimate * 13n) / 10n;

/** Why a gas estimate failed, in one short line: the scorecard's own error name when the node returns revert data. */
export function revertReason(e: unknown): string {
  const err = e as { shortMessage?: string; message?: string; walk?: (f: (x: unknown) => boolean) => unknown };
  const withData = err?.walk?.((x) => typeof (x as { data?: unknown })?.data === 'string' && /^0x[0-9a-f]{8}/i.test((x as { data: string }).data)) as { data?: Hex } | undefined;
  if (withData?.data) {
    try { const d = decodeErrorResult({ abi: SCORECARD_ABI, data: withData.data }); return `${d.errorName}(${(d.args ?? []).map(String).join(', ')})`; } catch { /* not one of the scorecard's errors */ }
    return `revert data ${withData.data.slice(0, 10)}`;
  }
  return (err?.shortMessage ?? String(err?.message ?? e)).split('\n')[0];
}

export async function writeToMainnet(rpcUrl: string, scorecard: Hex, w: EpochWrite, env: NodeJS.ProcessEnv = process.env, fallbackUrl: string | null = XLAYER_RPC_FALLBACK): Promise<WriteResult> {
  if (env.GRIS_I_UNDERSTAND_THIS_SPENDS_OKB !== 'yes') throw new Error('mainnet writes need GRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes');
  const key = env.WATCHER_PRIVATE_KEY as Hex | undefined;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error('WATCHER_PRIVATE_KEY is missing or malformed');
  const account = privateKeyToAccount(key);
  const data = calldataFor(w);
  const failures: string[] = [];
  // Estimate on the first RPC; if it reverts or fails, on the second. Nothing is sent until an estimate succeeds,
  // so a failed estimate spends no gas. The write goes out through the RPC that estimated it.
  for (const url of [rpcUrl, ...(fallbackUrl && fallbackUrl !== rpcUrl ? [fallbackUrl] : [])]) {
    const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: [url] } } } as const;
    const pub = createPublicClient({ chain, transport: http(url) });
    let gas: bigint;
    try { gas = withHeadroom(await pub.estimateGas({ account, to: scorecard, data })); }
    catch (e) {
      const why = revertReason(e);
      // The chain already holds this epoch (for example, the watcher restarted after its write landed): that is a
      // record, not a failure, and nothing needs to be sent.
      if (why === `EpochNotAfterLast(${w.epoch}, ${w.epoch})`) return { mode: 'mainnet', tx: null, gasUsed: null, status: 'already recorded' };
      failures.push(`${new URL(url).host}: ${why}`); continue;
    }
    const wallet = createWalletClient({ account, chain, transport: http(url) });
    const hash = await wallet.sendTransaction({ to: scorecard, data, gas });
    const rc = await pub.waitForTransactionReceipt({ hash });
    return { mode: 'mainnet', tx: hash, gasUsed: Number(rc.gasUsed), status: rc.status };
  }
  throw new Error(`the gas estimate failed, so nothing was sent and no gas was spent (${failures.join('; ')})`);
}

/**
 * Run once before the first mainnet write. Refuses to start unless the RPC is X Layer mainnet, the scorecard has code,
 * and the scorecard's fixed watcher is the address of WATCHER_PRIVATE_KEY (otherwise every write would revert and
 * burn gas). Returns the address and balance so the start-up log shows them. Never logs the key.
 */
export async function mainnetPreflight(rpcUrl: string, scorecard: string | null, env: NodeJS.ProcessEnv = process.env): Promise<{ address: string; balanceOkb: string }> {
  if (!scorecard || !/^0x[0-9a-fA-F]{40}$/.test(scorecard)) throw new Error('mainnet mode needs GRIS_SCORECARD set to the scorecard address');
  const key = env.WATCHER_PRIVATE_KEY as Hex | undefined;
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error('WATCHER_PRIVATE_KEY is missing or malformed');
  const address = privateKeyToAccount(key).address;
  const pub = createPublicClient({ transport: http(rpcUrl) });
  const chainId = await pub.getChainId();
  if (chainId !== 196) throw new Error(`XLAYER_RPC answers chain ${chainId}, not X Layer mainnet (196)`);
  const code = await pub.getCode({ address: scorecard as Hex });
  if (!code || code === '0x') throw new Error(`no contract at GRIS_SCORECARD ${scorecard}`);
  const fixed = await pub.readContract({ address: scorecard as Hex, abi: parseAbi(['function watcher() view returns (address)']), functionName: 'watcher' });
  if (fixed.toLowerCase() !== address.toLowerCase()) throw new Error(`the scorecard only accepts writes from ${fixed}, but WATCHER_PRIVATE_KEY is ${address}`);
  const balance = await pub.getBalance({ address });
  if (balance === 0n) throw new Error(`watcher ${address} has no OKB for gas`);
  return { address, balanceOkb: formatEther(balance) };
}

/** Reads a node's latest state from the scorecard (any RPC; read only). */
export async function chainStateOf(url: string, scorecard: string, node: bigint): Promise<{ state: number; verdict: number; epoch: number } | null> {
  const data = encodeFunctionData({ abi: SCORECARD_ABI, functionName: 'latest', args: [node] });
  const r = await jrpc(url, 'eth_call', [{ to: scorecard, data }, 'latest']);
  if (typeof r.result !== 'string' || r.result.length < 2 + 64 * 8) return null;
  const w = (i: number) => Number(BigInt('0x' + r.result.slice(2 + i * 64, 2 + (i + 1) * 64)));
  return { epoch: w(0), state: w(2), verdict: w(3) };
}
