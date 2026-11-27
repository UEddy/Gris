#!/usr/bin/env bash
# Read-only checks for each mainnet step. Needs no key and sends nothing: only receipts, eth_call and balances.
# Local (WSL Ubuntu), from contracts/:
#   ./script/check.sh balances  <my address>                 before step 2: BEM and OKB on my address
#   ./script/check.sh txs                                    the transactions of my last forge broadcast (function, hash)
#   ./script/check.sh processor <tx hash>                    after step 2: the new processor's addresses
#   ./script/check.sh circuit   <circuits> <tx hash>         after step 3: the circuit id and its shape
#   ./script/check.sh scorecard <scorecard>                  after step 4: what the scorecard points at
#   ./script/check.sh watcher   <scorecard>                  after step 5: the watcher's balance and latest records
#   ./script/check.sh deweb     <circuits> <id>              after the DeWEB steps: container open, every file on chain matches dist/
#   ./script/check.sh mirror    <circuits> <id> <mirror url>   after a Vercel deploy: every file the mirror serves matches the copy on chain
# XLAYER_RPC overrides the RPC (default https://rpc.xlayer.tech). FOUNDRY_BIN points at a folder holding cast.
# Every chain read is tried twice (30 s each, 3 s apart). If both fail, the check says "RPC error, retry" instead of
# STOP, and the script ends with exit code 3: a slow RPC is never reported as a failed step.
# Exit codes: 0 all ok, 1 a real STOP, 3 some checks could not be made (run again).
set -euo pipefail
cast="${FOUNDRY_BIN:+$FOUNDRY_BIN/}cast"
RPC="${XLAYER_RPC:-https://rpc.xlayer.tech}"
BEM=0x60e62Efa9405d6873C5deaBD4E6CC91c25363952
FACTORY=0x1f09DAeFA827f02CBb40967cc91b259763760761
CPU_CREATED=0x2e8868f18a1eaf0222b5b09484fdf12163e9741393f8457cd79d2ae42b2d2290     # factory: (circuits, transistors, owner)
TAPED_OUT=0xc11215e417669c143c8a07aeb778034c0a0a85ebdf305d64a629b19a7a9ce031       # circuits: (id, owner)
NODES="relay1:1 relay2:6 relay3:7 relay4:8 relay5:9"

ERRF=$(mktemp); trap 'rm -f "$ERRF"' EXIT
FAILED=0; RPCERR=0
# One chain read: cast with a 30 s limit, one retry. On a second failure it prints nothing and marks an RPC error.
c() {
  local out t
  for t in 1 2; do
    if out=$(timeout 30 "$cast" "$@" 2>/dev/null); then printf '%s\n' "$out"; return 0; fi
    [ $t = 1 ] && sleep 3
  done
  echo 1 > "$ERRF"; return 0
}
rpc_failed() { [ -s "$ERRF" ]; }
ok()   { : > "$ERRF"; echo "  ok    $*"; }
bad()  {
  if rpc_failed; then echo "  RPC   RPC error, retry: the chain did not answer this check (tried twice). This is not a STOP."; RPCERR=1; : > "$ERRF"
  else echo "  STOP  $*"; FAILED=1; fi
}
# Ends a check early: a real STOP exits 1, an RPC error exits 3.
stop_here() { if [ $RPCERR = 1 ]; then echo "The RPC did not answer. Run the same command again."; exit 3; fi; exit 1; }
addr_of_topic() { echo "0x${1: -40}"; }
lower() { tr '[:upper:]' '[:lower:]'; }

chain=$(c chain-id --rpc-url "$RPC")
if [ -z "$chain" ]; then echo "  RPC   $RPC did not answer (tried twice). RPC error, retry."; exit 3; fi
[ "$chain" = 196 ] || { echo "RPC is not X Layer mainnet (chain 196)"; exit 1; }

