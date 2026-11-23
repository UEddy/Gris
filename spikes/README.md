# Gris spikes (Phase 1)

Small, separate TypeScript scripts that check each assumption in the Gris spec on X Layer mainnet before I write product code.
Results and what they change in the spec are in [FINDINGS.md](FINDINGS.md).

- `npm run keyless` runs everything that needs no key: items 1, 2, 6, 7, 9 and 10.
- `npm run 03` and `npm run 08` need my own developer key in `spikes/.env`, which git ignores. They never print it.
- Nothing here sends a transaction or creates a wallet or key.
- Spikes 3 to 8 run behind a guard (`src/guard.ts`). They only touch their own throwaway test files, never an object the watcher grades (the hashes come from `config/targets.json`). They only start between minute 05 and 40 of the hour (UTC), so they never overlap a live epoch. Spike 8 only messages its own circuit. `npm run guard` shows what the guard sees.

## Phase 1b

Three more read-only checks, in `1b/`: the registry's forced cutoff (`npm run 1b:01`, about 30 minutes because it reads every log in 100-block windows), keyless share-link coverage (`npm run 1b:02`) and an on-chain census (`npm run 1b:03`).
