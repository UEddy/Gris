#!/usr/bin/env node
// The Gris MCP server over stdio: four read-only tools for AI agents (src/mcp/server.ts).
// Runs the TypeScript through tsx, like the other bins, so there is no build step.
import { register } from 'tsx/esm/api';
register();
const { createGrisServer } = await import('../src/mcp/server.ts');
const { StdioServerTransport } = await import('@modelcontextprotocol/server/stdio');
const server = createGrisServer();
await server.connect(new StdioServerTransport());
process.stderr.write('gris mcp server ready (read-only, stdio)\n');