receipt_or_die() {
  local tx=$1 status
  status=$(c receipt --rpc-url "$RPC" "$tx" status)
  if [ -z "$status" ] && rpc_failed; then echo "  RPC   could not read the receipt of $tx. RPC error, retry (this is not a STOP)."; exit 3; fi
  case "$status" in
    1*|true) ok "transaction $tx succeeded" ;;
    *) echo "  STOP  transaction $tx did not succeed (status: ${status:-not found}). Do not go on."; exit 1 ;;
  esac
}

# The topics of every log in a receipt whose first topic is $2 and whose address is $3 (lowercase), one log per line.
logs_with() {
  c receipt --rpc-url "$RPC" "$1" logs --json \
    | python3 -I -c 'import sys,json
t,a=sys.argv[1].lower(),sys.argv[2].lower()
for l in json.load(sys.stdin):
    if l["topics"][0].lower()==t and (a=="" or l["address"].lower()==a): print(" ".join(l["topics"][1:]))' "$2" "${3:-}"
}

case "${1:-}" in
  txs)
    f=broadcast/Deploy.s.sol/$chain/run-latest.json
    python3 -I -c 'import sys,json
d=json.load(open(sys.argv[1]))
for t,r in zip(d["transactions"],d["receipts"]):
    fn=t.get("function") or "create GrisScorecard"
    print("  %-55s %s  status %d" % (fn, r["transactionHash"], int(r["status"],16)))' "$f"
    ;;
  balances)
    me=$2
    bem=$(c call --rpc-url "$RPC" $BEM "balanceOf(address)(uint256)" "$me" | awk '{print $1}')
    okb=$(c balance --rpc-url "$RPC" "$me")
    echo "BEM: $(python3 -I -c "print(f'{${bem:-0}/1e8:.8f}')")   OKB: $([ -n "$okb" ] && "$cast" from-wei "$okb" || echo '?')"
    [ "$bem" -ge 12000000 ] && ok "at least 0.12 BEM (0.1 processor fee + 2 x 0.01 mint fee)" || bad "need at least 0.12 BEM"
    python3 -I -c "import sys; sys.exit(0 if $okb >= 10**16 else 1)" && ok "at least 0.01 OKB (0.0013 tapeout fee + gas + 0.005 for the watcher)" || bad "need at least 0.01 OKB"
    ;;
  processor)
    tx=$2; receipt_or_die "$tx"
    from=$(c tx --rpc-url "$RPC" "$tx" from | lower)
    line=$(logs_with "$tx" $CPU_CREATED $(echo $FACTORY | lower) | head -1)
    [ -n "$line" ] || { bad "no processor-created event from the TapeOut factory in this transaction"; stop_here; }
    set -- $line
    circuits=$(addr_of_topic "$1"); transistors=$(addr_of_topic "$2"); owner=$(addr_of_topic "$3")
    echo "  circuits contract:    $circuits      <- CIRCUITS for steps 3 and 4"
    echo "  transistors contract: $transistors"
    [ "$owner" = "$from" ] && ok "owner is the sender ($from)" || bad "owner $owner is not the sender $from"
    t=$(c call --rpc-url "$RPC" "$circuits" "transistors()(address)" | lower)
    [ "$t" = "$transistors" ] && ok "circuits contract points at its transistors contract" || bad "circuits.transistors() is $t"
    name=$(c call --rpc-url "$RPC" "$circuits" "name()(string)")
    sym=$(c call --rpc-url "$RPC" "$circuits" "symbol()(string)")
    [ "$name $sym" = '"Gris" "GRIS"' ] && ok "processor name Gris, symbol GRIS" || bad "name/symbol are $name $sym"
    n=$(c call --rpc-url "$RPC" $FACTORY "cpuCount()(uint256)" | awk '{print $1}'); idx=""
    for i in $(seq $((n - 1)) -1 $((n > 30 ? n - 30 : 0))); do
      a=$(c call --rpc-url "$RPC" $FACTORY "cpus(uint256)(address)" "$i" | lower)
      [ "$a" = "$circuits" ] && { idx=$i; break; }
    done
    [ -n "$idx" ] && echo "  processor index:      $idx      <- Gris's circuit name is <CIRCUIT_ID>.2.$idx (CIRCUIT_ID from step 3)" || echo "  processor index: not found in the last 30 processors"
    ;;
  circuit)
    circuits=$2 tx=$3; receipt_or_die "$tx"
    line=$(logs_with "$tx" $TAPED_OUT "$(echo "$circuits" | lower)" | head -1)
    [ -n "$line" ] || { bad "no tapeout event from $circuits in this transaction"; stop_here; }
    set -- $line
    id=$("$cast" to-dec "$1")
    echo "  verdict circuit id:   $id      <- CIRCUIT_ID for step 4"
    info=$(c call --rpc-url "$RPC" "$circuits" "circuitInfo(uint256)(uint32,uint32,uint32,uint32)" "$id" | tr '\n' ' ')
    echo "  circuitInfo (in, out, state, gates): $info"
    [ "$(echo $info)" = "5 3 2 27" ] && ok "shape matches the Gris verdict circuit (5 in, 3 out, 2 state bits, 25 NAND + 2 LATCH)" || bad "shape is not 5 3 2 27"
    # All five checks pass from a clean state: the circuit must answer healthy (output bit 0) and keep state 0.
    out=$(c call --rpc-url "$RPC" "$circuits" "step(uint256,bytes,bytes)(bytes,bytes)" "$id" 0x00 0x1f | tr '\n' ' ')
    echo "  step(state 0, all checks pass) -> new state, outputs: $out"
    [ "$(echo $out)" = "0x00 0x01" ] && ok "answers healthy (output 0x01) and keeps the failure count at 0" || bad "expected 0x00 0x01"
    out=$(c call --rpc-url "$RPC" "$circuits" "step(uint256,bytes,bytes)(bytes,bytes)" "$id" 0x00 0x1e | tr '\n' ' ')
    [ "$(echo $out)" = "0x01 0x02" ] && ok "one unreachable round answers degraded (0x02) with failure count 1" || bad "unreachable from clean: expected 0x01 0x02, got $out"
    ;;
  scorecard)
    sc=$2
    [ "$(c code --rpc-url "$RPC" "$sc")" != 0x ] && ok "contract code at $sc" || bad "no code at $sc"
    echo "  watcher:           $(c call --rpc-url "$RPC" "$sc" "watcher()(address)")"
    echo "  verdictCircuits:   $(c call --rpc-url "$RPC" "$sc" "verdictCircuits()(address)")"
    echo "  verdictCircuitId:  $(c call --rpc-url "$RPC" "$sc" "verdictCircuitId()(uint256)")"
    echo "  lastEpoch:         $(c call --rpc-url "$RPC" "$sc" "lastEpoch()(uint32)")"
    ;;
  watcher)
    sc=$2
    w=$(c call --rpc-url "$RPC" "$sc" "watcher()(address)")
    bal=$(c balance --rpc-url "$RPC" "$w")
    echo "  watcher $w balance: $([ -n "$bal" ] && "$cast" from-wei "$bal" || echo '?') OKB, nonce $(c nonce --rpc-url "$RPC" "$w")"
    last=$(c call --rpc-url "$RPC" "$sc" "lastEpoch()(uint32)" | awk '{print $1}'); n=$(c call --rpc-url "$RPC" "$sc" "batchCount()(uint32)" | awk '{print $1}')
    echo "  batches written: $n, last epoch: $last ($(date -u -d @$((last * 3600)) '+%Y-%m-%d %H:00 UTC' 2>/dev/null || echo '?'))"
    for p in $NODES; do
      r=$(c call --rpc-url "$RPC" "$sc" "latest(uint64)((uint32,uint8,uint8,uint8,uint32,uint32,uint32,uint64))" "${p#*:}" | sed 's/ \[[^]]*\]//g')
      echo "  ${p%%:*}: $r     (epoch, bits, state, verdict 0=healthy 1=degraded 2=down, checked, ok, ms, writtenAt)"
    done
    [ "$n" -gt 0 ] && ok "the watcher is writing" || bad "no batch written yet"
    ;;
  deweb)
    circuits=$2 id=$3
    OPENER=0x536adD8F30f03b69f6fbF29d425A816A0dC50106; REG=0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6
    [ "$(c call --rpc-url "$RPC" $OPENER "isOpened(address,uint256)(bool)" "$circuits" "$id")" = true ] && ok "the container is open" || { bad "the container is not open"; stop_here; }
    c=$(c call --rpc-url "$RPC" $OPENER "accountOf(address,uint256)(address)" "$circuits" "$id"); echo "  container: $c"
    DB=0x68809fd2fb343aa57d0aeb7f33defe477c9666f9
    [ "$(c call --rpc-url "$RPC" $DB "isContainerLive(address)(bool)" "$c")" = true ] && ok "the name is activated (isContainerLive), so the gateway shows the site" || bad "the name is not activated: run step 2b (DomainBinding bind) in docs/deweb-steps.md"
    for pair in index.html:../dist/web/index.html app.css:../dist/web/app.css app.js:../dist/web/app.js config.json:../dist/web/config.json network.json:../dist/web/network.json .well-known/taperelay.json:../dist/deweb/taperelay.json; do
      path=${pair%%:*} local=${pair#*:}
      [ -f "$local" ] || { echo "  skip  $path (no local $local)"; continue; }
      info=$(c call --rpc-url "$RPC" $REG "fileInfo(address,string)(uint256,string,bytes32,uint256,uint256)" "$c" "$path" | tr '\n' ' ')
      want=$(sha256sum "$local" | cut -c1-64)
      echo "$info" | grep -q "0x$want" && ok "$path on chain matches $local" || bad "$path on chain does not match $local"
    done
    ;;
  mirror)
    # The mirror must serve the on-chain files byte for byte: the sha256 of each file fetched from the mirror URL is
    # compared with the sha256 the DeWEB registry holds for the same path. Read-only: one GET per file, no key.
    circuits=$2 id=$3 base=${4%/}
    case "$base" in https://*|http://127.0.0.1:*|http://localhost:*) ;; *) bad "the mirror URL must start with https://"; stop_here ;; esac
    OPENER=0x536adD8F30f03b69f6fbF29d425A816A0dC50106; REG=0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6
    c=$(c call --rpc-url "$RPC" $OPENER "accountOf(address,uint256)(address)" "$circuits" "$id"); echo "  container: $c"
    tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
    for path in index.html app.css app.js config.json network.json; do
      info=$(c call --rpc-url "$RPC" $REG "fileInfo(address,string)(uint256,string,bytes32,uint256,uint256)" "$c" "$path" | tr '\n' ' ')
      onchain=$(echo "$info" | grep -oE '0x[0-9a-f]{64}' | head -1)
      [ -n "$onchain" ] || { bad "$path: no sha256 on chain for this container"; continue; }
      url="$base/$path"; [ "$path" = index.html ] && url="$base/"
      code=$(curl -sS -L --compressed --max-time 30 -o "$tmp/f" -w '%{http_code}' -H 'Cache-Control: no-cache' "$url" || echo 000)
      [ "$code" = 200 ] || { bad "$path: the mirror answered HTTP $code for $url"; continue; }
      got=0x$(sha256sum "$tmp/f" | cut -c1-64)
      [ "$got" = "$onchain" ] && ok "$path on the mirror matches the copy on chain ($onchain)" || bad "$path on the mirror ($got) does not match the copy on chain ($onchain): redeploy the same dist/web that is on DeWEB"
    done
    ;;
  *) sed -n 2,12p "$0"; exit 1 ;;
esac
rpc_failed && RPCERR=1
[ $FAILED = 0 ] || { echo "Something above says STOP. Do not go on to the next step."; exit 1; }
[ $RPCERR = 0 ] || { echo "Some lines above could not be read because the RPC did not answer (after one retry). Nothing says STOP. Run the same command again."; exit 3; }
