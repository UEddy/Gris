// Owner actions in the dashboard: check with my signature (owner listing), one-click repair, and "Subscribe with my
// signature". All of it runs in this page. The owner's wallet signs one short session (only the scopes needed); the
// session key stays in this module's memory and is dropped when the action ends. Signed requests go straight from
// this page to the app's own TapeRelay nodes. Gris has no server that sees them.
//
// This module is only loaded when SIGNED_FEATURES is true (src/signed/flag.ts). While it is false, the bundler
// leaves it out of the dashboard entirely, and the buttons are disabled previews.
import { createClient } from '@taperelay/client';
import { createStoreClient } from '@tapestore/client';
import { eip1193Wallet } from '@taperelay/client/src/wallet.mjs';
import { publicKeyOf } from '@taperelay/client/src/sealedbox.mjs';
import type { FileReport } from '../engine/types.ts';
import type { Rpc } from '../engine/chain.ts';
import { assertHolder, startOwnerSession, SCOPES, type OwnerSession } from '../signed/session.ts';
import { ownerListing, ownerRecordSource, repairFile, describeRepair } from '../signed/owner.ts';
import { checkFile } from '../engine/checks.ts';
import { subscribe, telegramUnlink, unsubscribe } from '../signed/messages.ts';
import { circuitIdentity, recipientKeyOf } from '../signed/identity.ts';
import { httpRpc } from '../engine/chain.ts';
import { keyString } from '@taperelay/client/src/encrypted.mjs';
import { BOT_USERNAME, deepLink, newLinkCode } from '../signed/telegram-code.ts';
import { newAuthorization, paymentPayload, typedData, PLANS, type PaymentPayload, type PlanId } from '../signed/payment.ts';
import { friendlyProvider, walletMessage } from './wallet-error.ts';
import { discoverWallets, pickPlan, pickerHtml, rememberId, sessionMemory, type FoundWallet } from './wallets.ts';

/** Where the current action writes its lines, so the wallet step can show the picker and "Waiting for ...". */
const ui: { out: HTMLElement | null; esc: (s: unknown) => string; hint: ReturnType<typeof setTimeout> | null } = { out: null, esc: (s) => String(s), hint: null };
const show = (html: string) => { if (ui.out) ui.out.innerHTML = html; };

/** The wallet that will sign: EIP-6963 first (with a picker when several answer), then window.okxwallet, then window.ethereum. */
async function chooseWallet(): Promise<FoundWallet> {
  const found = await discoverWallets(window as unknown as Parameters<typeof discoverWallets>[0]);
  const plan = pickPlan(found, sessionMemory.get());
  if ('none' in plan) throw Object.assign(new Error('No wallet found in this browser. Open this page in a browser with OKX Wallet or another wallet.'), { code: 'no-wallet' });
  if ('use' in plan) return plan.use;
  show(pickerHtml(plan.ask, ui.esc));
  const chosen = await new Promise<FoundWallet>((resolve) => {
    ui.out?.querySelectorAll<HTMLButtonElement>('[data-wallet]').forEach((b) => b.addEventListener('click', () => resolve(plan.ask[Number(b.dataset.wallet)]), { once: true }));
  });
  sessionMemory.set(rememberId(chosen));
  return chosen;
}

/** "Waiting for <wallet>…", and after 60 seconds a hint, in case the popup did not open on its own. */
function waitingFor(name: string) {
  if (ui.hint) clearTimeout(ui.hint);
  show(`<p>Waiting for ${ui.esc(name)}…</p>`);
  ui.hint = setTimeout(() => ui.out?.insertAdjacentHTML('beforeend', `<p class="faint">No popup? Open ${ui.esc(name)} from your browser toolbar.</p>`), 60_000);
}

async function wallet() {
  const chosen = await chooseWallet();
  waitingFor(chosen.info.name);
  const eth = friendlyProvider(chosen.provider);   // a failed or timed-out request says so, and is not called a rejection
  const [address] = await eth.request({ method: 'eth_requestAccounts' });
  await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] }).catch(() => {});   // X Layer, 196
  lastWallet = { eth, address, name: chosen.info.name };
  return eip1193Wallet(eth, address);
}
/** The wallet that signed the session, so the payment (if any) is signed by the same wallet and account. */
let lastWallet: { eth: ReturnType<typeof friendlyProvider>; address: string; name: string } | null = null;

