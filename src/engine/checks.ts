// The core checks: one cell per object per node, a rotating full-hash sample, and the roll-up into files.

import { getObjectHash, headObject, hostOf, hostsOf, pool, type Fetch } from './http.ts';
import type { RecordSource } from './listing.ts';
import type { Cell, CellState, FileRef, FileReport, HeadResult, NodeFileStatus, SampleResult } from './types.ts';

/** Worst first. A file's state on a node is the worst state of its objects there. */
export const SEVERITY: CellState[] = ['hash-mismatch', 'recorded-unreadable', 'taken-down', 'missing', 'unreadable', 'size-mismatch', 'unrecorded', 'unreachable', 'ok'];
export const worst = (states: CellState[]): CellState => states.reduce<CellState>((w, s) => (SEVERITY.indexOf(s) < SEVERITY.indexOf(w) ? s : w), 'ok');

/**
 * Decides one cell. Order matters:
 *  1. a node that did not answer (network error, 429, 5xx) is unreachable, whatever else we know;
 *  2. the owner's listing says recorded, but the bytes are not served or not readable: recorded-unreadable;
 *  3. 451 taken down, 404 missing;
 *  4. HEAD 200 but the sampled read failed: unreadable; sampled bytes with the wrong hash: hash-mismatch;
 *  5. wrong length: size-mismatch;
 *  6. bytes served but the listing says not recorded: unrecorded (they will be deleted);
 *  7. otherwise ok.
 */
export function classify(c: { object: string; head: HeadResult; sample: SampleResult | null; recorded: boolean | null; expectedSize: number | null }): CellState {
  const down = (st: number) => st === 0 || st === 429 || st >= 500;
  if (down(c.head.status)) return 'unreachable';
  const readFailed = c.sample !== null && (c.sample.status !== 200 || c.sample.sha256 === null);
  if (c.sample && down(c.sample.status)) return 'unreachable';
  if (c.recorded === true && (c.head.status !== 200 || readFailed)) return 'recorded-unreadable';
  if (c.head.status === 451) return 'taken-down';
  if (c.head.status === 404) return 'missing';
  if (c.head.status !== 200) return 'unreachable';
  if (readFailed) return c.sample!.status === 451 ? 'taken-down' : c.sample!.status === 404 ? 'missing' : 'unreadable';
  if (c.sample && c.sample.sha256 !== c.object) return 'hash-mismatch';
  if (c.expectedSize !== null && c.head.length !== null && c.head.length !== c.expectedSize) return 'size-mismatch';
  if (c.sample && c.expectedSize !== null && c.sample.bytes !== c.expectedSize) return 'size-mismatch';
  if (c.recorded === false) return 'unrecorded';
  return 'ok';
}

/**
 * The rotating sample: objects in a stable order (by hash), a window of `size` that moves by `size` each epoch.
 * Every object is fully read and hashed at least once every ceil(n / size) epochs.
 */
export function rotatingSample(objects: string[], epoch: number, size: number): string[] {
  const all = [...new Set(objects)].sort();
  if (size <= 0 || all.length === 0) return [];
  if (size >= all.length) return all;
  const start = (((epoch * size) % all.length) + all.length) % all.length;
  return Array.from({ length: size }, (_, i) => all[(start + i) % all.length]);
}

export const epochOf = (nowMs: number, epochSeconds = 3600) => Math.floor(nowMs / 1000 / epochSeconds);

/** Known size of an object: the majority HEAD length among nodes that served it, or a sampled read. */
export function expectedSizes(heads: Array<{ object: string; head: HeadResult }>, samples: Array<{ object: string; sample: SampleResult }>): Map<string, number> {
  const out = new Map<string, number>();
  for (const s of samples) if (s.sample.status === 200 && s.sample.sha256 === s.object) out.set(s.object, s.sample.bytes);
  const votes = new Map<string, Map<number, number>>();
  for (const h of heads) {
    if (out.has(h.object) || h.head.status !== 200 || h.head.length === null) continue;
    const m = votes.get(h.object) ?? new Map<number, number>();
    m.set(h.head.length, (m.get(h.head.length) ?? 0) + 1);
    votes.set(h.object, m);
  }
  for (const [o, m] of votes) {
    const ranked = [...m.entries()].sort((a, b) => b[1] - a[1]);
    if (ranked.length === 1 || ranked[0][1] > ranked[1][1]) out.set(o, ranked[0][0]); // a tie means no majority: no expectation
  }
  return out;
}

export type CheckOptions = {
  fetch?: Fetch;
  sampleSize?: number;        // objects fully read per file per epoch (default 4)
  epoch?: number;             // default: the current hour
  extraHosts?: string[];      // also check these nodes (for example all five official nodes)
  records?: RecordSource;     // the owner's listing, when available
  concurrency?: number;
};

