// The Gris Action: record checks in the owner's own CI. The owner's developer key stays in the owner's own repo
// secrets; it is passed to this step as an input and used only inside the runner.
// Record listing sits behind the RecordSource interface (src/engine/listing.ts). With a key and SIGNED_FEATURES on
// (since my keyed spikes passed on mainnet on Nov 25), it is the official checkReplicas, signed with the key inside
// the runner. With the switch off, it reports "not checked yet" instead of calling the nodes with the key.
import { appendFileSync, readFileSync } from 'node:fs';
import { checkFile, overallSummary, stateText } from '../engine/checks.ts';
import { parseInput } from '../engine/inputs.ts';
import { fromManifest, fromShareLink, nodesOf } from '../engine/node-deps.ts';
import { fixedRecordSource, signedRecordSource, type RecordSource } from '../engine/listing.ts';
import { createStoreClient } from '@tapestore/client';
import { developerKeyAuth } from '@taperelay/client/src/devkey.mjs';
import { SIGNED_FEATURES } from '../signed/flag.ts';
import type { FileReport } from '../engine/types.ts';

export type ActionInputs = { files: string[]; circuit: string | null; developerKey: string | null; minCopies: number; mockRecords: string | null };

export function readInputs(env: NodeJS.ProcessEnv): ActionInputs {
  const raw = env.INPUT_FILES ?? '';
  const files = raw.split(/[\n,]/).map((s) => s.trim()).filter(Boolean);
  return { files, circuit: env.INPUT_CIRCUIT?.trim() || null, developerKey: env.INPUT_DEVELOPER_KEY?.trim() || null, minCopies: Number(env.INPUT_MIN_COPIES || 2), mockRecords: env.GRIS_MOCK_RECORDS || null };
}

/** The keyed record source: the official signed listing when the switch is on, "not checked yet" when it is off. */
export function recordSourceFor(inp: ActionInputs, enabled: boolean = SIGNED_FEATURES): { source: RecordSource | undefined; note: string } {
  if (inp.mockRecords) return { source: fixedRecordSource(JSON.parse(readFileSync(inp.mockRecords, 'utf8'))), note: 'Record checks used a saved listing (mock).' };
  if (inp.developerKey && !enabled) return { source: fixedRecordSource({}), note: 'A developer key was given, but signed record checks are switched off. Records show as not checked.' };
  if (inp.developerKey) {
    try { return { source: signedRecordSource(createStoreClient(), developerKeyAuth(inp.developerKey)), note: 'Records were listed with your developer key (signed in this runner; the key never leaves it).' }; }
    catch { return { source: fixedRecordSource({}), note: 'The developer key could not be read (wrong format, or expired). Records show as not checked.' }; }
  }
  return { source: undefined, note: 'No developer key: availability was checked, records were not.' };
}

export function summaryMarkdown(reports: FileReport[], notes: string[], errors: string[]): string {
  const lines = ['## Gris record check', '', overallSummary(reports), ''];
  for (const r of reports) {
    lines.push(`### ${r.file.name ?? r.file.id}`, '', '| Node | State | Objects ok |', '|---|---|---|');
    for (const n of r.perNode.filter((p) => p.expected)) lines.push(`| ${n.host} | ${stateText(n.state)} | ${n.objectsOk}/${n.objects} |`);
    lines.push('', r.summary, '');
  }
  for (const e of errors) lines.push(`- Could not check: ${e}`);
  for (const n of notes) lines.push(`> ${n}`);
  return lines.join('\n') + '\n';
}

export async function runAction(env: NodeJS.ProcessEnv = process.env, out: (s: string) => void = (s) => process.stdout.write(s)): Promise<number> {
  const inp = readInputs(env);
  if (inp.developerKey) out(`::add-mask::${inp.developerKey}\n`); // GitHub hides it in every later log line
  if (!inp.files.length) { out('::error::Give at least one file: a share link, or a manifest hash with the circuit input.\n'); return 2; }
  const { source, note } = recordSourceFor(inp);
  const reports: FileReport[] = [], errors: string[] = [];
  for (const f of inp.files) {
    try {
      const p = parseInput(f);
      const ref = p.kind === 'share-link' ? await fromShareLink(p.link)
        : p.kind === 'manifest' && inp.circuit ? await fromManifest(p.hash, await nodesOf(inp.circuit), inp.circuit)
        : null;
      if (!ref) { errors.push(`${f.slice(0, 40)}: not a share link, or a manifest hash without the circuit input`); continue; }
      reports.push(await checkFile(ref, { records: source }));
    } catch (e) { errors.push(`${f.slice(0, 40)}: ${String((e as Error)?.message ?? e).slice(0, 160)}`); }
  }
  const md = summaryMarkdown(reports, [note], errors);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, md);
  out(md);
  const weak = reports.filter((r) => r.healthyCopies < inp.minCopies);
  for (const r of weak) out(`::error::${r.summary}\n`);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `weak-files=${weak.length}\nchecked-files=${reports.length}\n`);
  return weak.length || errors.length ? 1 : 0;
}

if (process.argv[1]?.endsWith('action/main.ts') || process.env.GRIS_ACTION_BIN === '1') {
  runAction().then((c) => { process.exitCode = c; }, (e) => { console.error(`gris action: ${String(e?.message ?? e)}`); process.exitCode = 3; });
}
