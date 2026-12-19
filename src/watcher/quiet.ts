// What the watcher says right away, and what waits for the daily summary. Rules (Dec 19, after relay5 flapped
// between healthy and degraded every hour or two and each flip was a message):
//  - Right away, only what needs someone to act: a node that is down, a file below 2 healthy copies, and the
//    all-clear for either of those once it has been sent. Dropped records stay immediate too (records.ts).
//  - A node's grade counts only after it holds for 2 epochs in a row ("down" counts at once: the circuit already
//    needs 3 failed rounds for it). A node that flaps (goes back to the grade it just left 3 times in 6 epochs) gets
//    one "unstable" message, then nothing until it has held one grade for 6 epochs, unless it goes down. A steady
//    slide and recovery (degraded, down, degraded, healthy) is not flapping.
//  - "Degraded", and a file losing a copy while it still has 2 or more, go into the digest for the daily summary.
// The state is plain JSON, kept in state.json with the rest of the watcher's state.
import { both } from '../i18n/messages.ts';

export const CONFIRM_EPOCHS = 2;
export const FLAP_WINDOW = 6;
/** Returns to the grade a node just left (healthy, degraded, healthy...) within FLAP_WINDOW epochs that flag it unstable. */
export const FLAP_RETURNS = 3;
export const STEADY_EPOCHS = 6;

type NodeQ = { raw: string; before: string | null; since: number; shown: string; changes: number[]; returns: number[]; unstable: boolean; downSent: boolean };
type FileQ = { sent: boolean; level: number };
export type Digest = { since: number | null; nodes: Record<string, { changes: number; worst: string; unstable: boolean }>; files: Record<string, { label: string; min: number; of: number }> };
export type QuietState = { nodes: Record<string, NodeQ>; files: Record<string, FileQ>; digest: Digest };
export type QuietAlert = { kind: string; text: string; zh: string; file?: string; node?: string };

export const emptyQuiet = (): QuietState => ({ nodes: {}, files: {}, digest: { since: null, nodes: {}, files: {} } });
const RANK: Record<string, number> = { healthy: 0, degraded: 1, down: 2 };
const out = (kind: string, m: { en: string; zh: string }, extra: { file?: string; node?: string }): QuietAlert => ({ kind, text: m.en, zh: m.zh, ...extra });

/**
 * One epoch: the raw grade of each node and the healthy and expected copies of each file. Returns the alerts to
 * send now and the next state. Pure: the caller saves the state.
 */
export function quietEpoch(prev: QuietState | undefined, epoch: number, now: { verdicts: Record<string, string>; copies: Record<string, number>; expected: Record<string, number>; labels: Record<string, string> }): { send: QuietAlert[]; next: QuietState } {
  const s: QuietState = prev ? structuredClone(prev) : emptyQuiet();
  const d = s.digest;
  d.since ??= epoch;
  const send: QuietAlert[] = [];

  for (const [host, v] of Object.entries(now.verdicts)) {
    let n = s.nodes[host];
    if (!n) {
      // First sight: only "down" is worth a message.
      n = s.nodes[host] = { raw: v, before: null, since: epoch, shown: v, changes: [], returns: [], unstable: false, downSent: false };
      if (v === 'down') { send.push(out('verdict', both('verdictIs', host, 'down'), { node: host })); n.downSent = true; }
      if (v !== 'healthy') { const dn = (d.nodes[host] ??= { changes: 0, worst: 'healthy', unstable: false }); if (RANK[v] > RANK[dn.worst]) dn.worst = v; }
      continue;
    }
    const dn = (d.nodes[host] ??= { changes: 0, worst: 'healthy', unstable: false });
    n.returns ??= []; n.before ??= null;
    if (v !== n.raw) { if (v === n.before) n.returns.push(epoch); n.changes.push(epoch); n.before = n.raw; n.raw = v; n.since = epoch; dn.changes++; }
    if (RANK[v] > RANK[dn.worst]) dn.worst = v;
    n.changes = n.changes.filter((e) => epoch - e < FLAP_WINDOW);
    n.returns = n.returns.filter((e) => epoch - e < FLAP_WINDOW);
    if (!n.unstable && n.returns.length >= FLAP_RETURNS) {
      n.unstable = true; dn.unstable = true;
      send.push(out('verdict', both('nodeUnstable', host, n.changes.length, FLAP_WINDOW), { node: host }));
    } else if (n.unstable && epoch - n.since >= STEADY_EPOCHS) { n.unstable = false; n.changes = []; n.returns = []; }
    // A grade counts once it has held for CONFIRM_EPOCHS epochs; "down" counts at once.
    const held = epoch - n.since + 1;
    if (v !== n.shown && (v === 'down' || held >= CONFIRM_EPOCHS)) {
      const was = n.shown;
      n.shown = v;
      if (v === 'down' && !n.downSent) { send.push(out('verdict', both('verdictNow', host, 'down', was), { node: host })); n.downSent = true; }
      else if (was === 'down' && n.downSent) { send.push(out('verdict', both('verdictNow', host, v, 'down'), { node: host })); n.downSent = false; }
    }
  }

  for (const [file, c] of Object.entries(now.copies)) {
    const label = now.labels[file] ?? file, of = now.expected[file] ?? c;
    const f = (s.files[file] ??= { sent: false, level: c });
    if (c < of) { const df = (d.files[file] ??= { label, min: c, of }); df.min = Math.min(df.min, c); df.of = of; df.label = label; }
    if (c < 2 && (!f.sent || c < f.level)) { send.push(out('copies', both('copiesLow', label, c), { file })); f.sent = true; }
    else if (c >= 2 && f.sent) { send.push(out('copies', both('copiesBack', label, c, of), { file })); f.sent = false; }
    f.level = c;
  }
  // Files no longer watched leave the state.
  for (const file of Object.keys(s.files)) if (!(file in now.copies)) delete s.files[file];
  return { send, next: s };
}

/** The digest's lines for the daily summary (operator, English), and an empty digest to start the next day. */
export function digestLines(d: Digest): string[] {
  const nodes = Object.entries(d.nodes).filter(([, x]) => x.changes || x.worst !== 'healthy');
  const files = Object.values(d.files);
  if (!nodes.length && !files.length) return ['Since the last summary: no grade changes and no lost copies.'];
  const lines: string[] = [];
  if (nodes.length) lines.push(`Grade changes since the last summary: ${nodes.map(([h, x]) => `${h.split('.')[0]} ${x.changes} (worst ${x.worst}${x.unstable ? ', flagged unstable' : ''})`).join('; ')}.`);
  if (files.length) lines.push(`Files that lost a copy: ${files.map((f) => `${f.label} (down to ${f.min} of ${f.of})`).join('; ')}.`);
  return lines;
}
export const resetDigest = (s: QuietState): QuietState => ({ ...s, digest: { since: null, nodes: {}, files: {} } });
