#!/usr/bin/env node
// Makes Gris's message encryption key (X25519) on the droplet and writes the secret half straight into the watcher's
// env file as GRIS_BOX_SECRET. It is never shown, typed or logged. Prints only the public key (x25519:...), which goes
// into Gris's discovery file (docs/deweb-steps.md, step 3) so owners can seal messages to Gris.
// Run on the droplet, as root, from /opt/gris/app:
//   node scripts/new-box-key.mjs /etc/gris/watcher.env            makes the key (refuses if one is already there)
//   node scripts/new-box-key.mjs /etc/gris/watcher.env --public   prints the public key again
import { readFileSync, writeFileSync, existsSync, chmodSync } from 'node:fs';
import { publicKeyOf, keyString } from '@taperelay/client/src/encrypted.mjs';

const [file, flag] = process.argv.slice(2);
if (!file || !existsSync(file)) { console.error('usage: node scripts/new-box-key.mjs /etc/gris/watcher.env [--public]'); process.exit(2); }
const text = readFileSync(file, 'utf8');
const have = text.match(/^GRIS_BOX_SECRET=([0-9a-f]{64})\s*$/m);
const pub = (hex) => keyString(publicKeyOf(Uint8Array.from(Buffer.from(hex, 'hex'))));
if (flag === '--public') {
  if (!have) { console.error(`no GRIS_BOX_SECRET in ${file}`); process.exit(1); }
  console.log(pub(have[1]));
  process.exit(0);
}
if (have) { console.error(`${file} already has a GRIS_BOX_SECRET. Not overwriting it. Use --public to print its public key.`); process.exit(1); }
const secret = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');
const cleaned = text.replace(/^# GRIS_BOX_SECRET=\s*$/m, '');
writeFileSync(file, cleaned.replace(/\n*$/, '\n') + `# Gris message key, made ${new Date().toISOString()} by scripts/new-box-key.mjs\nGRIS_BOX_SECRET=${secret}\n`, { mode: 0o600 });
chmodSync(file, 0o600);
console.log(pub(secret));
