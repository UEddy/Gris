# Cutoff test on a local fork

I run the TapeRelay registry's forced cutoff on a local copy of X Layer mainnet (Hardhat's in-process network, forked from the public RPC). Nothing reaches the real chain and nothing is spent. Hardhat lets the test act as the arbiter Safe without its keys, which only works on a local fork.

Local (WSL Ubuntu), from `spikes/fork`:

```bash
npm ci --ignore-scripts
npm run fork
```

The result is saved to `spikes/results/2-fork-cutoff.json`.
