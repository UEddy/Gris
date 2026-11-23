// Phase 1b, item 3: can containers and sites be listed on chain, so a network-wide census of
// TapeRelay circuits and their public files is possible?
// Route: TapeOut factory -> every processor -> every circuit -> its container (opener.accountOf)
// -> the container's on-chain site (SiteRegistry pathCount / pathsRange / fileInfo).
// A circuit that uses TapeRelay has the discovery file .well-known/taperelay.json on its site.
// Read-only, batched through Multicall3. Run: npm run 1b:03
import { encodeAggregate3, decodeAggregate3, MULTICALL3, createClient, fileObjects, parseDiscovery } from '@taperelay/client';
import { encodeCall, decodeResult } from '@taperelay/client/vendor/tapekit-kernel/abi.js';
import { NODES, probe, report, type Check } from '../src/lib.ts';
import { rpc, sel, word } from './rpc.ts';

const FACTORY = '0x1f09daefa827f02cbb40967cc91b259763760761';
const OPENER = '0x536add8f30f03b69f6fbf29d425a816a0dc50106';
const SITES = '0xd6efb7adcc9c83dc4924ad56f6a8e4e969b9adb6';
const DISCOVERY = '.well-known/taperelay.json';

type Call = { to: string; data: string };
async function many(calls: Call[], batch = 200): Promise<Array<string | null>> {
  const out: Array<string | null> = [];
  for (let i = 0; i < calls.length; i += batch) {
    const part = calls.slice(i, i + batch);
    const r = await rpc('eth_call', [{ to: MULTICALL3, data: encodeAggregate3(part) }, 'latest']);
    if (!r.result) throw new Error(`multicall failed at ${i}: ${JSON.stringify(r.error)}`);
    for (const x of decodeAggregate3(r.result, part.length)) out.push(x.ok ? x.data : null);
  }
  return out;
}
const u = (hex: string | null) => (hex && hex.length >= 66 ? BigInt(hex.slice(0, 66)) : null);
const a = (hex: string | null) => (hex && hex.length >= 66 ? '0x' + hex.slice(26, 66) : null);
const checks: Check[] = [];

// 1. Processors and circuits.
const cpuCount = Number(u((await rpc('eth_call', [{ to: FACTORY, data: sel('cpuCount()') }, 'latest'])).result));
const cpus = (await many(Array.from({ length: cpuCount + 1 }, (_, i) => ({ to: FACTORY, data: sel('cpus(uint256)') + word(i) })))).map(a);
const cpuList = [...new Set(cpus.filter((x): x is string => Boolean(x)))];
const nextIds = (await many(cpuList.map((c) => ({ to: c, data: sel('nextId()') })))).map((x) => Number(u(x) ?? 0n));
const circuits: Array<{ cpuIndex: number; cpu: string; id: number }> = [];
cpuList.forEach((cpu, k) => { for (let id = 1; id <= nextIds[k]; id++) circuits.push({ cpuIndex: cpus.indexOf(cpu), cpu, id }); });
checks.push({ id: '1b.3.circuits', question: 'every processor and circuit can be listed from the factory', request: `${FACTORY} cpuCount(), cpus(i); each processor nextId()`,
  response: { cpuCount, processors: cpuList.length, circuits: circuits.length }, pass: circuits.length > 0, note: `${cpuList.length} processors, ${circuits.length} circuits` });

// 2. Containers, and which are opened.
const accounts = (await many(circuits.map((c) => ({ to: OPENER, data: encodeCall(sel('accountOf(address,uint256)'), ['address', 'uint256'], [c.cpu, BigInt(c.id)]) })))).map(a);
const opened = (await many(circuits.map((c) => ({ to: OPENER, data: encodeCall(sel('isOpened(address,uint256)'), ['address', 'uint256'], [c.cpu, BigInt(c.id)]) })))).map((x) => u(x) === 1n);
checks.push({ id: '1b.3.containers', question: 'every circuit maps to its container address on chain (opener.accountOf)', request: `${OPENER} accountOf(circuits, id), isOpened(circuits, id) for each circuit`,
  response: { circuits: circuits.length, withAddress: accounts.filter(Boolean).length, opened: opened.filter(Boolean).length }, pass: accounts.every(Boolean),
  note: `${opened.filter(Boolean).length} of ${circuits.length} containers opened` });

