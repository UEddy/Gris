// Items 3, 4 and 5 (needs YOUR developer key; I do not run this).
//  3. After a record is released on one node, are the bytes still readable there?
//  4. Is release per node, so exactly one copy can be removed for the demo?
//  5. Does repairReplicas restore the copy on that node, and what does it return?
// It also re-checks item 2 on a real 1 MiB block.
//
// What it does, in order: uploads a small random PUBLIC test file (2.5 MiB of random bytes, nothing
// secret) to your key's nodes, checks every object on every node, releases the objects on ONE node
// only, checks again, repairs, checks again. With --cleanup it then deletes the test file everywhere.
// Cost: no gas, no BEM. It uses about 2.5 MiB of your free 5 GiB on each node.
// Key scopes needed: "store and read files" (objects) and "delete files" (release).
// Run: npm run 03 -- [--target <server name>] [--cleanup]
import { randomBytes } from 'node:crypto';
import { createTapeStore, checkReplicas, repairReplicas } from '@tapestore/client';
import { fileObjects, developerKeyAuth } from '@taperelay/client';
import { probe, report, requireDeveloperKey, sha256hex, type Check } from './lib.ts';
import { watchedSet, assertNotWatched, assertQuietWindow } from './guard.ts';

const key = requireDeveloperKey('"store and read files" and "delete files"');
// The guard runs before anything is uploaded: quiet part of the hour, and the watched set is known.
assertQuietWindow();
const watched = await watchedSet();
const args = process.argv.slice(2);
const cleanup = args.includes('--cleanup');
const targetArg = args.includes('--target') ? args[args.indexOf('--target') + 1] : undefined;

const store = createTapeStore({ developerKey: key });
const c = store.client;
const auth = developerKeyAuth(key);
const servers: string[] = store.servers;
const hostOf = (s: string) => s.slice(0, s.lastIndexOf(':'));
const hosts = [...new Set(servers.map(hostOf))];
console.log(`circuit ${store.account}; servers in the key: ${servers.join(', ')}`);

const checks: Check[] = [];
const log: Record<string, unknown> = { circuit: store.account, servers };

async function headAll(objects: string[]) {
  const out: Record<string, Record<string, number>> = {};
  for (const h of hosts) {
    out[h] = {};
    for (const o of objects) out[h][o] = (await probe(`https://${h}/v1/objects/${o}`, { method: 'HEAD' })).status;
  }
  return out;
}
const recorded = async (objects: string[]) => checkReplicas(c, servers, auth, objects);

// 1. Upload the test file and wait until every node has a result.
const bytes = new Uint8Array(randomBytes(2.5 * 1024 * 1024));
const up = await store.upload(bytes, { name: `gris-spike-${Date.now()}.bin`, contentType: 'application/octet-stream' });
const settled = await up.settled;
const objects: string[] = await fileObjects(c, servers, 'manifest', up.manifest);
// Only this run's own random test file may be released, repaired or removed below.
assertNotWatched(watched, [up.manifest, ...objects], 'release, repair and cleanup of the test file');
log.upload = { manifest: up.manifest, size: up.size, objects, settled };
console.log(`uploaded ${up.manifest} (${objects.length} objects)`);

const before = { head: await headAll(objects), recorded: await recorded(objects) };
log.before = before;
checks.push({ id: '3.baseline', question: 'after upload, every object is recorded on every node in the key', request: 'checkReplicas(client, servers, auth, objects)',
  response: before.recorded, pass: Object.values(before.recorded).every((r: any) => Array.isArray(r.missing) && r.missing.length === 0) });

// Item 2 on a real 1 MiB block: a ranged read of the LARGEST object. (The first run on Nov 25 took objects[0], which
// was a 96-byte index or envelope object, so the range past its end correctly answered 416. That was a spike bug.)
{
  const h = hosts[0];
  const sizes = await Promise.all(objects.map(async (o) => ({ o, size: Number((await probe(`https://${h}/v1/objects/${o}`, { method: 'HEAD' })).headers['content-length'] ?? 0) })));
  const { o: block, size } = sizes.reduce((a, b) => (b.size > a.size ? b : a));
  const full = await probe(`https://${h}/v1/objects/${block}`);
  const r = await probe(`https://${h}/v1/objects/${block}`, { headers: { Range: 'bytes=524288-528383' } });
  const ok = size > 528384 ? full.status === 200 && sha256hex(full.body) === block && r.status === 206 && sha256hex(r.body) === sha256hex(full.body.slice(524288, 528384)) : null;
  checks.push({ id: '2.block', question: 'ranged GET on a 1 MiB block returns exactly those bytes', request: `GET https://${h}/v1/objects/${block} (largest of ${objects.length}, ${size} bytes)  Range: bytes=524288-528383`,
    response: { fullBytes: full.body.length, status: r.status, contentRange: r.headers['content-range'] ?? null }, pass: ok,
    ...(ok === null ? { note: 'no object is larger than 516 KiB, so the range cannot be tested on this file' } : {}) });
}

// 2. Release on ONE node only.
const target = targetArg ?? servers[0];
await c.release(target, auth, objects);
await new Promise((r) => setTimeout(r, 5000));
const after = { head: await headAll(objects), recorded: await recorded(objects), recycleBin: await c.released(target, auth, { limit: 100 }).catch((e: any) => ({ error: e?.code ?? String(e) })) };
log.release = { target, after };
const tHost = hostOf(target);
const stillReadable = objects.every((o) => after.head[tHost][o] === 200);
const rangeAfter = await probe(`https://${tHost}/v1/objects/${objects[0]}`, { headers: { Range: 'bytes=0-1023' } });
checks.push({ id: '3.readable-after-release', question: `after release on ${target}, the bytes are still readable there`, request: `HEAD and ranged GET on ${tHost} for each object`,
  response: { head: after.head[tHost], rangedGetStatus: rangeAfter.status }, pass: null,
  note: stillReadable ? 'YES: bytes still served after release, so HEAD cannot show coverage; track records' : 'NO: bytes gone right after release' });
const targetMissing = (after.recorded as any)[target]?.missing ?? null;
const othersOk = servers.filter((s) => s !== target && hostOf(s) !== tHost).every((s) => ((after.recorded as any)[s]?.missing ?? []).length === 0);
checks.push({ id: '4.per-node', question: 'release removed the record on the target node only', request: `client.release("${target}", auth, objects) then checkReplicas`,
  response: after.recorded, pass: Array.isArray(targetMissing) && targetMissing.length === objects.length && othersOk,
  note: `target missing ${targetMissing?.length ?? 'n/a'} of ${objects.length}; other nodes intact: ${othersOk}` });

// 3. Repair and check again.
const repair = await repairReplicas(c, after.recorded, auth);
await new Promise((r) => setTimeout(r, 5000));
const repaired = await recorded(objects);
log.repair = { result: repair, recordedAfter: repaired };
checks.push({ id: '5.repair', question: `repairReplicas restores the record on ${target}`, request: 'repairReplicas(client, report, auth) then checkReplicas',
  response: { repair, recordedAfter: repaired }, pass: ((repaired as any)[target]?.missing ?? [1]).length === 0,
  note: `repair result for target: ${JSON.stringify((repair as any)[target])}` });

if (cleanup) {
  log.cleanup = await store.remove(up.manifest, { keep: [] });
  console.log('cleanup:', JSON.stringify(log.cleanup));
}

report('03-05-release-repair', checks, log, { local: true });
