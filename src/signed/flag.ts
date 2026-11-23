// The one switch for every signed feature: owner listing, "Subscribe with my signature", one-click repair, and alerts
// sent as TapeRelay circuit messages from Gris's circuit. It stays false until my keyed spikes 3 to 8 confirm how the
// real nodes behave. While it is false the dashboard shows these features as disabled previews, the watcher sends no
// circuit messages, and the bundler drops the signed code from the dashboard entirely.
//
// Every signed function takes `enabled` as an option that defaults to this flag, so the tests can run the features
// against mock nodes without turning them on anywhere else.
export const SIGNED_FEATURES = false;

export class NotEnabled extends Error {
  code = 'not-enabled';
  constructor(what: string) { super(`${what} turns on when signed checks are switched on.`); }
}

export function requireSigned(what: string, enabled: boolean = SIGNED_FEATURES): void {
  if (!enabled) throw new NotEnabled(what);
}
