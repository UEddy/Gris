// Guard for the keyed spikes (3 to 8), which run on Gris's own circuit while the watcher is live on mainnet.
// Two rules, both fail closed (if a check cannot be made, the spike does not run):
//  1. A spike only ever releases, repairs or removes its own throwaway test file. Before any of that, every object
//     hash it is about to touch is compared with the watcher's watched set: every object (and the envelope or
//     manifest) of every file in config/targets.json, the same list the watcher reads. Any overlap stops the spike.
//  2. A spike only runs in the quiet part of the hour. The watcher writes one epoch at the top of each hour
//     (GRIS_EPOCH_SECONDS=3600) and its checks take under a minute. Spikes start only between minute 05 and minute
//     40, so their uploads, releases and message bursts are finished long before the next epoch's checks begin.
//     Nothing a spike does can then land inside an epoch and show up as a degraded record.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const TARGETS = join(here, '..', '..', 'config', 'targets.json');
export const QUIET_FROM_MINUTE = 5;
export const QUIET_TO_MINUTE = 40;   // latest start: the longest spike (03 to 05) takes about 5 minutes

const stop = (why: string): never => {
  console.error(`\nSPIKE GUARD: ${why}\nNothing was released, repaired, removed or sent.`);
  process.exit(1);
};

/** Every object hash the watcher grades, read keylessly from the same targets file the watcher uses. */
export async function watchedSet(): Promise<Set<string>> {
  let targets: Array<{ label: string; input: string }>;
  try { targets = JSON.parse(readFileSync(TARGETS, 'utf8')).targets; } catch { return stop(`cannot read ${TARGETS}`); }
  if (!Array.isArray(targets) || !targets.length) return stop('config/targets.json lists no files, so the watched set cannot be built');
  let engine: any, inputs: any;
  try {
    engine = await import('../../src/engine/node-deps.ts');
    inputs = await import('../../src/engine/inputs.ts');
  } catch { return stop('cannot load the main engine. Run "npm ci --ignore-scripts" in the repo root first.'); }
  const set = new Set<string>();
  for (const t of targets) {
    try {
      const inp = inputs.parseInput(t.input);
      const file = inp.kind === 'share-link' ? await engine.fromShareLink(t.input)
        : inp.kind === 'manifest' ? await engine.fromManifest(inp.hash, await engine.nodesOf(inp.circuit), inp.circuit)
        : null;
      if (!file) return stop(`"${t.label}" in config/targets.json is not a file the guard can expand`);
      set.add(file.id);
      for (const o of file.objects) set.add(o.hash);
    } catch (e) {
      return stop(`could not list the objects of "${t.label}" (${(e as Error).message}). The guard needs every watched object.`);
    }
  }
  return set;
}

/** Refuses if any hash a spike is about to touch is watched. Call it before every release, repair or removal. */
export function assertNotWatched(watched: Set<string>, hashes: string[], action: string): void {
  const clash = hashes.filter((h) => watched.has(String(h).replace(/^0x/, '').toLowerCase()));
  if (clash.length) stop(`${action} would touch ${clash.length} object(s) the watcher grades: ${clash.slice(0, 3).join(', ')}`);
  console.log(`guard ok: ${action} touches ${hashes.length} object(s), none of the ${watched.size} watched`);
}

/** Refuses outside minutes 05 to 40 of the hour (UTC), so a spike never overlaps an epoch's checks. */
export function assertQuietWindow(now = new Date()): void {
  const m = now.getUTCMinutes();
  if (m < QUIET_FROM_MINUTE || m > QUIET_TO_MINUTE) {
    stop(`it is minute ${String(m).padStart(2, '0')} of the hour. Spikes start only between minute ${String(QUIET_FROM_MINUTE).padStart(2, '0')} and minute ${QUIET_TO_MINUTE}, so they finish before the watcher's next epoch at the top of the hour.`);
  }
  console.log(`guard ok: minute ${String(m).padStart(2, '0')}, inside the quiet window (${String(QUIET_FROM_MINUTE).padStart(2, '0')} to ${QUIET_TO_MINUTE})`);
}

/** Spike 8 messages only its own circuit: it must never send to anyone else's inbox. */
export function assertSelfOnly(from: string, to: string): void {
  if (from !== to) stop(`spike 8 may only message its own circuit (${from}), not ${to}`);
}
