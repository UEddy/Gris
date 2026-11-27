// The Gris MCP server: four read-only tools, so AI agents can check TapeRelay storage the way the dashboard does.
// Transport: stdio (bin/gris-mcp.mjs). SDK: @modelcontextprotocol/server 2.4.0, pinned.
// Read-only, no exceptions: no signing, no developer keys, no wallet, no writes, no repair, no subscribe.
// Nothing is ever written to stdout except MCP messages; diagnostics go to stderr.
import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { LIMITS, checkLink, cutoffStatus, liveDeps, networkCoverage, nodeScorecards, withLimit, type Deps } from './tools.ts';

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;
const NOT_OWNER = 'Read-only: it cannot sign, repair, subscribe, release or change anything, and it never asks for a wallet or a key. Owner actions (checking records with a signature, repair, alerts) only happen in the owner\'s own wallet on the Gris dashboard, https://1-2-449.tapekit.org/. Do not offer to do them.';

/** Tool output as text: JSON, capped in size. Errors come back as a tool error, never as a crash. */
async function run(fn: () => Promise<unknown>) {
  try {
    const out = await withLimit(fn());
    let text = JSON.stringify(out, null, 1);
    if (text.length > LIMITS.outputChars) text = text.slice(0, LIMITS.outputChars) + '\n... (cut: output limit)';
    return { content: [{ type: 'text' as const, text }] };
  } catch (e) {
    const code = (e as { code?: string }).code ?? 'error';
    return { content: [{ type: 'text' as const, text: `Gris could not answer: ${code}: ${String((e as Error)?.message ?? e).slice(0, 300)}` }], isError: true };
  }
}

export function createGrisServer(deps: Deps = liveDeps()): McpServer {
  const server = new McpServer({ name: 'gris', version: '1.0.0' });

  server.registerTool('check_link', {
    title: 'Check a TapeRelay link',
    description: 'Is a file stored on TapeRelay still there? Give a share link (https://www.taperelay.com/f/...#k=...) or a public manifest as hash@app (for example 64 hex characters @1.2.0). Gris lists every block and asks each node for it, then returns the verdict (Alive, Thin, At risk or Down), coverage per node, and the deletion countdowns. The file key in a share link is used locally only and is never returned or logged. ' + NOT_OWNER,
    inputSchema: z.object({ link: z.string().min(1).max(2048).describe('A TapeRelay share link, or hash@app for a public file') }),
    annotations: { title: 'Check a TapeRelay link', ...READ_ONLY },
  }, async ({ link }) => run(() => checkLink(link, deps)));

  server.registerTool('node_scorecards', {
    title: 'TapeRelay node scorecards',
    description: 'The five official TapeRelay nodes\' grades (healthy, degraded or down) from the Gris scorecard contract on X Layer mainnet, with the last epoch, how many records are written, and the TapeOut circuit that graded them on chain. ' + NOT_OWNER,
    inputSchema: z.object({}),
    annotations: { title: 'TapeRelay node scorecards', ...READ_ONLY },
  }, async () => run(() => nodeScorecards(deps)));

  server.registerTool('network_coverage', {
    title: 'TapeRelay network coverage',
    description: 'Every TapeRelay app on X Layer and how many nodes each keeps its files on, including the apps that depend on a single node. By default the same snapshot the dashboard shows; set live to read the chain now (slower). ' + NOT_OWNER,
    inputSchema: z.object({ live: z.boolean().optional().describe('Read the chain now instead of the dashboard snapshot') }),
    annotations: { title: 'TapeRelay network coverage', ...READ_ONLY },
  }, async ({ live }) => run(() => networkCoverage(deps, live === true)));

  server.registerTool('cutoff_status', {
    title: 'TapeRelay cutoff status',
    description: 'Whether a forced cutoff is proposed for any official TapeRelay node in the TapeRelay registry on X Layer, with each node\'s standing. A proposal gives 3 days of warning before a node can be pushed out. ' + NOT_OWNER,
    inputSchema: z.object({}),
    annotations: { title: 'TapeRelay cutoff status', ...READ_ONLY },
  }, async () => run(() => cutoffStatus(deps)));

  return server;
}
