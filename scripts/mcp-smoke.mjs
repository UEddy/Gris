#!/usr/bin/env node
// Read-only smoke run of the Gris MCP server against X Layer mainnet and the live TapeRelay nodes, the way an MCP
// client runs it: it starts bin/gris-mcp.mjs over stdio, lists the tools and calls all four. It reads only.
// Local (WSL Ubuntu), from the repo root:   node scripts/mcp-smoke.mjs
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { readFileSync } from 'node:fs';

const link = JSON.parse(readFileSync(new URL('../web/config.json', import.meta.url), 'utf8')).example;   // the public TapeRelay whitepaper
const client = new Client({ name: 'gris-smoke', version: '1.0.0' });
// The full environment is passed on so the server can use the same network settings (for example a proxy) as this shell;
// the stdio client's default passes only a minimal set.
await client.connect(new StdioClientTransport({ command: process.execPath, args: [new URL('../bin/gris-mcp.mjs', import.meta.url).pathname], env: { ...process.env } }));
const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => t.name).join(', ')}`);
const out = {};
for (const [name, args] of [['check_link', { link }], ['node_scorecards', {}], ['network_coverage', {}], ['cutoff_status', {}]]) {
  const t0 = Date.now();
  const res = await client.callTool({ name, arguments: args });
  const text = res.content[0].text;
  out[name] = res.isError ? { error: text } : JSON.parse(text);
  console.log(`${name}: ${res.isError ? 'ERROR ' + text : 'ok'} (${((Date.now() - t0) / 1000).toFixed(1)} s, ${text.length} chars)${text.includes('#k=') && name === 'check_link' ? '  KEY LEAKED' : ''}`);
}
const c = out.check_link.files?.[0];
if (c) console.log(`  check_link: ${c.name}: ${c.verdict}, ${c.healthyCopies} of ${c.expectedCopies} copies; ${c.coverage.map((n) => `${n.node.split('.')[0]} ${n.state}`).join(', ')}`);
const s = out.node_scorecards;
if (s.ok) console.log(`  node_scorecards: ${s.recordsWritten} records, last epoch ${s.lastEpoch} (${s.lastEpochUtc} UTC), circuit ${s.gradedBy.circuitId} on ${s.gradedBy.circuitsContract}; ${s.nodes.map((n) => `${n.node.split('.')[0]} ${n.grade}`).join(', ')}`);
const n = out.network_coverage;
if (n.ok) console.log(`  network_coverage: ${n.apps} apps, ${n.singleNodeApps.length} on a single node (${n.singleNodeApps.map((a) => a.name ?? a.app).join(', ')})`);
console.log(`  cutoff_status: ${out.cutoff_status.summary}`);
// --save <file>: keep the real check_link exchange for the video's agent beat (no key: the link is shortened).
const saveAt = process.argv.indexOf('--save');
if (saveAt > 0 && c) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(process.argv[saveAt + 1], JSON.stringify({ ranAt: new Date().toISOString(), tool: 'check_link', link: link.replace(/#k=.*/, '#k=…'), file: c.name, verdict: c.verdict, healthyCopies: c.healthyCopies, expectedCopies: c.expectedCopies, coverage: c.coverage.map((x) => `${x.node.split('.')[0]} ${x.state}`) }, null, 2) + '\n');
  console.log(`saved the check_link exchange to ${process.argv[saveAt + 1]}`);
}
await client.close();