// 3. Sites: path counts, then path lists for the non-empty ones.
const idxOpened = circuits.map((_, i) => i).filter((i) => opened[i] && accounts[i]);
const counts = (await many(idxOpened.map((i) => ({ to: SITES, data: encodeCall(sel('pathCount(address)'), ['address'], [accounts[i]]) })))).map((x) => Number(u(x) ?? 0n));
const withSite = idxOpened.filter((_, k) => counts[k] > 0);
const pathsOf = new Map<number, string[]>();
const rangeCalls = withSite.map((i) => ({ to: SITES, data: encodeCall(sel('pathsRange(address,uint256,uint256)'), ['address', 'uint256', 'uint256'], [accounts[i], 0n, BigInt(Math.min(counts[idxOpened.indexOf(i)], 100))]) }));
(await many(rangeCalls, 50)).forEach((hex, k) => { pathsOf.set(withSite[k], hex ? (decodeResult(['string[]'], hex)[0] as string[]) : []); });
const totalPaths = [...pathsOf.values()].reduce((n, p) => n + p.length, 0);
checks.push({ id: '1b.3.sites', question: 'container sites and their file paths can be listed on chain', request: `${SITES} pathCount(container), pathsRange(container, 0, n)`,
  response: { containersChecked: idxOpened.length, withSite: withSite.length, totalPaths }, pass: withSite.length > 0, note: `${withSite.length} containers have a site, ${totalPaths} paths listed` });

// 4. TapeRelay circuits: sites with the discovery file. Read each discovery file and note its nodes.
const tr = withSite.filter((i) => pathsOf.get(i)!.includes(DISCOVERY));
const discReads = await many(tr.map((i) => ({ to: SITES, data: encodeCall(sel('read(address,string)'), ['address', 'string'], [accounts[i], DISCOVERY]) })), 25);
const nameOf = (i: number) => `${circuits[i].id}.2.${circuits[i].cpuIndex}`;
const trCircuits = tr.map((i, k) => {
  let servers: string[] = [];
  try {
    const bytes = decodeResult(['bytes'], discReads[k]!)[0] as Uint8Array;
    const d = parseDiscovery(bytes, nameOf(i) + '.tape');
    servers = (d.serverNames ?? (d.servers ?? []).map((s: any) => s?.name ?? s)).filter((s: unknown) => typeof s === 'string');
  } catch { /* unreadable */ }
  return { circuit: nameOf(i), container: accounts[i], servers, otherPaths: pathsOf.get(i)!.filter((p) => p !== DISCOVERY) };
});
const nodeUse: Record<string, number> = {};
for (const c of trCircuits) for (const h of new Set(c.servers.map((s) => s.split(':')[0]))) nodeUse[h] = (nodeUse[h] ?? 0) + 1;
checks.push({ id: '1b.3.taperelay-circuits', question: 'circuits that use TapeRelay can be found on chain (discovery file on their site)', request: `paths include "${DISCOVERY}"; read(container, path) for each`,
  response: { count: trCircuits.length, nodeUse, circuits: trCircuits }, pass: trCircuits.length > 0, note: `${trCircuits.length} TapeRelay circuits; nodes used: ${JSON.stringify(nodeUse)}` });