/** Checks one file on every node it should be on (plus extraHosts). */
export async function checkFile(file: FileRef, o: CheckOptions = {}): Promise<FileReport> {
  const f = o.fetch ?? fetch;
  const expectedHosts = hostsOf(file.servers);
  const hosts = [...new Set([...expectedHosts, ...(o.extraHosts ?? [])])];
  const objects = [...new Set(file.objects.map((x) => x.hash))];
  const sampled = rotatingSample(objects, o.epoch ?? epochOf(Date.now()), o.sampleSize ?? 4);
  const jobs = hosts.flatMap((host) => objects.map((object) => ({ host, object })));
  const heads = await pool(jobs, o.concurrency ?? 8, async (j) => ({ ...j, head: await headObject(f, j.host, j.object) }));
  const sampleJobs = heads.filter((h) => sampled.includes(h.object) && h.head.status === 200);
  const samples = await pool(sampleJobs, Math.min(4, o.concurrency ?? 8), async (j) => ({ ...j, sample: await getObjectHash(f, j.host, j.object) }));
  const sizes = expectedSizes(heads, samples);

  // Owner's listing: one server per host, port 443 first.
  const recorded = new Map<string, Set<string> | null>();
  if (o.records) {
    const pick = (h: string) => file.servers.find((s) => hostOf(s) === h && s.endsWith(':443')) ?? file.servers.find((s) => hostOf(s) === h) ?? `${h}:443`;
    const answers = await o.records.recordedOn(hosts.map(pick), objects);
    for (const h of hosts) { const a = answers[pick(h)]; recorded.set(h, a && a.ok ? a.recorded : null); }
  }

  const cells: Cell[] = heads.map((h) => {
    const sample = samples.find((s) => s.host === h.host && s.object === h.object)?.sample ?? null;
    const rec = recorded.get(h.host);
    const c = { object: h.object, host: h.host, head: h.head, sample, recorded: rec ? rec.has(h.object) : null, expectedSize: sizes.get(h.object) ?? null };
    return { ...c, state: classify(c) };
  });
  return rollUp(file, cells, hosts, expectedHosts, sampled);
}

/** Rolls cells up into one status per node, counts healthy copies, and writes the plain-language summary. */
export function rollUp(file: FileRef, cells: Cell[], hosts: string[], expectedHosts: string[], sampled: string[]): FileReport {
  const objects = [...new Set(file.objects.map((x) => x.hash))];
  const perNode: NodeFileStatus[] = hosts.map((host) => {
    const mine = cells.filter((c) => c.host === host);
    const states = mine.map((c) => c.state);
    const allMissing = states.length > 0 && states.every((s) => s === 'missing');
    return { host, expected: expectedHosts.includes(host), state: allMissing ? 'missing' : worst(states), objectsOk: states.filter((s) => s === 'ok').length, objects: objects.length };
  });
  const healthyCopies = perNode.filter((n) => n.state === 'ok' && n.objectsOk === objects.length).length;
  return { file, cells, perNode, healthyCopies, expectedCopies: expectedHosts.length, sampled, summary: fileSummary(file, perNode, healthyCopies, expectedHosts.length) };
}

const STATE_TEXT: Record<CellState, string> = {
  'ok': 'healthy',
  'missing': 'missing',
  'taken-down': 'taken down for legal reasons (451)',
  'unreachable': 'node unreachable',
  'size-mismatch': 'wrong size',
  'hash-mismatch': 'corrupted (hash does not match)',
  'unreadable': 'listed but unreadable',
  'recorded-unreadable': 'recorded but unreadable',
  'unrecorded': 'present but not recorded (will be deleted)',
};
export const stateText = (s: CellState) => STATE_TEXT[s];
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export function fileSummary(file: FileRef, perNode: NodeFileStatus[], healthy: number, expected: number): string {
  const label = file.name ?? file.id.slice(0, 12);
  const problems = perNode.filter((n) => n.expected && n.state !== 'ok').map((n) => `${n.host}: ${stateText(n.state)}`);
  const head = `${label} has ${plural(healthy, 'healthy copy', 'healthy copies')} of ${expected} expected`;
  return problems.length ? `${head}. ${problems.join('; ')}.` : `${head}.`;
}

/** One line for many files: "2 of your files have only 1 copy". */
const min0 = (weak: FileReport[]) => (Math.min(...weak.map((r) => r.healthyCopies)) === 0 ? 'no healthy copy' : 'only 1 copy');
export function overallSummary(reports: FileReport[]): string {
  if (!reports.length) return 'No files checked.';
  const weak = reports.filter((r) => r.healthyCopies < 2);
  const short = reports.filter((r) => r.healthyCopies < r.expectedCopies);
  if (weak.length) {
    const min = Math.min(...weak.map((r) => r.healthyCopies));
    return reports.length === 1 ? `Your file has ${min0(weak)}.` : `${weak.length} of your ${plural(reports.length, 'file')} ${weak.length === 1 ? 'has' : 'have'} ${min === 0 ? 'no healthy copy' : 'only 1 copy'}.`;
  }
  if (short.length) return reports.length === 1
    ? 'Your file has at least 2 healthy copies, but is missing a copy on one of its nodes.'
    : `All ${reports.length} files have at least 2 healthy copies; ${short.length} ${short.length === 1 ? 'is' : 'are'} missing a copy on one of ${short.length === 1 ? 'its' : 'their'} nodes.`;
  return reports.length === 1 ? 'Your file has every copy it should have.' : `All ${reports.length} files have every copy they should have.`;
}


/** The one-word verdict the dashboard shows for a file, from its healthy copies. Shared by the dashboard and the MCP server. */
export type FileVerdict = 'Alive' | 'Thin' | 'At risk' | 'Down';
export function fileVerdict(r: { healthyCopies: number; expectedCopies: number }): FileVerdict {
  return r.healthyCopies === 0 ? 'Down' : r.healthyCopies < 2 ? 'At risk' : r.healthyCopies < r.expectedCopies ? 'Thin' : 'Alive';
}
