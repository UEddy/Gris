// One-off, for the video's alert and repair scene: releases the record of gris-test.txt on EXACTLY ONE node, so the
// owner's signed check can show a real dropped record and repair it. Nothing else.
//
// Refuses unless all of these hold (spike guard rules, plus a few of its own):
//  - the share link is for a file named exactly "gris-test.txt" on Gris's own circuit 1.2.449;
//  - none of its objects is in the watched set (config/targets.json), and it is not a whitepaper;
//  - it is between minute 05 and 40 of the hour (UTC), so it never overlaps the watcher's epoch;
//  - --node names exactly one node, and that node is one of the file's nodes;
//  - the developer key is for 1.2.449, has ONLY the "release" scope ("delete files"), and expires within 7 days;
//  - I type the file name back to confirm.
// The key is typed at a hidden prompt, kept in memory only, and never printed or saved.
// Local (WSL Ubuntu), from spikes/:
//   npx tsx src/release-one.ts --link '<gris-test.txt share link>' --node relay2.taperelay.com
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { createStoreClient } from '@tapestore/client';
import { developerKeyAuth, describeDeveloperKey } from '@taperelay/client/src/devkey.mjs';
import { probe } from './lib.ts';
import { assertNotWatched, assertQuietWindow, watchedSet } from './guard.ts';

const FILE = 'gris-test.txt';
const CIRCUIT = '1.2.449.tape';
const MAX_KEY_DAYS = 7;
const stop = (why: string): never => { console.error(`\nREFUSED: ${why}\nNothing was released.`); process.exit(1); };
const args = process.argv.slice(2);
const opt = (f: string) => (args.includes(f) ? args[args.indexOf(f) + 1] : undefined);

async function ask(question: string, hidden: boolean): Promise<string> {
  let muted = false;
  const out = new Writable({ write(chunk, _enc, cb) { if (!muted) process.stdout.write(chunk); cb(); } });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (a) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(a.trim()); });
    muted = hidden;
  });
}

// 1. Time and target, before any key is asked for.
assertQuietWindow();
const link = opt('--link'), node = opt('--node');
if (!link || !node) stop('needs --link <share link of gris-test.txt> and --node <one node, e.g. relay2.taperelay.com>');
if (node!.includes(',')) stop('exactly one node');
const engine = await import('../../src/engine/node-deps.ts');
const file = await engine.fromShareLink(link!).catch((e: Error) => stop(`could not read the share link (${e.message})`));
if (file.name !== FILE) stop(`this link is for "${file.name}". This script only ever touches ${FILE}.`);
if (file.circuit !== CIRCUIT) stop(`this file belongs to ${file.circuit}, not Gris's own circuit ${CIRCUIT}.`);
const objects = [...new Set(file.objects.map((o: { hash: string }) => o.hash))] as string[];
assertNotWatched(await watchedSet(), [file.id, ...objects], `release of ${FILE}`);
const server = file.servers.find((s: string) => s.startsWith(`${node}:`) && s.endsWith(':443')) ?? file.servers.find((s: string) => s.startsWith(`${node}:`));
if (!server) stop(`${node} is not one of ${FILE}'s nodes (${file.servers.join(', ')})`);
console.log(`target: ${FILE} (${objects.length} objects) on ${server} only. Its other nodes keep their records: ${file.servers.filter((s: string) => s !== server).join(', ')}`);

// 2. The key: hidden prompt, then checked by its public description only.
const key = await ask('Developer key with ONLY "delete files" (hidden): ', true);
let d: ReturnType<typeof describeDeveloperKey>;
try { d = describeDeveloperKey(key); } catch { stop('that is not a TapeRelay developer key (trk1_...)'); }
if (d!.account !== CIRCUIT) stop(`the key is for ${d!.account}, not ${CIRCUIT}`);
if (d!.scopes.length !== 1 || d!.scopes[0] !== 'release') stop(`the key must have only the "release" scope (delete files); it has: ${d!.scopes.join(', ')}`);
const days = (d!.expires - Math.floor(Date.now() / 1000)) / 86400;
if (days <= 0) stop('the key has expired');
if (days > MAX_KEY_DAYS) stop(`the key lives ${days.toFixed(1)} days; make one that expires within ${MAX_KEY_DAYS} days`);
console.log(`key ok: ${CIRCUIT}, scope release only, expires in ${days.toFixed(1)} days (key not shown)`);

// 3. Before: the bytes are on the node.
const host = server!.slice(0, server!.lastIndexOf(':'));
const head = async () => Promise.all(objects.map(async (o) => (await probe(`https://${host}/v1/objects/${o}`, { method: 'HEAD' })).status));
console.log(`before: HEAD on ${host}: ${(await head()).join(' ')}`);
if ((await ask(`Type ${FILE} to release its record on ${host}: `, false)) !== FILE) stop('not confirmed');
assertQuietWindow();

// 4. Release on that one node.
const client = createStoreClient();
await client.release(server!, developerKeyAuth(key), objects).catch((e: { code?: string; message?: string }) => stop(`the node refused: ${e.code ?? e.message}`));
console.log(`released: ${objects.length} objects of ${FILE} on ${server}`);
console.log(`after: HEAD on ${host}: ${(await head()).join(' ')}  (bytes are still served after a release; only the signed listing shows the gap)`);
console.log('Next: the dashboard check with my signature (docs/pc-day.md, "Video: dropped record and repair").');
