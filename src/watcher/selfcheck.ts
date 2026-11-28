// The watcher watching itself, so I hear about problems on Telegram before they cost me days of records:
//  - an epoch whose write fails (once per epoch, not every minute it retries);
//  - missed epochs (the gap alert in main.ts, sent when the watcher runs again);
//  - the watcher's gas balance dropping below a floor (0.002 OKB by default), once until it is topped up;
//  - any relay degraded or down (diffAlerts in alerts.ts: when it happens and when it recovers);
//  - a daily summary at 09:00 Lagos time: epochs written, gaps, balance, and where the 7-day window stands.
// A watcher that is not running cannot alert. That case is covered by systemd restarting it, by /health, and by
// the daily summary not arriving.

export const LAGOS = 'Africa/Lagos';
export const LOW_BALANCE_OKB = 0.002;
export const WINDOW_DAYS = 7;

/** True for a write that reached the chain: "ok" on the fork, "success" on mainnet. */
export const writeOk = (status: string) => status === 'ok' || status === 'success' || status === 'already recorded';

/** A local "YYYY-MM-DD" and "HH:MM" for a time zone. */
export function localParts(now: Date, timeZone = LAGOS): { day: string; time: string } {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

/** The daily summary is due once per local day, at or after `at` (HH:MM, Lagos time by default). */
export function summaryDue(now: Date, lastSummaryDay: string | null, at = '09:00', timeZone = LAGOS): string | null {
  const { day, time } = localParts(now, timeZone);
  return time >= at && lastSummaryDay !== day ? day : null;
}

/** Whether to send a low-balance alert now, and the flag to keep (so it is sent once per dip below the floor). */
export function lowBalance(balanceWei: bigint, floorOkb: number, alreadyAlerted: boolean): { send: boolean; alerted: boolean } {
  const floor = BigInt(Math.round(floorOkb * 1e9)) * 10n ** 9n;
  if (balanceWei < floor) return { send: !alreadyAlerted, alerted: true };
  return { send: false, alerted: false };
}

export const okb = (wei: bigint) => (Number(wei / 10n ** 12n) / 1e6).toFixed(6);

export type SummaryInput = {
  now: Date; batches: number; lastEpoch: number; firstEpoch: number | null; firstWriteAt: string | null;
  epochSeconds: number; balanceWei: bigint | null; verdicts: Record<string, string>;
};

/** The daily summary, in plain words. */
export function summaryText(s: SummaryInput): string {
  const span = s.firstEpoch === null ? 0 : s.lastEpoch - s.firstEpoch + 1;
  const gaps = Math.max(0, span - s.batches);
  const lines = [`Daily summary, ${localParts(s.now).day}.`];
  lines.push(`Epochs written: ${s.batches}${s.firstEpoch === null ? '' : ` of ${span} since the first record`}. Gaps: ${gaps}.`);
  lines.push(`Watcher balance: ${s.balanceWei === null ? 'could not be read' : `${okb(s.balanceWei)} OKB`}.`);
  if (s.firstWriteAt) {
    const start = Date.parse(s.firstWriteAt);
    const done = start + WINDOW_DAYS * 86400_000;
    const left = (done - s.now.getTime()) / 86400_000;
    lines.push(left > 0
      ? `7-day window: day ${Math.min(WINDOW_DAYS, Math.floor((s.now.getTime() - start) / 86400_000) + 1)} of ${WINDOW_DAYS}, ${left.toFixed(1)} days left (complete ${new Date(done).toISOString().slice(0, 16).replace('T', ' ')} UTC).`
      : `7-day window: complete since ${new Date(done).toISOString().slice(0, 10)}.`);
  } else lines.push('7-day window: not started (no record written yet).');
  const bad = Object.entries(s.verdicts).filter(([, v]) => v !== 'healthy');
  lines.push(bad.length ? `Relays not healthy: ${bad.map(([h, v]) => `${h.split('.')[0]} ${v}`).join(', ')}.` : 'All relays healthy.');
  return lines.join('\n');
}
