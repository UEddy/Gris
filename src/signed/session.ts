// The owner's signing session, held only in this page's memory.
// The owner's wallet signs one ScopedDelegation (at most 24 hours, only the scopes Gris asks for). The library makes a
// fresh session key for it. That private key lives inside this closure: it is never put in storage, never sent to
// any server, never logged, and is dropped on end(). toJSON() gives only the public parts.
import { authorizeSession, sessionAuth } from '@taperelay/client/src/session.mjs';
import { requireSigned } from './flag.ts';
import type { Auth, Wallet } from './types.ts';

/** The scopes each feature needs. Nothing asks for release (delete), and sessions cannot hold it anyway. */
export const SCOPES = {
  listing: ['objects'],
  repair: ['objects'],
  subscribe: ['send'],
} as const;

export type OwnerSession = {
  readonly account: string;
  readonly scopes: string[];
  readonly expires: number;
  auth(): Auth;
  end(): void;
  toJSON(): { account: string; sessionKey: string; scopes: string[]; expires: number };
};

export async function startOwnerSession(opts: {
  wallet: Wallet; account: string; servers: string[]; scopes: readonly string[]; now: number; seconds?: number; enabled?: boolean;
}): Promise<OwnerSession> {
  requireSigned('Signing in with my wallet', opts.enabled);
  const seconds = Math.min(opts.seconds ?? 3600, 86400);   // one hour is enough for a check and a repair
  let session: any = await authorizeSession({ wallet: opts.wallet, account: opts.account, servers: [...opts.servers], now: opts.now, seconds, scopes: [...opts.scopes] });
  let auth: Auth | null = sessionAuth(session);
  const pub = { account: session.account as string, sessionKey: session.sessionKey as string, scopes: [...session.scopes] as string[], expires: session.expires as number };
  return {
    account: pub.account,
    scopes: pub.scopes,
    expires: pub.expires,
    auth() {
      if (!auth) throw Object.assign(new Error('The signing session has ended. Sign again to continue.'), { code: 'session-ended' });
      return auth;
    },
    end() {
      if (session?.privateKey instanceof Uint8Array) session.privateKey.fill(0);
      session = null;
      auth = null;
    },
    toJSON: () => ({ ...pub }),
  };
}

/**
 * Refuses before anything is signed or sent when the wallet's account does not hold the circuit. Nodes and the
 * watcher only accept sessions signed by the circuit's current holder, so anything else would look sent but be ignored.
 */
export function assertHolder(circuit: string, holder: string | null, signer: string): void {
  const name = circuit.replace(/\.tape$/, '');
  if (!holder) throw Object.assign(new Error(`Could not read who holds ${name} on X Layer. Nothing was signed or sent; try again.`), { code: 'holder-unknown' });
  if (holder.toLowerCase() !== signer.toLowerCase()) {
    throw Object.assign(new Error(`The wallet account ${signer} does not hold ${name}; ${holder} does. Switch your wallet to that account and try again. Nothing was signed or sent.`), { code: 'not-holder' });
  }
}
