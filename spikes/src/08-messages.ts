// Item 8 (needs YOUR developer key, backup file and recovery code; I do not run this).
// Do circuit-to-circuit messages work as alerts, inside the 4,096-character limit and the rate limits?
// It sends messages from your circuit to itself (as the guide suggests for testing):
//  - one message at each of several text sizes, to find where the limit really is;
//  - a short burst (default 10, 1 per second) to see whether anti-flood limits answer;
// then checks delivery status (public), pulls the inbox, verifies and opens each message, and marks them read.
// Cost: free (messages need no gas). Key scopes needed: "send messages" and "receive messages".
// Setup (from the guide, section 10): set an encryption key on the console's Keys page, put the backup file
// taperelay-<circuit>.tape-backup.trkb in spikes/, and the recovery code in spikes/.env as TAPERELAY_RECOVERY.
// Run: npm run 08 -- [--burst 10] [--to <circuit>]
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import {
  createKernel, createClient, developerKeyAuth, serversOfKey, chainOf, normalizeCircuitInput,
  readBackup, passphraseFromRecoveryCode, checkKeyBundle, readDiscovery, requireRecipientKey,
  makeNotice, sealNoticeBody, signNotice, submitNotice, deliveryStatus, pullInbox, verifyPulled, openNoticeBody, markRead,
} from '@taperelay/client';
import { report, requireDeveloperKey, type Check } from './lib.ts';
import { assertQuietWindow, assertSelfOnly } from './guard.ts';

const key = requireDeveloperKey('"send messages" and "receive messages"');
if (!process.env.TAPERELAY_RECOVERY) { console.error('spikes/.env needs TAPERELAY_RECOVERY (the recovery code from setting the encryption key).'); process.exit(1); }
const args = process.argv.slice(2);
const burst = Number(args.includes('--burst') ? args[args.indexOf('--burst') + 1] : 10);
const kernel = createKernel();
const client = createClient();
const auth = developerKeyAuth(key);
const servers = serversOfKey(key);
const to = normalizeCircuitInput(args.includes('--to') ? args[args.indexOf('--to') + 1] : auth.account);
const now = () => Math.floor(Date.now() / 1000);
// Guard: quiet part of the hour, and messages only to this circuit's own inbox. Spike 8 touches no stored files.
assertQuietWindow();
assertSelfOnly(auth.account, to);
const backupName = `taperelay-${auth.account}-backup.trkb`;
if (!existsSync(backupName)) { console.error(`Put ${backupName} (from the console's Keys page) in the spikes/ folder.`); process.exit(1); }
const { bundle } = await readBackup(new Uint8Array(await readFile(backupName)), passphraseFromRecoveryCode(process.env.TAPERELAY_RECOVERY));
const keyPairs = checkKeyBundle(bundle, { account: auth.account }).keyPairs;

const res = await kernel.resolve(to, { chainId: chainOf(to) });
const d = ['ok', 'unpaid'].includes(res.status) ? await readDiscovery(kernel, res, to) : null;
const recipientKey = requireRecipientKey(d, to, res);

const checks: Check[] = [];
const sent: Array<{ label: string; server: string; id: string; at: number }> = [];

async function send(label: string, text: string) {
  const t0 = Date.now();
  try {
    const body = sealNoticeBody(text, recipientKey, keyPairs[0]);
    const notice = makeNotice({ from: auth.account, to, kind: 'body', body, createdAt: now() });
    const r = await submitNotice(client, servers, auth, await signNotice(auth, notice));
    sent.push({ label, server: r.server, id: r.id, at: Date.now() });
    return { ok: true, ms: Date.now() - t0, server: r.server, id: r.id };
  } catch (e: any) {
    return { ok: false, ms: Date.now() - t0, code: e?.code ?? null, status: e?.status ?? null, message: String(e?.message ?? e).slice(0, 300) };
  }
}

// Sizes: plain ASCII text of n bytes (the guide says about 2,800 bytes of text fit in 4,096 characters).
for (const n of [100, 1000, 2700, 2800, 2900, 3200]) {
  const text = `[gris size test ${n}] ` + 'x'.repeat(Math.max(0, n - 22));
  const r = await send(`size-${n}`, text);
  checks.push({ id: `8.size.${n}`, question: `a ${n}-byte alert can be sealed and submitted`, request: `sealNoticeBody + makeNotice + signNotice + submitNotice (to ${to})`,
    response: r, pass: null, note: r.ok ? `accepted in ${r.ms} ms` : `refused: ${r.code} ${r.message}` });
}

// Burst: anti-flood rate limits.
const burstResults = [];
for (let i = 0; i < burst; i++) {
  burstResults.push(await send(`burst-${i}`, `[gris burst ${i + 1}/${burst}] node relay1 copy missing for 1 file`));
  await new Promise((r) => setTimeout(r, 1000));
}
const refused = burstResults.filter((r) => !r.ok);
checks.push({ id: '8.burst', question: `${burst} alerts at 1 per second are all accepted`, request: `${burst} x submitNotice, 1 s apart`,
  response: burstResults, pass: refused.length === 0, note: `${burst - refused.length} accepted, ${refused.length} refused ${refused.map((r: any) => r.code).join(',')}` });

// Delivery status (public, no signature) after a short wait.
await new Promise((r) => setTimeout(r, 15000));
const statuses = [];
for (const s of sent) statuses.push({ label: s.label, status: await deliveryStatus(client, s.server, s.id).catch((e: any) => ({ error: e?.code ?? String(e) })), secondsAfterSend: Math.round((Date.now() - s.at) / 1000) });
checks.push({ id: '8.delivery', question: 'submitted alerts reach "delivered" within about 15 to 30 seconds', request: 'deliveryStatus(client, server, id) for each',
  response: statuses, pass: statuses.every((s: any) => s.status?.state === 'delivered' || s.status?.status === 'delivered'),
  note: JSON.stringify(statuses.reduce((m: any, s: any) => { const k = s.status?.state ?? s.status?.status ?? s.status?.error ?? '?'; m[k] = (m[k] ?? 0) + 1; return m; }, {})) });

// Pull, verify, open, mark read (only when sending to self).
if (to === auth.account) {
  const holderOf = async (a: string) => (await kernel.resolve(a, { chainId: chainOf(a) }))?.holder ?? null;
  const inbox = await pullInbox(client, servers, auth);
  const opened = [], ok = [];
  for (const it of inbox.items) {
    if (it.read) continue;
    const v = await verifyPulled(it, { self: auth.account, holderOf });
    if (!v.ok) { opened.push({ ok: false }); continue; }
    const text = openNoticeBody(v, keyPairs)?.text ?? null;
    opened.push({ ok: true, bytes: text ? new TextEncoder().encode(text).length : null, head: text?.slice(0, 40) ?? null });
    ok.push(it);
  }
  await markRead(client, auth, ok);
  checks.push({ id: '8.inbox', question: 'the alerts arrive in the inbox, verify, and open with the circuit key', request: 'pullInbox + verifyPulled + openNoticeBody + markRead',
    response: opened, pass: opened.filter((o) => o.ok).length >= sent.length, note: `${opened.filter((o) => o.ok).length} opened of ${sent.length} sent` });
}

report('08-messages', checks, { from: auth.account, to, servers, burst }, { local: true });
