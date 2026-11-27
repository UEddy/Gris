// Owner listing and one-click repair. Both use the official TapeStore functions unchanged (checkReplicas and
// repairReplicas); this file only adds the flag, a plain-English summary, and the rule that repair needs a listing
// taken in the same session first.
//  - Listing: asks each node which of the file's objects are recorded under the owner's circuit (read only; it
//    never claims, so a deletion the owner made elsewhere is not quietly undone).
//  - Repair: on each node with gaps, first claims (no bytes move when the node still holds the content), then copies
//    the rest from a node that has it, checking each object's hash. One signature (the session) covers all of it.
import { checkReplicas, repairReplicas } from '@tapestore/client';
import { signedRecordSource, type RecordSource } from '../engine/listing.ts';
import type { Server } from '../engine/types.ts';
import { requireSigned } from './flag.ts';
import type { Auth, RelayClient } from './types.ts';

export type ListingReport = Record<Server, { missing: string[] | null; code?: string; message?: string }>;

/** The owner's listing as the engine's RecordSource (src/engine/listing.ts), for the coverage map. */
export function ownerRecordSource(client: RelayClient, auth: Auth, opts: { enabled?: boolean } = {}): RecordSource {
  requireSigned('The owner listing', opts.enabled);
  assertStoreClient(client);
  return signedRecordSource(client, auth);
}

/** Which of `objects` each node is missing under the owner's circuit. A node that cannot answer gives missing: null. */
/** The signed listing needs the TapeStore client (createStoreClient): the plain TapeRelay client has no list(). */
export function assertStoreClient(client: unknown): void {
  if (typeof (client as { list?: unknown })?.list !== 'function') throw Object.assign(new Error('This client cannot list records: use createStoreClient() from @tapestore/client, not createClient().'), { code: 'no-list' });
}

export async function ownerListing(client: RelayClient, auth: Auth, servers: Server[], objects: string[], opts: { enabled?: boolean } = {}): Promise<ListingReport> {
  requireSigned('The owner listing', opts.enabled);
  assertStoreClient(client);
  return checkReplicas(client, servers, auth, objects);
}

export type RepairLine = { server: Server; claimed: number; copied: number; failed: number; code?: string };
export type RepairResult = { lines: RepairLine[]; complete: boolean; after: ListingReport };

/**
 * One-click repair. Takes the listing from this session, repairs, then lists again so the result shown is what the
 * nodes now say, not what Gris hoped. `complete` is true only when the second listing finds nothing missing.
 */
export async function repairFile(client: RelayClient, auth: Auth, report: ListingReport, objects: string[], opts: { enabled?: boolean } = {}): Promise<RepairResult> {
  requireSigned('Repair', opts.enabled);
  assertStoreClient(client);
  const servers = Object.keys(report);
  if (!servers.length) throw Object.assign(new Error('Check the file with my signature first, then repair.'), { code: 'no-listing' });
  const raw: Record<Server, { repaired: number; claimed: number; failed: string[]; code?: string }> = await repairReplicas(client, report, auth);
  const lines = servers.map((s) => {
    const r = raw[s];
    return { server: s, claimed: r.claimed, copied: r.repaired - r.claimed, failed: r.failed.length, ...(r.code ? { code: r.code } : {}) };
  });
  const after: ListingReport = await checkReplicas(client, servers, auth, objects);
  const complete = servers.every((s) => Array.isArray(after[s]?.missing) && after[s].missing!.length === 0);
  return { lines, complete, after };
}

/** One line per node, in plain English, for the repair result. */
export function describeRepair(r: RepairResult, nameOf: (s: Server) => string = (s) => s): string[] {
  const out = r.lines.map((l) => {
    const who = nameOf(l.server);
    if (l.code) return `${who}: could not repair (${l.code}).`;
    if (!l.claimed && !l.copied && !l.failed) return `${who}: nothing was missing.`;
    const parts = [l.claimed && `${l.claimed} claimed back`, l.copied && `${l.copied} copied from another node`, l.failed && `${l.failed} failed`].filter(Boolean);
    return `${who}: ${parts.join(', ')}.`;
  });
  out.push(r.complete ? 'Checked again: every node now has every block recorded.' : 'Checked again: some blocks are still missing. Nothing was paid and nothing was deleted.');
  return out;
}
