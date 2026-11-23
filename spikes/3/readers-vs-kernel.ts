// Phase 3 check: the dashboard's small discovery reader (src/web/readers.ts) gives the same nodes as the official
// TapeKit kernel (serversOf) for every TapeRelay circuit on X Layer. Read only. Run: npx tsx spikes/3/readers-vs-kernel.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { createKernel, serversOf } from '@taperelay/client';
import { browserRpc, nodesOfCircuit } from '../../src/web/readers.ts';

const map = JSON.parse(readFileSync('data/network-map.json', 'utf8'));
const rpc = browserRpc();
const kernel = createKernel();
const rows = [];
for (const c of map.taperelay) {
  const [a, b] = await Promise.all([nodesOfCircuit(rpc, c.circuit).catch((e) => `ERR ${e.message}`), serversOf(kernel, c.circuit).catch((e: any) => `ERR ${e.message}`)]);
  rows.push({ circuit: c.circuit, same: JSON.stringify(a) === JSON.stringify(b), dashboard: a, kernel: b });
}
const same = rows.filter((r) => r.same).length;
writeFileSync('spikes/results/3-readers-vs-kernel.json', JSON.stringify({ ranAt: new Date().toISOString(), same, total: rows.length, rows }, null, 2) + '\n');
console.log(`${same} of ${rows.length} circuits: the dashboard reader matches the kernel`);
for (const r of rows.filter((x) => !x.same)) console.log('DIFF', r.circuit, JSON.stringify(r.dashboard), JSON.stringify(r.kernel));
