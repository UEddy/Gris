// Shared helpers for the Phase 1 spikes. No keys are read here.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODES = [1, 2, 3, 4, 5].map((i) => `relay${i}.taperelay.com`);
export const XLAYER_RPC = process.env.XLAYER_RPC ?? 'https://rpc.xlayer.tech';

export const sha256hex = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
export const randomHash = () => randomBytes(32).toString('hex');

export type Check = {
  id: string;
  question: string;
  request: string;
  response: unknown;
  pass: boolean | null; // null = could not decide
  note?: string;
};

const here = dirname(fileURLToPath(import.meta.url));

/** Prints each check and saves them all to results/<name>.json (public data only). */
export function report(name: string, checks: Check[], extra: Record<string, unknown> = {}, { local = false } = {}) {
  const out = { script: name, ranAt: new Date().toISOString(), node: process.version, ...extra, checks };
  for (const c of checks) {
    const tag = c.pass === true ? 'PASS' : c.pass === false ? 'FAIL' : 'UNSURE';
    console.log(`[${tag}] ${c.id}: ${c.question}`);
    console.log(`       ${c.request}`);
    if (c.note) console.log(`       note: ${c.note}`);
  }
  // Runs that use a developer key save to results/local/ (git-ignored); I copy what matters into FINDINGS.md.
  const dir = local ? join(here, '..', 'results', 'local') : join(here, '..', 'results');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${name}.json`);
  writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
  console.log(`\nSaved ${file}`);
  return out;
}

/** fetch with a timeout; never throws, returns the status and headers or the error text. */
export async function probe(url: string, init: RequestInit = {}, ms = 20000) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
    const body = init.method === 'HEAD' ? new Uint8Array() : new Uint8Array(await res.arrayBuffer());
    const headers: Record<string, string> = {};
    res.headers.forEach((v, k) => { headers[k] = v; });
    return { ok: true as const, status: res.status, headers, body, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false as const, status: 0, headers: {} as Record<string, string>, body: new Uint8Array(), ms: Date.now() - t0, error: String((e as Error)?.message ?? e) };
  }
}

/** One JSON-RPC eth_call against X Layer. */
export async function ethCall(to: string, data: string, block = 'latest', overrides?: unknown): Promise<{ result?: string; error?: { message: string; data?: string } }> {
  const params: unknown[] = [{ to, data }, block];
  if (overrides) params.push(overrides);
  return rpc('eth_call', params);
}

export async function rpc(method: string, params: unknown[]): Promise<any> {
  const res = await fetch(XLAYER_RPC, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    signal: AbortSignal.timeout(30000),
  });
  return res.json();
}

/** Stops a script that needs a developer key, with plain instructions. Never prints the key. */
export function requireDeveloperKey(scopes: string): string {
  const key = process.env.TAPERELAY_KEY;
  if (!key || !key.startsWith('trk1_')) {
    console.error(`This script needs a TapeRelay developer key with: ${scopes}.`);
    console.error('Put it in spikes/.env as TAPERELAY_KEY=trk1_... (the file is git-ignored) and run it with:');
    console.error('  npm run <script name>   (the npm scripts pass --env-file=.env)');
    process.exit(1);
  }
  return key;
}