// 5. Public file lists on those sites: any other .well-known/taperelay path, or files typed as a TapeRelay manifest.
const candidates: Array<{ circuit: string; container: string; path: string }> = [];
for (const c of trCircuits) for (const p of c.otherPaths) candidates.push({ circuit: c.circuit, container: c.container!, path: p });
const infos = await many(candidates.map((x) => ({ to: SITES, data: encodeCall(sel('fileInfo(address,string)'), ['address', 'string'], [x.container, x.path]) })), 50);
const typed = candidates.map((x, k) => {
  let contentType = null as string | null, size = null as number | null;
  try { const v = decodeResult(['uint', 'string', 'bytes32', 'uint', 'uint'], infos[k]!); size = Number(v[0]); contentType = String(v[1]); } catch { /* skip */ }
  return { ...x, contentType, size };
});
const manifests = typed.filter((t) => /taperelay/i.test(t.contentType ?? '') || t.path.startsWith('.well-known/taperelay'));
checks.push({ id: '1b.3.public-lists', question: 'TapeRelay circuits publish public file manifests or file lists on their sites', request: 'fileInfo(container, path) for every other path on TapeRelay circuit sites',
  response: { otherPaths: typed.length, taperelayTyped: manifests, sample: typed.slice(0, 40) }, pass: null,
  note: `${typed.length} other site paths on TapeRelay circuits; ${manifests.length} look like TapeRelay manifests or lists` });