/**
 * One EIP-712 signature (TransferWithAuthorization) for 2 USD₮0 to GRIS_PAY_TO. Nothing moves and no gas is paid
 * here: Gris's watcher settles it through OKX's facilitator once the sealed subscription reaches it.
 */
async function signPayment(payTo: string, plan: PlanId): Promise<PaymentPayload> {
  if (!lastWallet) throw new Error('No wallet is connected.');
  const a = newAuthorization(lastWallet.address, payTo, Math.floor(Date.now() / 1000), undefined, PLANS[plan].amount);
  waitingFor(lastWallet.name);
  const signature = await lastWallet.eth.request({ method: 'eth_signTypedData_v4', params: [lastWallet.address, JSON.stringify(typedData(a))] });
  if (typeof signature !== 'string' || !/^0x[0-9a-fA-F]{130}$/.test(signature)) throw new Error('The wallet did not return a payment signature.');
  return paymentPayload(payTo, a, signature);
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

/**
 * One signature: list what each node records for this file, and check it again with those records, so the coverage
 * map shows any block that is still served but no longer recorded. Returns plain lines and the new report.
 */
export async function recordsFromCheck(report: FileReport, rpc: Rpc, short: (server: string) => string): Promise<{ lines: string[]; report: FileReport }> {
  return withSession(report, rpc, SCOPES.listing, async (s) => {
    const client = createStoreClient();
    const objects = objectsOf(report);
    const listing = await ownerListing(client, s.auth(), report.file.servers, objects);
    const lines = Object.entries(listing).map(([server, r]) => {
      const node = short(server);
      if (!Array.isArray(r.missing)) return `${node}: could not list (${r.code ?? 'error'}).`;
      if (!r.missing.length) return `${node}: all ${objects.length} blocks recorded.`;
      return `${node}: ${r.missing.length} of ${objects.length} blocks no longer recorded. That copy will be deleted about 30 days after the release unless it is repaired.`;
    });
    const next = await checkFile(report.file, { sampleSize: 4, records: ownerRecordSource(client, s.auth()) });
    return { lines, report: next };
  });
}

/** One signature: list what each node records for this file, repair the gaps, list again. Returns plain lines. */
export async function repairFromCheck(report: FileReport, rpc: Rpc, short: (server: string) => string): Promise<{ lines: string[]; report: FileReport }> {
  return withSession(report, rpc, SCOPES.repair, async (s) => {
    const client = createStoreClient();   // the TapeStore client: createClient() has no list(), which the signed listing needs
    const objects = objectsOf(report);
    const listing = await ownerListing(client, s.auth(), report.file.servers, objects);
    const result = await repairFile(client, s.auth(), listing, objects);
    // Checked again with the records, in the same session: the coverage map shows the result, not a hope.
    const next = await checkFile(report.file, { sampleSize: 4, records: ownerRecordSource(client, s.auth()) });
    return { lines: describeRepair(result, short), report: next };
  });
}

/**
 * Gris's live message key, read straight from its discovery file on chain (an eth_call to the SiteRegistry, not the
 * gateway, a cache or the service worker), through every configured RPC. If they disagree, nothing is sealed.
 */
/** How long one RPC gets to return Gris's key before the page goes on with the others. */
export const RPC_KEY_MS = 12_000;

export async function liveGrisKey(rpcUrls: string[], gris: string): Promise<{ key: Uint8Array; text: string; agreed: number }> {
  // All RPCs at once, each capped, so one RPC that hangs (seen live on Nov 28: an RPC that never answered from the
  // owner's network) cannot hold the page for minutes. Any that answer in time are compared.
  const capped = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('rpc timeout')), ms))]);
  const answers = await Promise.allSettled(rpcUrls.map((url) => capped(recipientKeyOf(httpRpc(url), gris), RPC_KEY_MS)));
  const seen: Array<{ key: Uint8Array; text: string }> = [];
  for (const a of answers) if (a.status === 'fulfilled') seen.push({ key: a.value, text: keyString(a.value) });
  if (!seen.length) throw Object.assign(new Error(`Could not read Gris's message key from X Layer. Nothing was signed or sent; try again.`), { code: 'no-key' });
  if (new Set(seen.map((x) => x.text)).size > 1) throw Object.assign(new Error(`The RPCs disagree about Gris's message key (${[...new Set(seen.map((x) => x.text))].join(' vs ')}). Nothing was signed or sent; try again in a minute.`), { code: 'key-disagree' });
  return { ...seen[0], agreed: seen.length };
}

