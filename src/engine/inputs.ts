// The three coverage inputs, turned into FileRefs (every object a file needs, and the nodes it should be on).
//  1. share link  (keyless: the file key is in the link, so the index can be opened without downloading the blocks)
//  2. manifest hash of a public file (keyless: public index objects are plain hashes)
//  3. owner-signed listing (records per node; see listing.ts)
// This module only uses small, browser-safe parts of the client library. How objects are read and how a circuit's
// nodes are found is injected (Readers): node-deps.ts gives the official client and kernel to the CLI, the watcher
// and the Action; src/web/readers.ts gives the dashboard a small fetch-based version.
import { parseShareLink } from '@taperelay/client/src/sharelink.mjs';
import { openEnvelopeWithKey, openIndex } from '@taperelay/client/src/encrypted.mjs';
import { layoutOf, CHUNK, ENCRYPTED_CHUNK, FANOUT, MAX_MANIFEST, checkManifest } from '@taperelay/client/src/manifest.mjs';
import { hex, normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { HEX64 } from './http.ts';
import type { FileRef, ObjectRef, Server } from './types.ts';

export type Input =
  | { kind: 'share-link'; link: string }
  | { kind: 'manifest'; hash: string }
  | { kind: 'circuit'; circuit: string }
  | { kind: 'invalid'; reason: string };

/** How the engine reads an object (verified against its hash) and finds a circuit's nodes. */
export type Readers = {
  readObject: (servers: Server[], hash: string, opts?: { maxBytes?: number }) => Promise<Uint8Array>;
  nodesOf: (circuit: string) => Promise<Server[]>;
};

/** Works out what the user pasted. */
export function parseInput(raw: string): Input {
  const s = raw.trim();
  if (/^https?:\/\//i.test(s)) {
    try { parseShareLink(s); return { kind: 'share-link', link: s }; } catch (e) {
      const noKey = /钥匙|key/i.test(String((e as Error)?.message ?? ''));
      return { kind: 'invalid', reason: noKey ? 'this share link has no file key (#k=...); ask the owner for a full link, or connect as the owner' : 'not a TapeRelay share link (expected https://<player>/f/<circuit>/<hash>#k=<key>)' };
    }
  }
  const h = s.toLowerCase().replace(/^0x/, '');
  if (HEX64.test(h)) return { kind: 'manifest', hash: h };
  const c = normalizeCircuitInput(s.replace(/^tape:\/\//, '').replace(/\/$/, ''));
  if (c) return { kind: 'circuit', circuit: c };
  return { kind: 'invalid', reason: 'paste a share link, a 64-character manifest hash, or a circuit name such as 1.2.0' };
}

/** Port 443 first: :4246 did not answer from my cloud machine in Phase 1. */
export const prefer443 = (servers: Server[]) => [...servers].sort((a, b) => Number(b.endsWith(':443')) - Number(a.endsWith(':443')));

const hashesIn = (b: Uint8Array) => Array.from({ length: b.length / 32 }, (_, i) => hex(b.subarray(i * 32, i * 32 + 32)) as string);

function parseLink(link: string) {
  let s: any;
  try { s = parseShareLink(link); } catch (e) {
    const noKey = /钥匙|key/i.test(String((e as Error)?.message ?? ''));
    throw Object.assign(new Error(noKey ? 'this share link has no file key (#k=...), so its blocks cannot be listed without the owner' : 'not a TapeRelay share link'), { code: noKey ? 'no-key' : 'bad-link' });
  }
  if (!s.fileKey) throw Object.assign(new Error('this share link has no file key (#k=...), so its blocks cannot be listed without the owner'), { code: 'no-key' });
  return s as { circuit: string; envelope: string; fileKey: Uint8Array };
}

/** Share link -> FileRef. Reads only the envelope and index objects, never the data blocks. */
export async function shareLinkFile(link: string, r: Readers, servers?: Server[]): Promise<FileRef> {
  const s = parseLink(link);
  const nodes = servers ?? (await r.nodesOf(s.circuit));
  const order = prefer443(nodes);
  const key = Uint8Array.from(s.fileKey);
  try {
    const { manifest } = openEnvelopeWithKey(await r.readObject(order, s.envelope), key);
    const { n, levels, lower } = layoutOf(manifest.size, ENCRYPTED_CHUNK);
    const top = hashesIn(openIndex(await r.readObject(order, manifest.index), 0, 0, levels === 1 ? n : lower, key));
    const chunks: string[] = [];
    if (levels === 1) chunks.push(...top);
    else for (let j = 0; j < lower; j++) chunks.push(...hashesIn(openIndex(await r.readObject(order, top[j]), 1, j, Math.min(FANOUT, n - j * FANOUT), key)));
    const objects: ObjectRef[] = [
      { hash: manifest.index, role: 'index' },
      ...(levels === 2 ? top.map((h) => ({ hash: h, role: 'index' as const })) : []),
      ...chunks.map((h) => ({ hash: h, role: 'chunk' as const })),
      { hash: s.envelope, role: 'envelope' },
    ];
    return { id: s.envelope, kind: 'encrypted', source: 'share-link', name: manifest.name ?? null, size: manifest.size, circuit: s.circuit, servers: nodes, objects };
  } finally {
    key.fill(0);
  }
}

/** Public manifest hash -> FileRef. Needs the nodes, from a circuit name or given directly. */
export async function manifestFile(hash: string, servers: Server[], circuit: string | null, r: Readers): Promise<FileRef> {
  const order = prefer443(servers);
  const text = new TextDecoder().decode(await r.readObject(order, hash, { maxBytes: MAX_MANIFEST }));
  const { manifest, error } = checkManifest(text);
  if (error || manifest?.type !== 'public') throw Object.assign(new Error('that hash is not a public file manifest (it may be an encrypted file: use its share link)'), { code: 'not-manifest' });
  const { n, levels } = layoutOf(manifest.size, CHUNK);
  const top = hashesIn(await r.readObject(order, manifest.index));
  const chunks: string[] = [];
  if (levels === 1) chunks.push(...top);
  else for (const h of top) chunks.push(...hashesIn(await r.readObject(order, h)));
  if (chunks.length !== n) throw Object.assign(new Error('the index does not match the manifest size'), { code: 'bad-length' });
  const objects: ObjectRef[] = [
    { hash: manifest.index, role: 'index' },
    ...(levels === 2 ? top.map((h) => ({ hash: h, role: 'index' as const })) : []),
    ...chunks.map((h) => ({ hash: h, role: 'chunk' as const })),
    { hash, role: 'manifest' },
  ];
  return { id: hash, kind: 'public', source: 'manifest', name: manifest.name ?? null, size: manifest.size, circuit, servers, objects };
}
