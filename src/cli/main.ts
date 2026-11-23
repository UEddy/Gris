// gris: the command-line tool. Same engine as the watcher and the dashboard.
//   gris check <share link | manifest hash | circuit> [--circuit 1.2.0] [--nodes a,b] [--sample 4] [--epoch N] [--all-nodes] [--state file] [--json]
//   gris map [--json]
//   gris verdict <reachable recorded size hash latency> [--state 0..3]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { checkInput, networkMap, stateText, verdictStep, VERDICT_NETLIST_HEX, daysLeft, type CheckResult } from '../engine/index.ts';
import { httpRpc } from '../engine/chain.ts';

const OFFICIAL = [1, 2, 3, 4, 5].map((i) => `relay${i}.taperelay.com`);
const HELP = `gris: the availability layer for decentralized storage

  gris check <input>     check a file or a circuit
      input: a TapeRelay share link, a public manifest hash, or a circuit name (1.2.0)
      --circuit <name>   whose nodes to use for a manifest hash
      --nodes <a,b,...>  or the nodes directly
      --sample <n>       objects fully read and hashed per file this round (default 4)
      --epoch <n>        which window of the rotating sample (default: the current hour)
      --all-nodes        also look on all five official nodes, not only the file's own
      --state <file>     keep each node's failure count between runs (for degraded and down)
      --json             print the full result as JSON
  gris map [--json]      every circuit that uses TapeRelay and the nodes it names (read from chain)
  gris verdict r c s h l [--state 0..3]
                         run the verdict circuit locally on five check bits (1 or 0 each)
`;

type Flags = Record<string, string | boolean>;
export function parseArgs(argv: string[]): { cmd: string | null; rest: string[]; flags: Flags } {
  const flags: Flags = {}, rest: string[] = [];
  const valued = new Set(['circuit', 'nodes', 'sample', 'epoch', 'state']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2); if (valued.has(k)) flags[k] = argv[++i] ?? ''; else flags[k] = true; }
    else rest.push(a);
  }
  return { cmd: rest.shift() ?? null, rest, flags };
}

const kb = (n: number | null) => (n === null ? '?' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} bytes`);

export function formatCheck(r: CheckResult, now = Math.floor(Date.now() / 1000)): string {
  const out: string[] = [];
  if (r.circuit) out.push(`Circuit ${r.circuit.replace(/\.tape$/, '')}`);
  for (const fr of r.files) {
    const f = fr.file;
    out.push('', `File: ${f.name ?? f.id} (${kb(f.size)}, ${f.kind}, ${f.objects.length} objects, from a ${f.source.replace('-', ' ')})`);
    for (const n of fr.perNode) out.push(`  ${n.host.padEnd(22)} ${stateText(n.state).padEnd(30)} ${n.objectsOk}/${n.objects} objects ok${n.expected ? '' : '  (not one of its nodes)'}`);
    out.push(`  ${fr.summary}`, `  Full hash check this round: ${fr.sampled.length} of ${new Set(f.objects.map((o) => o.hash)).size} objects.`);
  }
  if (r.nodes.length) {
    out.push('', 'Nodes');
    for (const n of r.nodes) {
      const v = n.verdict ? `${n.verdict}` : '';
      const exp = n.countdowns[0] ? `${n.countdowns[0].text}` : n.paid ? 'no paid package (free space only)' : '';
      out.push(`  ${n.host.padEnd(22)} ${n.reachable ? 'reachable' : 'NOT reachable'} (${n.infoMs} ms)  ${v.padEnd(9)} ${exp}`);
    }
  }
  out.push('', r.summary);
  for (const note of r.notes) out.push(`Note: ${note}`);
  void daysLeft; void now;
  return out.join('\n');
}

export async function main(argv: string[], out: (s: string) => void = (s) => { process.stdout.write(s); }, err: (s: string) => void = (s) => { process.stderr.write(s); }) {
  const { cmd, rest, flags } = parseArgs(argv);
  if (!cmd || cmd === 'help' || flags.help) { out(HELP); return 0; }
  if (cmd === 'check') {
    if (!rest[0]) { err('gris check needs an input. Try: gris help\n'); return 2; }
    const stateFile = typeof flags.state === 'string' ? flags.state : null;
    const previousState = stateFile && existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : undefined;
    const r = await checkInput(rest[0], {
      circuit: typeof flags.circuit === 'string' ? flags.circuit : undefined,
      servers: typeof flags.nodes === 'string' ? flags.nodes.split(',').map((s) => (s.includes(':') ? s : `${s}:443`)) : undefined,
      sampleSize: flags.sample ? Number(flags.sample) : undefined,
      epoch: flags.epoch ? Number(flags.epoch) : undefined,
      extraHosts: flags['all-nodes'] ? OFFICIAL : undefined,
      previousState,
    });
    if (stateFile) writeFileSync(stateFile, JSON.stringify(Object.fromEntries(r.nodes.map((n) => [n.host, n.state])), null, 2) + '\n');
    out((flags.json ? JSON.stringify(r, null, 2) : formatCheck(r)) + '\n');
    if (r.input.kind === 'invalid') return 2;
    return r.files.some((f) => f.healthyCopies < 2) ? 1 : 0;
  }
  if (cmd === 'map') {
    const m = await networkMap(httpRpc(), (s) => { if (!flags.json) err(`  ${s}\n`); });
    if (flags.json) { out(JSON.stringify(m, null, 2) + '\n'); return 0; }
    const lines = [`${m.taperelay.length} circuits use TapeRelay (of ${m.circuits} circuits on ${m.processors} processors).`, '', 'Circuits per node:'];
    for (const [n, c] of Object.entries(m.nodeUse).sort((a, b) => b[1] - a[1])) lines.push(`  ${n.padEnd(22)} ${c}`);
    const sole = Object.entries(m.soleNode);
    lines.push('', sole.length ? 'Circuits that depend on a single node:' : 'No circuit depends on a single node.');
    for (const [n, cs] of sole) lines.push(`  ${n}: ${cs.join(', ')}`);
    lines.push('', 'Circuits:');
    for (const c of m.taperelay) lines.push(`  ${c.circuit.padEnd(12)} ${c.nodes.join(', ')}`);
    out(lines.join('\n') + '\n');
    return 0;
  }
  if (cmd === 'verdict') {
    const bits = rest.slice(0, 5).map((x) => x === '1');
    if (rest.length < 5 || !rest.slice(0, 5).every((x) => x === '0' || x === '1')) { err('gris verdict needs five bits: reachable recorded size hash latency, for example 1 1 1 1 1\n'); return 2; }
    const st = Number(flags.state ?? 0);
    const v = verdictStep({ reachable: bits[0], recorded: bits[1], sizeMatch: bits[2], hashMatch: bits[3], latencyInBand: bits[4] }, st);
    out(flags.json ? JSON.stringify({ ...v, netlist: VERDICT_NETLIST_HEX }, null, 2) + '\n'
      : `${v.verdict} (failure count ${st} -> ${v.state}). On chain: step(id, ${v.stateHex}, ${v.inputsHex}).\n`);
    return 0;
  }
  err(`Unknown command "${cmd}". Try: gris help\n`);
  return 2;
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('main.ts') || process.env.GRIS_BIN === '1') {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { process.stderr.write(`gris: ${String(e?.message ?? e)}\n`); process.exitCode = 3; });
}