/** One signature: tell Gris (as a sealed circuit message) to watch this file and alert the owner's app. */
export async function subscribeFromCheck(report: FileReport, rpc: Rpc, gris: string, rpcUrls: string[], show: (line: string) => void = () => {}, telegram = false, payTo: string | null = null, plan: PlanId = 'personal'): Promise<{ text: string; telegram: string | null }> {
  show("Reading Gris's message key from X Layer…");
  const live = await liveGrisKey(rpcUrls, gris);
  const recipientKey = live.key;
  show(`Sealing to Gris's message key ${live.text}, read from X Layer just now (${live.agreed} RPC${live.agreed === 1 ? '' : 's'} agree).`);
  const secretKey = crypto.getRandomValues(new Uint8Array(32));   // only so this page could reopen what it sent; never stored
  return withSession(report, rpc, SCOPES.subscribe, async (s) => {
    const files = [{ label: report.file.name ?? `file ${report.file.id.slice(0, 8)}`, root: report.file.id, objects: objectsOf(report) }];
    // The Telegram code goes inside the sealed, signed body. Only Gris can read it, and it links a chat only once.
    const tg = telegram ? newLinkCode() : undefined;
    // An extra file: one payment signature, carried inside the same sealed, signed subscription.
    const pay = payTo ? await signPayment(payTo, plan) : undefined;
    await subscribe({ client: createClient(), servers: report.file.servers, auth: s.auth(), owner: s.account, gris, files, seal: { recipientKey, ownKey: { secretKey, publicKey: publicKeyOf(secretKey) } }, now: Math.floor(Date.now() / 1000), tg, pay });
    secretKey.fill(0);
    rememberWatched(s.account, report.file.id, pay && plan !== 'personal' ? plan : null);
    const base = `Subscribed, sealed to Gris's key ${live.text}. Gris will message ${s.account.replace(/\.tape$/, '')} when ${files[0].label} loses a copy or a node it uses is in trouble.`;
    return { text: pay ? `${base} The payment goes through when Gris reads the subscription (within the hour); Gris then sends the transaction hash to your TapeRelay inbox${tg ? ' and Telegram' : ''}.` : base, telegram: tg ? deepLink(tg) : null };
  });
}

/**
 * One signature: a sealed, signed owner message to Gris. "tg-unlink" (gris/telegram-unlink/v1) removes every
 * Telegram chat linked to the circuit and keeps watching; "unsubscribe" (gris/unsubscribe/v1) stops watching every
 * file and removes the chats, and a paid plan stays valid until its date. Same key check and session as subscribe.
 */
export async function ownerMessageFromCheck(kind: 'tg-unlink' | 'unsubscribe', report: FileReport, rpc: Rpc, gris: string, rpcUrls: string[], show: (line: string) => void = () => {}): Promise<string> {
  show("Reading Gris's message key from X Layer…");
  const live = await liveGrisKey(rpcUrls, gris);
  show(`Sealing to Gris's message key ${live.text}, read from X Layer just now (${live.agreed} RPC${live.agreed === 1 ? '' : 's'} agree).`);
  const secretKey = crypto.getRandomValues(new Uint8Array(32));
  return withSession(report, rpc, SCOPES.subscribe, async (s) => {
    const o = { client: createClient(), servers: report.file.servers, auth: s.auth(), owner: s.account, gris, seal: { recipientKey: live.key, ownKey: { secretKey, publicKey: publicKeyOf(secretKey) } }, now: Math.floor(Date.now() / 1000) };
    await (kind === 'tg-unlink' ? telegramUnlink(o) : unsubscribe(o));
    secretKey.fill(0);
    const name = s.account.replace(/\.tape$/, '');
    if (kind === 'unsubscribe') { try { const m = watchedHere(); delete m[s.account]; localStorage.setItem(WATCHED_KEY, JSON.stringify(m)); } catch { /* private mode */ } }
    return kind === 'tg-unlink'
      ? `Sent. When Gris reads it (within a few minutes), every Telegram chat linked to ${name} is unlinked and gets one last message saying so. Watching continues. Gris replies in your TapeRelay inbox with how many chats were unlinked.`
      : `Sent. When Gris reads it (within a few minutes), Gris stops watching every file of ${name} and unlinks its Telegram chats. A paid plan stays valid until its date if you subscribe again.`;
  });
}

