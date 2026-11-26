// Owner actions in the dashboard: check with my signature (owner listing), one-click repair, and "Subscribe with my
// signature". All of it runs in this page. The owner's wallet signs one short session (only the scopes needed); the
// session key stays in this module's memory and is dropped when the action ends. Signed requests go straight from
// this page to the app's own TapeRelay nodes. Gris has no server that sees them.
//
// This module is only loaded when SIGNED_FEATURES is true (src/signed/flag.ts). While it is false, the bundler
// leaves it out of the dashboard entirely, and the buttons are disabled previews.
import { createClient } from '@taperelay/client';
import { eip1193Wallet } from '@taperelay/client/src/wallet.mjs';
import { publicKeyOf } from '@taperelay/client/src/sealedbox.mjs';
import type { FileReport } from '../engine/types.ts';
import type { Rpc } from '../engine/chain.ts';
import { assertHolder, startOwnerSession, SCOPES, type OwnerSession } from '../signed/session.ts';
import { ownerListing, repairFile, describeRepair } from '../signed/owner.ts';
import { subscribe } from '../signed/messages.ts';
import { circuitIdentity, recipientKeyOf } from '../signed/identity.ts';

type Eth = { request(a: { method: string; params?: unknown[] }): Promise<any> };

async function wallet() {
  const eth = (globalThis as { ethereum?: Eth }).ethereum;
  if (!eth) throw Object.assign(new Error('No wallet found in this browser. Open this page in a browser with OKX Wallet or another wallet.'), { code: 'no-wallet' });
  const [address] = await eth.request({ method: 'eth_requestAccounts' });
  await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] }).catch(() => {});   // X Layer, 196
  return eip1193Wallet(eth, address);
}

async function withSession<T>(report: FileReport, rpc: Rpc, scopes: readonly string[], run: (s: OwnerSession) => Promise<T>): Promise<T> {
  if (!report.file.circuit) throw Object.assign(new Error('This file does not name its app, so there is no owner to sign.'), { code: 'no-circuit' });
  const w = await wallet();
  // Refuse before signing: only the circuit's current holder can act for it.
  assertHolder(report.file.circuit, (await circuitIdentity(rpc, report.file.circuit)).holder, w.address);
  const s = await startOwnerSession({ wallet: w, account: report.file.circuit, servers: report.file.servers, scopes, now: Math.floor(Date.now() / 1000), seconds: 900 });
  try { return await run(s); } finally { s.end(); }
}

const objectsOf = (r: FileReport) => [...new Set(r.file.objects.map((o) => o.hash))];

/** One signature: list what each node records for this file, repair the gaps, list again. Returns plain lines. */
export async function repairFromCheck(report: FileReport, rpc: Rpc, short: (server: string) => string): Promise<string[]> {
  return withSession(report, rpc, SCOPES.repair, async (s) => {
    const client = createClient();
    const objects = objectsOf(report);
    const listing = await ownerListing(client, s.auth(), report.file.servers, objects);
    const result = await repairFile(client, s.auth(), listing, objects);
    return describeRepair(result, short);
  });
}

/** One signature: tell Gris (as a sealed circuit message) to watch this file and alert the owner's app. */
export async function subscribeFromCheck(report: FileReport, rpc: Rpc, gris: string): Promise<string> {
  const recipientKey = await recipientKeyOf(rpc, gris);
  const secretKey = crypto.getRandomValues(new Uint8Array(32));   // only so this page could reopen what it sent; never stored
  return withSession(report, rpc, SCOPES.subscribe, async (s) => {
    const files = [{ label: report.file.name ?? `file ${report.file.id.slice(0, 8)}`, root: report.file.id, objects: objectsOf(report) }];
    await subscribe({ client: createClient(), servers: report.file.servers, auth: s.auth(), owner: s.account, gris, files, seal: { recipientKey, ownKey: { secretKey, publicKey: publicKeyOf(secretKey) } }, now: Math.floor(Date.now() / 1000) });
    secretKey.fill(0);
    return `Subscribed. Gris will message ${s.account.replace(/\.tape$/, '')} when ${files[0].label} loses a copy or a node it uses is in trouble.`;
  });
}

/** The button handler. Writes plain lines under the button that was pressed. */
export async function signedAction(a: 'repair' | 'subscribe', c: { report: FileReport | null; rpc: Rpc; gris?: string | null; short: (h: string) => string; esc: (s: unknown) => string }) {
  const out = document.querySelector(`[data-out="${a}"]`) as HTMLElement | null;
  const say = (lines: string[]) => { if (out) out.innerHTML = lines.map((l) => `<p>${c.esc(l)}</p>`).join(''); };
  if (!c.report) { say(['Check a share link first.']); return; }
  try {
    say(['Waiting for your wallet...']);
    if (a === 'repair') say(await repairFromCheck(c.report, c.rpc, (s) => c.short(s.split(':')[0])));
    else if (c.gris) say([await subscribeFromCheck(c.report, c.rpc, c.gris)]);
  } catch (e) { say([`Stopped: ${(e as Error).message}`]); }
}
