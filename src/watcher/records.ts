// Dropped records on Gris's own files. Released bytes stay readable (spike 3, mainnet, Nov 25), so a keyless check
// cannot see a dropped record; only a signed listing can. For files that belong to Gris's own circuit, and only if
// the env file has GRIS_RECORDS_KEY (a developer key for that circuit with ONLY "store and read files"), the watcher
// lists their records and alerts when a node stops recording blocks of a subscribed file, and again when it records
// them again. Other owners' records need their own key: their own signed check on the dashboard, or the Gris Action.
import { createStoreClient } from '@tapestore/client';
import { developerKeyAuth, describeDeveloperKey } from '@taperelay/client/src/devkey.mjs';
import { normalizeCircuitInput } from '@taperelay/client/src/core.mjs';
import { signedRecordSource, type RecordSource } from '../engine/listing.ts';
import type { FileReport } from '../engine/types.ts';

/** The record source for Gris's own circuit, or null with the reason (logged once at startup). Never shows the key. */
export function ownRecordSource(env: NodeJS.ProcessEnv, gris: string | null): { source: RecordSource | null; why: string } {
  const key = String(env.GRIS_RECORDS_KEY ?? '').trim();
  if (!key) return { source: null, why: 'record checks of my own files are off (no GRIS_RECORDS_KEY)' };
  let d: ReturnType<typeof describeDeveloperKey>;
  try { d = describeDeveloperKey(key); } catch { return { source: null, why: 'GRIS_RECORDS_KEY is not a TapeRelay developer key; record checks are off' }; }
  if (!gris || d.account !== normalizeCircuitInput(gris)) return { source: null, why: `GRIS_RECORDS_KEY is for ${d.account}, not Gris's circuit; record checks are off` };
  if (d.scopes.length !== 1 || d.scopes[0] !== 'objects') return { source: null, why: `GRIS_RECORDS_KEY must have only "store and read files" (objects); it has ${d.scopes.join(', ')}. Record checks are off` };
  if (d.expires * 1000 < Date.now()) return { source: null, why: 'GRIS_RECORDS_KEY has expired; record checks are off' };
  return { source: signedRecordSource(createStoreClient(), developerKeyAuth(key)), why: `record checks of my own files are on (key for ${d.account}, objects only, expires ${new Date(d.expires * 1000).toISOString().slice(0, 10)})` };
}

/** Per node, how many blocks of the file are present but no longer recorded there. */
export function unrecordedByNode(r: FileReport): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of r.cells) if (c.state === 'unrecorded') out[c.host] = (out[c.host] ?? 0) + 1;
  return out;
}

/** Alerts for changes since the last epoch: a node that stopped recording blocks, or recorded them again. */
export function recordAlerts(prev: Record<string, number>, reports: FileReport[], labels: Record<string, string>, link: string):
  { alerts: Array<{ kind: string; text: string; file: string }>; next: Record<string, number> } {
  const next: Record<string, number> = {};
  const alerts: Array<{ kind: string; text: string; file: string }> = [];
  for (const r of reports) {
    const total = new Set(r.file.objects.map((o) => o.hash)).size;
    const now = unrecordedByNode(r);
    const label = labels[r.file.id] ?? r.file.name ?? r.file.id;
    const hosts = new Set([...Object.keys(now), ...Object.keys(prev).filter((k) => k.startsWith(`${r.file.id}|`)).map((k) => k.split('|')[1])]);
    for (const host of hosts) {
      const key = `${r.file.id}|${host}`, n = now[host] ?? 0, before = prev[key] ?? 0;
      if (n > 0) next[key] = n;
      const node = host.split('.')[0];
      if (n > 0 && before === 0) alerts.push({ kind: 'record', file: r.file.id, text: `${label}: ${node} no longer records ${n} of its ${total} blocks. That copy will be deleted about 30 days after the release unless it is repaired. Repair with one signature${link ? `: ${link}` : ''}.` });
      if (n === 0 && before > 0) alerts.push({ kind: 'record', file: r.file.id, text: `${label}: ${node} records all ${total} blocks again. The deletion countdown on ${node} is gone.` });
    }
  }
  return { alerts, next };
}
