// Owner actions in the dashboard. Repair is wired to the same RecordSource / repairReplicas path the engine
// defines, but it is switched off until my keyed Phase 1 tests (release, repair, record listing) are done.
// When it turns on, the owner signs in this page with a session key; nothing signed leaves the browser.
export const OWNER_ACTIONS_ENABLED = false;

export async function repairMissing(): Promise<never> {
  throw Object.assign(new Error('Repair turns on when signed checks are switched on.'), { code: 'not-enabled' });
}
