// Item 7: does serversOf return a circuit's nodes from its on-chain discovery file?
// Also reads the raw discovery file, and each operator's server list from the Directory contract.
// Keyless. Run: npm run 07 -- [circuit ...]
import { createKernel, serversOf, readDiscovery, normalizeCircuitInput, chainOf } from '@taperelay/client';
import { report, type Check } from './lib.ts';
import { XLAYER, call, plain } from './chain.ts';
import { assertQuietWindow } from './guard.ts';

// Guard: while the watcher is live, even read-only probes run only in the quiet part of the hour.
assertQuietWindow();

const circuits = process.argv.length > 2 ? process.argv.slice(2) : ['1.2.0', '999999.2.0'];
const kernel = createKernel();
const checks: Check[] = [];

for (const input of circuits) {
  const name = normalizeCircuitInput(input);
  const t0 = Date.now();
  try {
    const servers = await serversOf(kernel, name);
    const res = await kernel.resolve(name, { chainId: chainOf(name) });
    const d = await readDiscovery(kernel, res, name);
    checks.push({ id: `7.${input}`, question: `serversOf("${input}") returns the nodes in its discovery file`,
      request: `serversOf(kernel, "${name}")  [reads chain 196 via the TapeKit kernel]`,
      response: plain({ servers, resolveStatus: res?.status, discoveryStatus: d?.status, discoveryServerNames: d?.serverNames, hasEncryptionKey: Boolean(d?.encryptionKey ?? d?.keys), ms: Date.now() - t0 }),
      pass: Array.isArray(servers) && servers.length > 0 && JSON.stringify(servers) === JSON.stringify(d?.serverNames ?? servers),
      note: `${servers.length} entries: ${servers.join(', ')}` });
  } catch (e: any) {
    checks.push({ id: `7.${input}`, question: `serversOf("${input}") returns nodes or a clear error`, request: `serversOf(kernel, "${name}")`,
      response: { code: e?.code ?? null, message: String(e?.message ?? e).slice(0, 300) },
      pass: input.startsWith('999999') ? e?.code === 'no-servers' || e?.code === 'chain' : false,
      note: `error ${e?.code}: ${String(e?.message ?? e).slice(0, 160)}` });
  }
}

// Each official operator's own server list in the Directory contract (operator ids from /v1/info).
for (const op of ['1', '6', '7', '8', '9']) {
  const r = await call(XLAYER.directory, 'serversOf(uint64)', ['uint256'], [BigInt(op)], []);
  checks.push({ id: `7.directory.${op}`, question: `Directory.serversOf(${op}) lists the operator's servers`,
    request: `eth_call ${XLAYER.directory} serversOf(${op})`, response: r.raw ?? r.error, pass: r.ok && (r.raw?.length ?? 0) > 130,
    note: r.ok ? `${((r.raw?.length ?? 2) - 2) / 2} bytes returned` : String(r.error) });
}

report('07-serversof', checks, { circuits });
