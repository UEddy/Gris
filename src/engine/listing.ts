// Input 3: the owner's signed listing. Which objects are RECORDED under the circuit on each node can only be
// read with the owner's signature ("objects" scope). Gris never holds that key: the signed source runs in the
// owner's browser or in the owner's own CI. This file defines the interface the engine uses, plus two
// implementations: one that wraps the official checkReplicas (given an auth object the caller built), and a
// fixed one for tests. The keyed Phase 1 checks (items 3 to 5) will confirm the real behaviour later.
import { checkReplicas } from '@tapestore/client';
import type { Server } from './types.ts';

export type RecordAnswer = { ok: true; recorded: Set<string> } | { ok: false; code: string };

export interface RecordSource {
  /** For each server, which of these objects are recorded under the circuit. */
  recordedOn(servers: Server[], objects: string[]): Promise<Record<Server, RecordAnswer>>;
}

/** Wraps @tapestore/client checkReplicas. `client` must come from createStoreClient(); `auth` is built by the caller. */
export function signedRecordSource(client: unknown, auth: unknown): RecordSource {
  return {
    async recordedOn(servers, objects) {
      const report = await checkReplicas(client, servers, auth, objects);
      const out: Record<Server, RecordAnswer> = {};
      for (const s of servers) {
        const r = report[s];
        if (!r || r.missing === null) out[s] = { ok: false, code: String(r?.code ?? 'not-checked') };
        else { const miss = new Set<string>(r.missing); out[s] = { ok: true, recorded: new Set(objects.filter((o) => !miss.has(o))) }; }
      }
      return out;
    },
  };
}

/** A fixed answer, for tests and for replaying a saved listing. */
export function fixedRecordSource(recorded: Record<Server, string[] | { code: string }>): RecordSource {
  return {
    async recordedOn(servers, objects) {
      const out: Record<Server, RecordAnswer> = {};
      for (const s of servers) {
        const r = recorded[s];
        if (!r) out[s] = { ok: false, code: 'not-listed' };
        else if (!Array.isArray(r)) out[s] = { ok: false, code: r.code };
        else out[s] = { ok: true, recorded: new Set(objects.filter((o) => r.includes(o))) };
      }
      return out;
    },
  };
}