// 5b. Share links inside any on-chain site file (all sites, not only TapeRelay ones): taperelay.com/f/<circuit>/<hash>.
const allPaths: Array<{ container: string; path: string; circuit: string }> = [];
for (const [i, ps] of pathsOf) for (const p of ps) allPaths.push({ container: accounts[i]!, path: p, circuit: nameOf(i) });
const sizes = await many(allPaths.map((x) => ({ to: SITES, data: encodeCall(sel('fileInfo(address,string)'), ['address', 'string'], [x.container, x.path]) })), 50);
const small = allPaths.filter((_, k) => { try { return Number(decodeResult(['uint', 'string', 'bytes32', 'uint', 'uint'], sizes[k]!)[0]) <= 96000; } catch { return false; } });
const bodies = await many(small.map((x) => ({ to: SITES, data: encodeCall(sel('read(address,string)'), ['address', 'string'], [x.container, x.path]) })), 10);
const linkRe = /\/f\/([0-9a-z.]+\.tape)\/([0-9a-f]{64})(#[^"'\s<>)]*)?/g;
const found = new Map<string, { circuit: string; hash: string; fragment: string | null; foundIn: string[] }>();
small.forEach((x, k) => {
  if (!bodies[k]) return;
  let text = '';
  try { text = new TextDecoder().decode(decodeResult(['bytes'], bodies[k]!)[0] as Uint8Array); } catch { return; }
  for (const m of text.matchAll(linkRe)) {
    const key = `${m[1]}/${m[2]}`;
    const e = found.get(key) ?? { circuit: m[1], hash: m[2], fragment: m[3] ?? null, foundIn: [] };
    e.foundIn.push(`${x.circuit}:${x.path}`);
    found.set(key, e);
  }
});
const linked = [];
for (const e of found.values()) {
  const heads = await Promise.all(NODES.map((n) => probe(`https://${n}/v1/objects/${e.hash}`, { method: 'HEAD' })));
  linked.push({ ...e, fragment: e.fragment ? '(present, key not recorded)' : null, copiesOfFirstObject: heads.filter((r) => r.status === 200).length, statuses: Object.fromEntries(NODES.map((n, j) => [n, heads[j].status])) });
}
checks.push({ id: '1b.3.share-links', question: 'share links to TapeRelay files that appear inside on-chain site files', request: `read(container, path) for every site file up to 96,000 bytes (${small.length} of ${allPaths.length}); regex /f/<circuit>.tape/<sha256>`,
  response: { scanned: small.length, ofPaths: allPaths.length, links: linked }, pass: null,
  note: `${linked.length} distinct linked files; ${linked.filter((l) => l.copiesOfFirstObject < 2).length} whose first object has fewer than 2 copies` });

// 5c. Any 64-hex string inside a TapeRelay circuit's site files that a node actually serves (HEAD 200).
const trContainers = new Set(trCircuits.map((c) => c.container));
const hexes = new Map<string, Set<string>>();
small.forEach((x, k) => {
  if (!bodies[k] || !trContainers.has(x.container)) return;
  let text = '';
  try { text = new TextDecoder().decode(decodeResult(['bytes'], bodies[k]!)[0] as Uint8Array); } catch { return; }
  for (const m of text.matchAll(/(?<![0-9a-fA-Fx])([0-9a-f]{64})(?![0-9a-fA-F])/g)) { const set = hexes.get(m[1]) ?? new Set(); set.add(`${x.circuit}:${x.path}`); hexes.set(m[1], set); }
});
const served = [];
for (const [h, where] of hexes) {
  const heads = await Promise.all(NODES.map((n) => probe(`https://${n}/v1/objects/${h}`, { method: 'HEAD' })));
  const copies = heads.filter((r) => r.status === 200).length;
  if (!copies) continue;
  let kind = 'object (not a public manifest)', objects: string[] = [], minCopies = copies;
  try {
    const own = NODES.filter((_, j) => heads[j].status === 200).map((n) => `${n}:443`);
    objects = await fileObjects(createClient(), own, 'manifest', h);
    kind = 'public file manifest';
    for (const o of objects) {
      const hs = await Promise.all(NODES.map((n) => probe(`https://${n}/v1/objects/${o}`, { method: 'HEAD' })));
      minCopies = Math.min(minCopies, hs.filter((r) => r.status === 200).length);
    }
  } catch { /* not a public manifest: maybe an envelope or a block */ }
  served.push({ hash: h, foundIn: [...where], kind, copies, objects: objects.length, minCopies });
}
const manifestsFound = served.filter((x) => x.kind === 'public file manifest');
checks.push({ id: '1b.3.hashes-in-sites', question: 'hashes written into TapeRelay circuit sites that nodes serve, and their copy counts', request: `${hexes.size} distinct 64-hex strings; HEAD on relay1 to relay5; fileObjects(manifest) on each served one`,
  response: { candidates: hexes.size, served }, pass: null,
  note: `${served.length} served by a node; ${manifestsFound.length} are public file manifests; ${served.filter((x) => x.minCopies < 2).length} with fewer than 2 copies of some object` });

// 6. For any public manifest found, count healthy copies of every object (HEAD 200 on the file's own nodes).
const client = createClient();
const census: Array<Record<string, unknown>> = [];
for (const m of manifests) {
  try {
    const bytes = decodeResult(['bytes'], (await rpc('eth_call', [{ to: SITES, data: encodeCall(sel('read(address,string)'), ['address', 'string'], [m.container, m.path]) }, 'latest'])).result)[0] as Uint8Array;
    const text = new TextDecoder().decode(bytes);
    const hashes = [...new Set(text.match(/[0-9a-f]{64}/g) ?? [])];
    const servers = trCircuits.find((c) => c.circuit === m.circuit)!.servers;
    for (const h of hashes.slice(0, 200)) {
      let objects: string[] = [];
      try { objects = await fileObjects(client, servers.filter((s) => s.endsWith(':443')), 'manifest', h); } catch { continue; }
      const copies: number[] = [];
      for (const o of objects) {
        const heads = await Promise.all(NODES.map((n) => probe(`https://${n}/v1/objects/${o}`, { method: 'HEAD' })));
        copies.push(heads.filter((r) => r.status === 200).length);
      }
      census.push({ circuit: m.circuit, path: m.path, manifest: h, objects: objects.length, minCopies: Math.min(...copies) });
    }
  } catch (e) { census.push({ circuit: m.circuit, path: m.path, error: String(e).slice(0, 200) }); }
}
const weak = census.filter((c) => typeof c.minCopies === 'number' && (c.minCopies as number) < 2);
checks.push({ id: '1b.3.census', question: 'public files found on chain, and how many have fewer than 2 healthy copies', request: 'fileObjects + HEAD on relay1 to relay5 for each manifest hash found',
  response: { files: census.length, fewerThan2: weak.length, census }, pass: null, note: `${census.length} public files found on chain; ${weak.length} with fewer than 2 healthy copies` });

report('1b-03-census', checks, { factory: FACTORY, opener: OPENER, siteRegistry: SITES });
