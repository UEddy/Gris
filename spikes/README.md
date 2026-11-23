# Gris spikes (Phase 1)

Small, separate TypeScript scripts that check each assumption in the Gris spec on X Layer mainnet before I write product code.
Results and what they change in the spec are in [FINDINGS.md](FINDINGS.md).

- `npm run keyless` runs everything that needs no key: items 1, 2, 6, 7, 9 and 10.
- `npm run 03` and `npm run 08` need my own developer key in `spikes/.env`, which git ignores. They never print it.
- Nothing here sends a transaction or creates a wallet or key.

## Phase 1b

Three more read-only checks, in `1b/`: the registry's forced cutoff (`npm run 1b:01`, about 30 minutes because it reads every log in 100-block windows), keyless share-link coverage (`npm run 1b:02`) and an on-chain census (`npm run 1b:03`).
