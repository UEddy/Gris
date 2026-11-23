#!/usr/bin/env bash
# Rehearses the full Gris deployment on a LOCAL fork of X Layer mainnet. Nothing reaches the real chain and
# no real key is used: Anvil's own unlocked test accounts sign, and BEM for the fees is borrowed on the fork
# by impersonating a holder (only possible locally).
# Local (WSL Ubuntu), from contracts/:   XLAYER_RPC=https://rpc.xlayer.tech ./script/fork-rehearsal.sh
# Leaves Anvil running on 127.0.0.1:8545 so the watcher can write to it (--dry-run). Stop it with: kill $(cat .anvil.pid)
set -euo pipefail
BIN="${FOUNDRY_BIN:-}"; forge="${BIN:+$BIN/}forge"; cast="${BIN:+$BIN/}cast"; anvil="${BIN:+$BIN/}anvil"
RPC_UPSTREAM="${XLAYER_RPC:-https://rpc.xlayer.tech}"
LOCAL=http://127.0.0.1:8545
BEM=0x60e62Efa9405d6873C5deaBD4E6CC91c25363952
BEM_HOLDER=0x571d447f4f24688ec35ccf07f1d6993655f6af15   # holds BEM on mainnet; impersonated on the fork only
# Fresh addresses with no code on mainnet ("gris" + 1 and + 2). Anvil's default test account 0 has contract code on
# X Layer, so it cannot receive the transistor tokens. These are impersonated on the fork; nobody holds their keys.
DEPLOYER=0x6772697300000000000000000000000000000001
WATCHER=0x6772697300000000000000000000000000000002

"$anvil" --fork-url "$RPC_UPSTREAM" --chain-id 196 --port 8545 --silent > .anvil.log 2>&1 &
echo $! > .anvil.pid
for _ in $(seq 60); do "$cast" chain-id --rpc-url $LOCAL >/dev/null 2>&1 && break; sleep 1; done
echo "fork running at block $("$cast" block-number --rpc-url $LOCAL)"

"$cast" rpc --rpc-url $LOCAL anvil_impersonateAccount $BEM_HOLDER >/dev/null
"$cast" rpc --rpc-url $LOCAL anvil_setBalance $BEM_HOLDER 0x56BC75E2D63100000 >/dev/null
"$cast" send --rpc-url $LOCAL --unlocked --from $BEM_HOLDER $BEM "transfer(address,uint256)" $DEPLOYER 100000000 >/dev/null
for a in $DEPLOYER $WATCHER; do "$cast" rpc --rpc-url $LOCAL anvil_impersonateAccount $a >/dev/null; "$cast" rpc --rpc-url $LOCAL anvil_setBalance $a 0x56BC75E2D63100000 >/dev/null; done
echo "deployer BEM on the fork: $("$cast" call --rpc-url $LOCAL $BEM "balanceOf(address)(uint256)" $DEPLOYER)"

# The same three stages, in the same order, that I run on mainnet (docs/mainnet-steps.md), each followed by its check.
export XLAYER_RPC=$LOCAL FOUNDRY_BIN="$BIN"
fs() { "$forge" script script/Deploy.s.sol --rpc-url $LOCAL --broadcast --unlocked --sender $DEPLOYER --slow -q "$@" >/dev/null; }
txof() { python3 -I -c 'import sys,json
d=json.load(open("broadcast/Deploy.s.sol/196/run-latest.json"))
print([r["transactionHash"] for t,r in zip(d["transactions"],d["receipts"]) if (t.get("function") or "").startswith(sys.argv[1])][-1])' "$1"; }
./script/check.sh balances $DEPLOYER
STAGE=processor fs
TX=$(txof createCPU); ./script/check.sh processor "$TX"
CIRCUITS=$(./script/check.sh processor "$TX" | awk '/circuits contract:/ {print $3}')
STAGE=circuit CIRCUITS=$CIRCUITS fs
TX=$(txof tapeout); ./script/check.sh circuit "$CIRCUITS" "$TX"
CIRCUIT_ID=$(./script/check.sh circuit "$CIRCUITS" "$TX" | awk '/verdict circuit id:/ {print $4}')
STAGE=scorecard CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID WATCHER=$WATCHER DEPLOY_LABEL=196-fork fs
SC=$(python3 -I -c "import json;print(json.load(open('deployments/196-fork.json'))['scorecard'])")
./script/check.sh scorecard "$SC"
echo "deployment written to deployments/196-fork.json"
