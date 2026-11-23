#!/usr/bin/env node
// Makes the watcher's own key and writes it straight into the watcher's env file, so the key is never shown on
// screen, never typed, and never lands in shell history. Prints only the address (to fund and to give the scorecard).
// The watcher key pays gas for score records and nothing else. It is not my main wallet.
// Run on the droplet, as root, from /opt/gris/app:
//   node scripts/new-watcher-key.mjs /etc/gris/watcher.env
// Refuses to run if the file already holds a WATCHER_PRIVATE_KEY, so a funded key is never overwritten.
// Prints the address again later with:  node scripts/new-watcher-key.mjs /etc/gris/watcher.env --address
import { readFileSync, writeFileSync, existsSync, statSync, chmodSync } from 'node:fs';
import { generatePrivateKey, privateKeyToAddress } from 'viem/accounts';

const [file, flag] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/new-watcher-key.mjs /etc/gris/watcher.env [--address]'); process.exit(2); }
if (!existsSync(file)) { console.error(`${file} does not exist. Copy deploy/watcher.env.example there first.`); process.exit(1); }
const text = readFileSync(file, 'utf8');
const existing = text.match(/^WATCHER_PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m);

if (flag === '--address') {
  if (!existing) { console.error(`no WATCHER_PRIVATE_KEY in ${file}`); process.exit(1); }
  console.log(privateKeyToAddress(existing[1]));
  process.exit(0);
}
if (existing) { console.error(`${file} already has a WATCHER_PRIVATE_KEY. Not overwriting it. Use --address to print its address.`); process.exit(1); }

const key = generatePrivateKey();
const address = privateKeyToAddress(key);
const out = text.replace(/\n*$/, '\n') + `# Watcher key, made ${new Date().toISOString()} by scripts/new-watcher-key.mjs. Address ${address}\nWATCHER_PRIVATE_KEY=${key}\n`;
writeFileSync(file, out, { mode: 0o600 });
chmodSync(file, 0o600);
if ((statSync(file).mode & 0o077) !== 0) console.error(`warning: ${file} is readable by others; run chmod 600 ${file}`);
console.log(address);
