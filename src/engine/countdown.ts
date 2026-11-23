// Deletion countdowns, from the retention rules in the developer guide (section 0 and section 7) and each node's
// /v1/info `retention`. All times are Unix seconds. Every function is pure, so each rule has its own unit test.
import type { Retention } from './types.ts';

const DAY = 86400;
/** The recycle bin for objects released with a developer key (guide section 7). */
export const RECYCLE_BIN_DAYS = 7;

export type Countdown = {
  rule: 'package-expiry' | 'over-quota-removal' | 'expiry-over-quota-removal' | 'unrecorded-deletion' | 'recycle-bin-end' | 'container-invalid-removal';
  at: number;                 // when the rule fires
  bytesDeletedBy: number | null; // when the bytes can be gone (records removed, then the last-reference rule)
  estimated: boolean;         // true when the start time is my lower bound, not a known fact
  text: string;
};

export const daysLeft = (at: number, now: number) => Math.ceil((at - now) / DAY);
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

/** A package ends: total space falls back to the free amount. */
export function packageExpiry(nextExpiry: number, now: number): Countdown | null {
  if (!nextExpiry) return null;
  return { rule: 'package-expiry', at: nextExpiry, bytesDeletedBy: null, estimated: false,
    text: nextExpiry <= now ? `package expired on ${day(nextExpiry)}` : `package expires on ${day(nextExpiry)} (${daysLeft(nextExpiry, now)} days)` };
}

/**
 * Over quota now: 90 days after the circuit went over, records are removed from the most recent, then the
 * bytes go after the last-reference rule. `overSince` is when I first saw it over quota; when unknown I use `now`
 * and mark it estimated (the real start may be earlier, so the real deadline may be sooner).
 */
export function overQuota(used: number, total: number, now: number, r: Retention, overSince?: number): Countdown | null {
  if (!(used > total)) return null;
  const start = overSince ?? now;
  const at = start + r.afterOverQuotaDays * DAY;
  return { rule: 'over-quota-removal', at, bytesDeletedBy: at + r.afterLastReferenceDays * DAY, estimated: overSince === undefined,
    text: `over quota by ${used - total} bytes: newest records are removed from ${day(at)}${overSince === undefined ? ' at the latest' : ''}` };
}

/** Will be over quota when the package expires (usage above the free amount): the 90-day clock starts at expiry. */
export function expiryOverQuota(used: number, free: number, nextExpiry: number, r: Retention): Countdown | null {
  if (!nextExpiry || !(used > free)) return null;
  const at = nextExpiry + r.afterOverQuotaDays * DAY;
  return { rule: 'expiry-over-quota-removal', at, bytesDeletedBy: at + r.afterLastReferenceDays * DAY, estimated: false,
    text: `when the package expires on ${day(nextExpiry)}, usage is above the free ${free} bytes: newest records are removed from ${day(at)}` };
}

/**
 * Bytes present but no longer recorded under any circuit. Released with a developer key: 7 days in the recycle bin
 * (restorable), then the last-reference rule. Released by the wallet: no recycle bin. When the release time is
 * unknown, `firstSeen` (when Gris first saw it unrecorded) gives a lower bound, marked estimated.
 */
export function unrecorded(r: Retention, o: { releasedAt?: number; by?: 'developer-key' | 'wallet'; firstSeen: number }): Countdown[] {
  const start = o.releasedAt ?? o.firstSeen;
  const estimated = o.releasedAt === undefined;
  const out: Countdown[] = [];
  let lastRef = start;
  if (o.by === 'developer-key') {
    lastRef = start + RECYCLE_BIN_DAYS * DAY;
    out.push({ rule: 'recycle-bin-end', at: lastRef, bytesDeletedBy: null, estimated, text: `can be restored from the recycle bin until ${day(lastRef)}` });
  }
  const at = lastRef + r.afterLastReferenceDays * DAY;
  out.push({ rule: 'unrecorded-deletion', at, bytesDeletedBy: at, estimated, text: `not recorded under any circuit: the bytes can be deleted from ${day(at)}${estimated ? ' (or sooner)' : ''}` });
  return out;
}

/** The circuit's container is not valid (not opened, banned and so on): all records go after 90 days. */
export function containerInvalid(since: number, r: Retention, estimated = false): Countdown {
  const at = since + r.afterNotOkDays * DAY;
  return { rule: 'container-invalid-removal', at, bytesDeletedBy: at + r.afterLastReferenceDays * DAY, estimated, text: `container not valid: all records are removed on ${day(at)}` };
}

/** Earliest first. */
export const soonest = (list: Array<Countdown | null>) => list.filter((x): x is Countdown => x !== null).sort((a, b) => a.at - b.at);

/** The retention block from /v1/info, checked; the guide's official values when a node omits it. */
export function retentionOf(info: any): Retention {
  const d = { afterLastReferenceDays: 30, afterNotOkDays: 90, afterOverQuotaDays: 90, inboxDays: 30, uploadDays: 30 };
  const r = info?.retention ?? {};
  const pick = (k: keyof Retention) => (Number.isFinite(r[k]) && r[k] >= 0 ? Number(r[k]) : d[k]);
  return { afterLastReferenceDays: pick('afterLastReferenceDays'), afterNotOkDays: pick('afterNotOkDays'), afterOverQuotaDays: pick('afterOverQuotaDays'), inboxDays: pick('inboxDays'), uploadDays: pick('uploadDays') };
}
