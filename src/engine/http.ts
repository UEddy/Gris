// Keyless reads against TapeRelay nodes: HEAD and GET /v1/objects/{sha256}. Every call takes an injectable fetch,
// so tests run against fake nodes. Nodes are always reached on port 443 (Phase 1: :4246 did not answer from my cloud machine).
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { HeadResult, SampleResult, Server } from './types.ts';

export type Fetch = typeof fetch;
export const hostOf = (s: Server) => (s.includes(':') ? s.slice(0, s.lastIndexOf(':')) : s);
export const hostsOf = (servers: Server[]) => [...new Set(servers.map(hostOf))];
export const sha256hex = (b: Uint8Array) => bytesToHex(sha256(b));
export const HEX64 = /^[0-9a-f]{64}$/;

export async function headObject(f: Fetch, host: string, hash: string, timeoutMs = 15000): Promise<HeadResult> {
  const t0 = Date.now();
  try {
    const r = await f(`https://${host}/v1/objects/${hash}`, { method: 'HEAD', signal: AbortSignal.timeout(timeoutMs) });
    const len = r.headers.get('content-length');
    return { status: r.status, length: len === null ? null : Number(len), ms: Date.now() - t0, error: null };
  } catch (e) {
    return { status: 0, length: null, ms: Date.now() - t0, error: String((e as Error)?.message ?? e).slice(0, 200) };
  }
}

/** Full read of one object (at most 1 MiB) and its SHA-256, for the rotating sample. */
export async function getObjectHash(f: Fetch, host: string, hash: string, timeoutMs = 30000): Promise<SampleResult> {
  const t0 = Date.now();
  try {
    const r = await f(`https://${host}/v1/objects/${hash}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (r.status !== 200) return { status: r.status, sha256: null, bytes: 0, ms: Date.now() - t0, error: null };
    const b = new Uint8Array(await r.arrayBuffer());
    return { status: 200, sha256: sha256hex(b), bytes: b.length, ms: Date.now() - t0, error: null };
  } catch (e) {
    return { status: 0, sha256: null, bytes: 0, ms: Date.now() - t0, error: String((e as Error)?.message ?? e).slice(0, 200) };
  }
}

export async function nodeInfo(f: Fetch, host: string, timeoutMs = 15000): Promise<{ ok: boolean; ms: number; info: any }> {
  const t0 = Date.now();
  try {
    const r = await f(`https://${host}/v1/info`, { signal: AbortSignal.timeout(timeoutMs) });
    return { ok: r.status === 200, ms: Date.now() - t0, info: r.status === 200 ? await r.json() : null };
  } catch {
    return { ok: false, ms: Date.now() - t0, info: null };
  }
}

/** Runs tasks with a concurrency limit, keeping order. */
export async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]); } }));
  return out;
}
