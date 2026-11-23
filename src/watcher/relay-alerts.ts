// Alerts as TapeRelay circuit messages from Gris's circuit, to every owner who subscribed with their signature.
// Off unless SIGNED_FEATURES is true AND the watcher's env file has all three of:
//   TAPERELAY_KEY       Gris's own developer key (trk1_...), made in the TapeRelay console by the holder of Gris's
//                       circuit, with the "send" and "inbox" scopes only. It lives only in /etc/gris/watcher.env.
//   GRIS_CIRCUIT        Gris's circuit name, for example 1.2.900
//   GRIS_BOX_SECRET     the secret half of the encryption key published in Gris's discovery file (64 hex)
// None of these is ever logged; errors name the variable, never its value.
import { createClient } from '@taperelay/client';
import { developerKeyAuth, serversOfKey } from '@taperelay/client/src/devkey.mjs';
import { publicKeyOf } from '@taperelay/client/src/sealedbox.mjs';
import { SIGNED_FEATURES } from '../signed/flag.ts';
import { readSubscriptions, sendAlert, type Subscription } from '../signed/messages.ts';
import { holderReader, recipientKeyOf } from '../signed/identity.ts';
import type { Auth, BoxKeyPair, RelayClient } from '../signed/types.ts';
import type { Rpc } from '../engine/chain.ts';
import type { Alert, AlertSink } from './alerts.ts';

/** Which subscribers an alert concerns. Copy alerts go to owners of that file; node and cutoff alerts to everyone. */
export function routeAlert(a: Alert, subs: Subscription[]): Subscription[] {
  if (a.kind === 'copies') return subs.filter((s) => s.files.some((f) => a.text.startsWith(`${f.label} `) || a.text.includes(f.root)));
  if (a.kind === 'verdict' || a.kind.startsWith('cutoff')) return subs;
  return [];   // gap and mismatch alerts are about the watcher itself: they stay in my own log and Telegram
}

export type RelayDeps = {
  client: RelayClient; servers: string[]; auth: Auth; gris: string; keyPair: BoxKeyPair;
  holderOf: (account: string) => Promise<string | null>; recipientKeyOf: (account: string) => Promise<Uint8Array>;
  link: string; now: () => number; log: (line: string) => void;
};

/** The sink itself, with everything injected so it is tested against the mock nodes. */
export function relaySink(d: RelayDeps, opts: { enabled?: boolean } = {}): AlertSink & { refresh(): Promise<number> } {
  const enabled = opts.enabled ?? SIGNED_FEATURES;
  let subs: Subscription[] = [];
  let cursors: Record<string, string | null> = {};
  const sink = (async (a: Alert) => {
    if (!enabled) return;
    for (const s of routeAlert(a, subs)) {
      try {
        const recipientKey = await d.recipientKeyOf(s.owner);
        const file = s.files.find((f) => a.text.startsWith(`${f.label} `))?.label ?? '';
        await sendAlert({ client: d.client, servers: d.servers, auth: d.auth, gris: d.gris, owner: s.owner, alert: { text: a.text, file, node: '', deleteFrom: null, link: d.link }, seal: { recipientKey, ownKey: d.keyPair }, now: d.now(), enabled });
        d.log(`circuit message sent to ${s.owner}`);
      } catch (e) { d.log(`circuit message to ${s.owner} failed: ${(e as { code?: string }).code ?? 'error'}`); }
    }
  }) as AlertSink & { refresh(): Promise<number> };
  sink.refresh = async () => {
    if (!enabled) return 0;
    const r = await readSubscriptions({ client: d.client, servers: d.servers, auth: d.auth, self: d.gris, keyPair: d.keyPair, holderOf: d.holderOf, cursors, enabled });
    // Pulls are incremental; keep owners from earlier pulls unless a newer message replaced them.
    const byOwner = new Map(subs.map((s) => [s.owner, s]));
    for (const s of r.subscribers) byOwner.set(s.owner, s);
    subs = [...byOwner.values()];
    cursors = r.cursors;
    return subs.length;
  };
  return sink;
}

/** Builds the sink from the env file, or returns null (flag off, or a variable missing). */
export function relaySinkFromEnv(env: NodeJS.ProcessEnv, rpc: Rpc, log: (line: string) => void): ReturnType<typeof relaySink> | null {
  if (!SIGNED_FEATURES) return null;
  const missing = ['TAPERELAY_KEY', 'GRIS_CIRCUIT', 'GRIS_BOX_SECRET'].filter((k) => !env[k]);
  if (missing.length) { log(`circuit-message alerts are off: ${missing.join(', ')} not set`); return null; }
  if (!/^[0-9a-f]{64}$/.test(env.GRIS_BOX_SECRET!)) { log('circuit-message alerts are off: GRIS_BOX_SECRET is not 64 hex characters'); return null; }
  const secretKey = Uint8Array.from(Buffer.from(env.GRIS_BOX_SECRET!, 'hex'));
  return relaySink({
    client: createClient(), servers: serversOfKey(env.TAPERELAY_KEY), auth: developerKeyAuth(env.TAPERELAY_KEY), gris: env.GRIS_CIRCUIT!,
    keyPair: { secretKey, publicKey: publicKeyOf(secretKey) }, holderOf: holderReader(rpc), recipientKeyOf: (a) => recipientKeyOf(rpc, a),
    link: env.GRIS_DASHBOARD_URL ?? '', now: () => Math.floor(Date.now() / 1000), log,
  });
}
