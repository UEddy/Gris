// Fake TapeRelay nodes in memory, behind a fetch function, so the engine is tested without the network.
import { createHash } from 'node:crypto';
import { generateKeyPair, planEncryptedFile, planPublicFile, shareLink, CHUNK } from '@taperelay/client';

export const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
export const HOSTS = ['relay1.taperelay.com', 'relay2.taperelay.com', 'relay3.taperelay.com', 'relay4.taperelay.com', 'relay5.taperelay.com'];
export const SERVERS3 = HOSTS.slice(0, 3).map((h) => `${h}:443`);

export const RETENTION = { afterLastReferenceDays: 30, afterNotOkDays: 90, afterOverQuotaDays: 90, inboxDays: 30, uploadDays: 30 };

export class FakeNetwork {
  objects = new Map<string, Map<string, Uint8Array>>();
  status = new Map<string, number>();     // `${host}|${hash}` or `${host}|*` -> forced status
  corrupt = new Set<string>();            // `${host}|${hash}`: serve wrong bytes with the right length
  wrongLength = new Set<string>();        // `${host}|${hash}`: report a different content-length
  down = new Set<string>();               // hosts that throw
  requests: string[] = [];

  put(host: string, bytes: Uint8Array) { const m = this.objects.get(host) ?? new Map(); m.set(sha(bytes), bytes); this.objects.set(host, m); return sha(bytes); }
  putAll(hosts: string[], items: Uint8Array[]) { for (const h of hosts) for (const b of items) this.put(h, b); }
  remove(host: string, hash: string) { this.objects.get(host)?.delete(hash); }

  fetch: typeof fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const host = url.hostname, method = (init?.method ?? 'GET').toUpperCase();
    this.requests.push(`${method} ${host}${url.pathname}`);
    if (this.down.has(host)) throw new TypeError('fetch failed');
    if (url.pathname === '/v1/info') {
      const op = String(HOSTS.indexOf(host) + 1);
      return Response.json({ protocol: 'taperelay', quota: { storageBytes: 5368709120 }, retention: RETENTION, pricing: { payments: [{ chain: 'eip155:196', contract: '0x0b02e11b0d4aa2ba7f497422d3aca59e6e2463c6', operator: op }] } });
    }
    const m = /^\/v1\/objects\/([0-9a-f]{64})$/.exec(url.pathname);
    if (!m) return new Response('not found', { status: 404 });
    const h = m[1];
    const forced = this.status.get(`${host}|${h}`) ?? this.status.get(`${host}|*`);
    if (forced) return new Response(method === 'HEAD' ? null : 'x', { status: forced });
    const b = this.objects.get(host)?.get(h);
    if (!b) return new Response(method === 'HEAD' ? null : JSON.stringify({ error: 'not-found' }), { status: 404, headers: { 'content-type': 'application/json' } });
    let body = b;
    if (this.corrupt.has(`${host}|${h}`)) { body = Uint8Array.from(b); body[0] ^= 0xff; }
    const len = this.wrongLength.has(`${host}|${h}`) ? b.length + 1 : b.length;
    const headers = { 'content-length': String(len), 'content-type': 'application/octet-stream', etag: `"${h}"` };
    return method === 'HEAD' ? new Response(null, { status: 200, headers }) : new Response(body as unknown as BodyInit, { status: 200, headers: { ...headers, 'content-length': String(body.length) } });
  };
}

/** A real encrypted file (planned by the client library) and its share link. */
export async function encryptedFile(size: number, name = 'test.bin') {
  const bytes = new Uint8Array(size).map((_, i) => (i * 31 + 7) & 255);
  const kp = generateKeyPair();
  const plan = await planEncryptedFile(bytes, { name, contentType: 'application/octet-stream', from: '1.2.0.tape', selfKey: kp.publicKey });
  const items: Uint8Array[] = [];
  for (let i = 0; i < plan.chunkHashes.length; i++) items.push(await plan.chunkBytes(i));
  for (const ix of plan.indexObjects) items.push(ix.bytes);
  items.push(plan.envelope.bytes);
  const link = shareLink({ base: 'https://www.taperelay.com', circuit: '1.2.0.tape', envelope: plan.envelope.sha256, fileKey: plan.fileKey });
  return { plan, items, link, envelope: plan.envelope.sha256 as string, chunkHashes: plan.chunkHashes as string[], indexHashes: plan.indexObjects.map((x: any) => x.sha256) as string[] };
}

/** A real public file (planned by the client library) with its manifest object. */
export async function publicFile(size: number, name = 'pub.bin') {
  const bytes = new Uint8Array(size).map((_, i) => (i * 13 + 1) & 255);
  const plan = await planPublicFile(bytes, { name, contentType: 'application/octet-stream', withManifest: true });
  const items: Uint8Array[] = [];
  for (let i = 0; i < plan.chunkHashes.length; i++) items.push(bytes.slice(i * CHUNK, Math.min(bytes.length, (i + 1) * CHUNK)));
  for (const ix of plan.indexObjects) items.push(ix.bytes);
  items.push(plan.manifestObject.bytes);
  return { plan, items, manifest: plan.manifestObject.sha256 as string, chunkHashes: plan.chunkHashes as string[] };
}
