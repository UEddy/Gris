// Local fork of X Layer mainnet (chain 196) for the cutoff test. Nothing is ever sent to the real chain.
module.exports = {
  networks: {
    hardhat: {
      chainId: 196,
      hardfork: 'cancun',
      forking: { url: process.env.XLAYER_RPC || 'https://rpc.xlayer.tech', blockNumber: Number(process.env.FORK_BLOCK) || undefined },
      chains: { 196: { hardforkHistory: { byzantium: 0, constantinople: 0, petersburg: 0, istanbul: 0, muirGlacier: 0, berlin: 0, london: 0, arrowGlacier: 0, grayGlacier: 0, merge: 0, shanghai: 0, cancun: 0 } } },
    },
  },
};
