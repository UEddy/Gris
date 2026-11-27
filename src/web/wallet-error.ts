// What the dashboard says when a wallet request fails. Only an EIP-1193 4001 ("user rejected the request") counts as
// a rejection. Anything else, a dropped connection, a popup that closed or timed out, an internal wallet error, is
// shown as a cancelled or timed-out request: on a weak connection some wallets fail with "User denied request
// signature" without the user doing anything, and the fix is simply to click again.
export const CANCELLED = 'The wallet request was cancelled or timed out. Click again.';
export const REJECTED = 'Your wallet reports that you rejected the request. Nothing was signed. If you did not, click again.';

function codeOf(e: unknown, depth = 0): number | null {
  if (!e || typeof e !== 'object' || depth > 5) return null;
  const x = e as { code?: unknown; cause?: unknown; error?: unknown; data?: { originalError?: unknown } };
  if (typeof x.code === 'number') return x.code;
  return codeOf(x.cause, depth + 1) ?? codeOf(x.error, depth + 1) ?? codeOf(x.data?.originalError, depth + 1);
}

export function walletMessage(e: unknown): string {
  return codeOf(e) === 4001 ? REJECTED : CANCELLED;
}

/** Wraps an EIP-1193 provider so any failed request throws an Error whose message is walletMessage(). */
export function friendlyProvider<T extends { request(a: { method: string; params?: unknown[] }): Promise<any> }>(eth: T): T {
  return {
    ...eth,
    request: (a: { method: string; params?: unknown[] }) => eth.request(a).catch((err: unknown) => {
      throw Object.assign(new Error(walletMessage(err)), { code: codeOf(err) === 4001 ? 'wallet-rejected' : 'wallet-cancelled', cause: err });
    }),
  } as T;
}
