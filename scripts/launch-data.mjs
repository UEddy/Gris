// Reads the live numbers for the launch film (video/launch) and writes video/public/launch/data.json.
// Run it right before rendering, so the film shows the count at render time. Read-only: eth_call only, no key.
//   node --import tsx scripts/launch-data.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { httpRpc } from '../src/engine/chain.ts';
import { scorecardInfo, historyOf } from '../src/web/readers.ts';

const SCORECARD = '0xD99BBb647770e78AD7139F005c6900afB5fbdc02';
const NODES = { relay1: '1', relay2: '6', relay3: '7', relay4: '8', relay5: '9' };
const RPCS = ['https://rpc.xlayer.tech', 'https://xlayerrpc.okx.com'];
const VERDICT = ['healthy', 'degraded', 'down'];

async function withRpc(run) {
  let last;
  for (const url of [...RPCS, ...RPCS]) { try { return await run(httpRpc(url)); } catch (e) { last = e; } }
  throw last;
}

const out = await withRpc(async (rpc) => {
  const info = await scorecardInfo(rpc, SCORECARD);
  const window = info.batches + 72;   // reaches back past the first record, so the first epoch and any gap show up
  const strips = {}, latest = {};
  let first = Infinity;
  for (const [name, op] of Object.entries(NODES)) {
    const rec = await historyOf(rpc, SCORECARD, op, info.lastEpoch, window);
    for (const r of rec) if (r.epoch) first = Math.min(first, r.epoch);
    strips[name] = rec;
    const l = [...rec].reverse().find((r) => r.epoch);
    latest[name] = l ? VERDICT[l.verdict] : null;
  }
  const span = info.lastEpoch - first + 1;
  // One row per epoch from the first record to the last: true when that epoch has a record (relay1's row stands for the batch).
  const written = Object.values(strips).map((rec) => new Set(rec.filter((r) => r.epoch).map((r) => r.epoch)));
  const epochs = Array.from({ length: span }, (_, i) => first + i);
  const perEpoch = epochs.map((e) => written.some((s) => s.has(e)));
  const verdicts = Object.fromEntries(Object.entries(strips).map(([n, rec]) => {
    const by = new Map(rec.filter((r) => r.epoch).map((r) => [r.epoch, r.verdict]));
    return [n, epochs.map((e) => (by.has(e) ? by.get(e) : -1))];
  }));
  return {
    readAt: new Date().toISOString(),
    scorecard: SCORECARD, verdictCircuitId: info.verdictCircuitId, verdictCircuits: info.verdictCircuits, watcher: info.watcher,
    firstEpoch: first, lastEpoch: info.lastEpoch, firstAt: new Date(first * 3600 * 1000).toISOString(),
    records: info.batches, span, missed: perEpoch.filter((x) => !x).length,
    latest, healthy: Object.values(latest).filter((v) => v === 'healthy').length, verdicts,
  };
});

const map = JSON.parse(readFileSync(new URL('../data/network-map.json', import.meta.url), 'utf8'));
const apps = map.taperelay.map((a) => ({ circuit: a.circuit, title: a.title, nodes: a.nodes.map((h) => h.split('.')[0]) }));
out.network = { at: map.at, apps: apps.length, single: apps.filter((a) => a.nodes.length === 1), list: apps };

mkdirSync(new URL('../video/public/launch/', import.meta.url), { recursive: true });
writeFileSync(new URL('../video/public/launch/data.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(`${out.records} hourly records from epoch ${out.firstEpoch} (${out.firstAt}) to ${out.lastEpoch}; missed ${out.missed}; latest: ${out.healthy} of 5 healthy; ${out.network.apps} apps, ${out.network.single.length} on one node`);
