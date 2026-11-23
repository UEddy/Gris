#!/usr/bin/env bash
# Phase 4 (local fork only, nothing reaches mainnet): exact cost of the two ways to deploy Gris.
#  A) tape out on an existing OKB-priced processor (#404 "MY 1234"), sender holds OKB only, no BEM;
#  B) create Gris's own processor (BEM fees), as in the Phase 3 rehearsal.
# Then sums gas and value from Foundry's broadcast receipts. Run from contracts/.
set -euo pipefail
BIN="${FOUNDRY_BIN:-}"; forge="${BIN:+$BIN/}forge"; cast="${BIN:+$BIN/}cast"; anvil="${BIN:+$BIN/}anvil"
LOCAL=http://127.0.0.1:8545
"$anvil" --fork-url "${XLAYER_RPC:-https://rpc.xlayer.tech}" --chain-id 196 --port 8545 --silent > .anvil.log 2>&1 & echo $! > .anvil.pid
for _ in $(seq 60); do "$cast" chain-id --rpc-url $LOCAL >/dev/null 2>&1 && break; sleep 1; done
WATCHER=0x6772697300000000000000000000000000000002
A=0x6772697300000000000000000000000000000011   # holds 0.05 OKB on the fork, and no BEM
B=0x6772697300000000000000000000000000000012
BEM=0x60e62Efa9405d6873C5deaBD4E6CC91c25363952
for x in $A $B; do "$cast" rpc --rpc-url $LOCAL anvil_impersonateAccount $x >/dev/null; done
"$cast" rpc --rpc-url $LOCAL anvil_setBalance $A 0xB1A2BC2EC50000 >/dev/null     # 0.05 OKB
"$cast" rpc --rpc-url $LOCAL anvil_setBalance $B 0xB1A2BC2EC50000 >/dev/null
"$cast" rpc --rpc-url $LOCAL anvil_impersonateAccount 0x571d447f4f24688ec35ccf07f1d6993655f6af15 >/dev/null
"$cast" rpc --rpc-url $LOCAL anvil_setBalance 0x571d447f4f24688ec35ccf07f1d6993655f6af15 0x56BC75E2D63100000 >/dev/null
"$cast" send --rpc-url $LOCAL --unlocked --from 0x571d447f4f24688ec35ccf07f1d6993655f6af15 $BEM "transfer(address,uint256)" $B 12000000 >/dev/null   # exactly 0.12 BEM
echo "A: OKB $("$cast" balance $A --rpc-url $LOCAL --ether), BEM $("$cast" call $BEM 'balanceOf(address)(uint256)' $A --rpc-url $LOCAL)"
echo "B: OKB $("$cast" balance $B --rpc-url $LOCAL --ether), BEM $("$cast" call $BEM 'balanceOf(address)(uint256)' $B --rpc-url $LOCAL)"
CIRCUITS=0x2c078e46aa9ff9dc01aa2b8d0a53f06206654608 WATCHER=$WATCHER DEPLOY_LABEL=196-fork-existing "$forge" script script/Deploy.s.sol --rpc-url $LOCAL --broadcast --unlocked --sender $A --slow -q
cp broadcast/Deploy.s.sol/196/run-latest.json /tmp/gris-run-A.json
WATCHER=$WATCHER DEPLOY_LABEL=196-fork-own "$forge" script script/Deploy.s.sol --rpc-url $LOCAL --broadcast --unlocked --sender $B --slow -q
cp broadcast/Deploy.s.sol/196/run-latest.json /tmp/gris-run-B.json
echo "A after: OKB $("$cast" balance $A --rpc-url $LOCAL --ether), BEM $("$cast" call $BEM 'balanceOf(address)(uint256)' $A --rpc-url $LOCAL)"
echo "B after: OKB $("$cast" balance $B --rpc-url $LOCAL --ether), BEM $("$cast" call $BEM 'balanceOf(address)(uint256)' $B --rpc-url $LOCAL)"
kill $(cat .anvil.pid)
