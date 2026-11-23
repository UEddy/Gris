#!/usr/bin/env node
// Builds Gris's TapeRelay discovery file (.well-known/taperelay.json) into dist/deweb/taperelay.json:
//  - the TapeRelay nodes Gris's circuit uses (where owners' messages to Gris land);
//  - Gris's encryption key, signed by the circuit's holder (the Gris deployer) with Foundry's keystore. cast asks for
//    the keystore password; the key itself is never read by this script.
// The result is checked with the official parser and recipient-key check before it is written.
// Local (WSL Ubuntu), from the repo root:
//   node scripts/deweb-discovery.mjs --circuit <id>.2.<processor> --holder <deployer> --box-key x25519:... \
//     --servers relay1.taperelay.com:443,relay2.taperelay.com:443,relay5.taperelay.com:443 --account gris-deployer
// Options: --no-key (nodes only, no encryption key), --dry-run (print, do not write), --cast <path to cast>
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { discoveryJson, serverEntryOf, parseDiscovery } from '@taperelay/client/src/discovery.mjs';
import { parseKeyString, checkRecipientKey } from '@taperelay/client/src/encrypted.mjs';
import { typedData, domainFor, hex, normalizeCircuitInput, normalizeSignature } from '@taperelay/client/src/core.mjs';

export function encryptionKeyTypedData(account, publicKey, holder) {
  return typedData('EncryptionKey', domainFor(account), { account, key: `0x${hex(publicKey)}`, holder: holder.toLowerCase() });
}

/** Signs EIP-712 typed data with `cast wallet sign --data`. extra: e.g. ['--account', 'gris-deployer']. */
export function castSign(td, extra, cast = 'cast') {
  mkdirSync('dist/deweb', { recursive: true });
  const f = 'dist/deweb/encryption-key-typed-data.json';
  writeFileSync(f, JSON.stringify(td));
  try {
    const r = spawnSync(cast, ['wallet', 'sign', '--data', '--from-file', f, ...extra], { stdio: ['inherit', 'pipe', 'inherit'], encoding: 'utf8' });
    if (r.status !== 0) throw new Error('cast could not sign (wrong password, or the account is not imported)');
    return r.stdout.trim();
  } finally { rmSync(f, { force: true }); }
}

export function buildDiscovery({ circuit, servers, boxKey = null, holder = null, signature = null }) {
  const account = normalizeCircuitInput(circuit);
  if (!account) throw new Error(`not a circuit name: ${circuit}`);
  const entries = servers.map(serverEntryOf);
  let encryptionKey = null;
  if (boxKey) {
    const sig = normalizeSignature(signature);
    if (!sig) throw new Error('the signature is not a valid 65-byte signature');
    encryptionKey = { key: boxKey, holder: holder.toLowerCase(), signature: sig };
    const r = checkRecipientKey(encryptionKey, account, holder);
    if (!r.ok) throw new Error(`the signed encryption key does not check out (${r.reason}): was it signed by the circuit's holder?`);
  }
  const text = discoveryJson({ account, servers: entries, encryptionKey });
  parseDiscovery(text, account);
  return { account, text };
}

async function main(argv) {
  const opt = (f) => (argv.includes(f) ? argv[argv.indexOf(f) + 1] : undefined);
  const circuit = opt('--circuit'), servers = (opt('--servers') ?? '').split(',').filter(Boolean);
  if (!circuit || !servers.length) throw new Error('needs --circuit and --servers');
  let boxKey = null, holder = null, signature = null;
  if (!argv.includes('--no-key')) {
    boxKey = opt('--box-key'); holder = opt('--holder');
    const pk = boxKey ? parseKeyString(boxKey) : null;
    if (!pk) throw new Error('--box-key must be the x25519:... key printed by scripts/new-box-key.mjs');
    if (!/^0x[0-9a-fA-F]{40}$/.test(String(holder))) throw new Error('--holder must be the Gris deployer address (the circuit holder)');
    const account = normalizeCircuitInput(circuit);
    const extra = process.env.GRIS_CAST_SIGN_ARGS ? process.env.GRIS_CAST_SIGN_ARGS.split(' ') : ['--account', opt('--account') ?? 'gris-deployer'];
    console.error('Signing Gris\'s encryption key with the deployer keystore. cast will ask for the keystore password.');
    signature = castSign(encryptionKeyTypedData(account, pk, holder), extra, opt('--cast') ?? 'cast');
  }
  const { account, text } = buildDiscovery({ circuit, servers, boxKey, holder, signature });
  console.log(text);
  if (argv.includes('--dry-run')) { console.error('Dry run: nothing written.'); return; }
  mkdirSync('dist/deweb', { recursive: true });
  writeFileSync('dist/deweb/taperelay.json', text);
  console.error(`Wrote dist/deweb/taperelay.json for ${account} (${text.length} bytes). It is public: it holds only node names and the public key.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.slice(2)).catch((e) => { console.error(`deweb-discovery: ${e.message}`); process.exit(1); });