/** The button handler. Writes plain lines under the button that was pressed. */
/** Which files this browser subscribed, per owner circuit: only to suggest "extra file" next time. Gris decides. */
const WATCHED_KEY = 'gris-watched';
export function watchedHere(): Record<string, string[]> { try { return JSON.parse(localStorage.getItem(WATCHED_KEY) ?? '{}'); } catch { return {}; } }
function rememberWatched(owner: string, root: string, plan: PlanId | null) {
  try {
    const m = watchedHere(); m[owner] = [...new Set([...(m[owner] ?? []), root])]; localStorage.setItem(WATCHED_KEY, JSON.stringify(m));
    if (plan) { const p = JSON.parse(localStorage.getItem('gris-plan') ?? '{}'); p[owner] = plan; localStorage.setItem('gris-plan', JSON.stringify(p)); }
  } catch { /* private mode */ }
}

export async function signedAction(a: 'repair' | 'subscribe' | 'records' | 'tg-unlink' | 'unsubscribe', c: { report: FileReport | null; rpc: Rpc; rpcUrls: string[]; gris?: string | null; short: (h: string) => string; esc: (s: unknown) => string; setReport?: (r: FileReport) => void; payTo?: string | null }) {
  const out = document.querySelector(`[data-out="${a}"]`) as HTMLElement | null;
  const say = (lines: string[]) => { if (ui.hint) { clearTimeout(ui.hint); ui.hint = null; } if (out) out.innerHTML = lines.map((l) => `<p>${c.esc(l)}</p>`).join(''); };
  if (!c.report) { say(['Check a share link first.']); return; }
  ui.out = out; ui.esc = c.esc;
  try {
    say(['Finding your wallet…']);
    if (a === 'records') {
      const { lines, report } = await recordsFromCheck(c.report, c.rpc, (s) => c.short(s.split(':')[0]));
      c.setReport?.(report);   // the coverage map now shows unrecorded blocks
      const o = document.querySelector('[data-out="records"]') as HTMLElement | null;
      if (o) o.innerHTML = lines.map((l) => `<p>${c.esc(l)}</p>`).join('');
      return;
    }
    if (a === 'tg-unlink' || a === 'unsubscribe') {
      if (!c.gris) { say(['Gris is not set up on this site yet.']); return; }
      say([await ownerMessageFromCheck(a, c.report, c.rpc, c.gris, c.rpcUrls, (l) => say([l]))]);
      return;
    }
    if (a === 'repair') { const r = await repairFromCheck(c.report, c.rpc, (s) => c.short(s.split(':')[0])); c.setReport?.(r.report); const o = document.querySelector('[data-out="repair"]') as HTMLElement | null; if (o) o.innerHTML = r.lines.map((l) => `<p>${c.esc(l)}</p>`).join(''); return; }
    else if (c.gris) {
      const wantTg = !!(document.querySelector('[data-tg]') as HTMLInputElement | null)?.checked;
      const picked = ((document.querySelector('input[name=gris-plan]:checked') as HTMLInputElement | null)?.value ?? 'free') as PlanId | 'free';
      const wantPay = picked !== 'free';
      if (wantPay && !c.payTo) { say(['Payments are not set up on this site yet. Your free file still works.']); return; }
      const r = await subscribeFromCheck(c.report, c.rpc, c.gris, c.rpcUrls, (l) => say([l]), wantTg, wantPay ? c.payTo! : null, wantPay ? picked as PlanId : 'personal');
      say([r.text]);
      if (r.telegram && out) out.insertAdjacentHTML('beforeend', `<p>Now link Telegram: open <b class="mono">@${BOT_USERNAME}</b> and tap Start. </p><p><a class="btn primary" href="${c.esc(r.telegram)}" target="_blank" rel="noopener">Open in Telegram</a></p><p class="tgwarn" data-tgwarn>This link works once, for 30 minutes. Don't share it: whoever opens it first gets your alerts.</p><p class="faint" style="font-size:13px">Send /status to the bot to see what the chat gets, /stop to unlink it. To unlink every chat at once, use Unlink all Telegram chats below.</p>`);
    }
  } catch (e) {
    const code = (e as { code?: unknown })?.code;
    // A wallet error that escaped the provider wrapper (e.g. rethrown by a library) is worded the same way.
    const walletish = typeof code === 'number' || /denied|rejected|timed? ?out|cancel/i.test(String((e as Error)?.message ?? ''));
    say([`Stopped: ${typeof code === 'string' && code.startsWith('wallet-') ? (e as Error).message : walletish ? walletMessage(e) : (e as Error).message}`]);
  } finally { if (ui.hint) { clearTimeout(ui.hint); ui.hint = null; } }
}
