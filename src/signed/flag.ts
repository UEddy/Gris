// The one switch for every signed feature: owner listing, "Subscribe with my signature", one-click repair, and alerts
// sent as TapeRelay circuit messages from Gris's circuit. Switched on after my keyed spikes 3 to 8 passed on mainnet
// on Nov 25 (spikes/FINDINGS.md). Set it to false to go back to disabled previews: the bundler then drops the signed
// code from the dashboard, and the watcher sends no circuit messages.
//
// Every signed function takes `enabled` as an option that defaults to this flag, so the tests can run the features
// against mock nodes without turning them on anywhere else.
export const SIGNED_FEATURES = true;

export class NotEnabled extends Error {
  code = 'not-enabled';
  constructor(what: string) { super(`${what} turns on when signed checks are switched on.`); }
}

export function requireSigned(what: string, enabled: boolean = SIGNED_FEATURES): void {
  if (!enabled) throw new NotEnabled(what);
}
