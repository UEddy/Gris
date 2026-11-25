#!/usr/bin/env node
// Read only: a circuit's current holder, the TapeRelay nodes in its discovery file, and whether its encryption key
// passes the official check (signed by the current holder). This is what an owner's browser checks before sealing a
// message to Gris, and what the watcher checks before sealing an alert to an owner.
// Local (WSL Ubuntu):  node scripts/check-identity.mjs <circuit, e.g. 1.2.443> [--rpc <url>]
import { register } from 'tsx/esm/api';
register();
const { circuitIdentity, recipientKeyOf } = await import('../src/signed/identity.ts');
const { httpRpc } = await import('../src/engine/chain.ts');
const argv = process.argv.slice(2);
const rpc = httpRpc(argv.includes('--rpc') ? argv[argv.indexOf('--rpc') + 1] : 'https://rpc.xlayer.tech');
const rpcAt = argv.indexOf('--rpc');
const name = argv.find((a, i) => !a.startsWith('--') && (rpcAt === -1 || i !== rpcAt + 1));
if (!name) { console.error('usage: node scripts/check-identity.mjs <circuit> [--rpc <url>]'); process.exit(2); }
const id = await circuitIdentity(rpc, name);
console.log(`circuit:  ${id.account}`);
console.log(`holder:   ${id.holder ?? 'none (no such circuit)'}`);
console.log(`nodes:    ${id.discovery ? id.discovery.serverNames.join(', ') : 'no discovery file'}`);
try { const k = await recipientKeyOf(rpc, name); const { keyString } = await import('@taperelay/client/src/encrypted.mjs'); console.log(`key:      ${keyString(k)}`); console.log('  ok    the encryption key is published and signed by the current holder'); }
catch (e) { console.log(`  STOP  no usable encryption key (${e.code}${e.reason ? `: ${e.reason}` : ''})`); process.exitCode = 1; }
