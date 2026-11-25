# DeWEB steps: Gris's container, the dashboard on chain, and Gris's encryption key

I run every step here myself, after the mainnet steps (`docs/mainnet-steps.md`). Every transaction is signed by the **Gris deployer** account from its Foundry keystore (`--account gris-deployer`). It holds the verdict circuit, so it is the only account that can open the circuit's container and write its site. My main wallet is never used.

Gris's circuit is the verdict circuit itself. It gets a container (its DeWEB site), the dashboard as that site, and a TapeRelay discovery file. The discovery file lists the nodes where owners' messages to Gris land, plus Gris's encryption key.

On Nov 23 I rehearsed all three stages on a local fork of X Layer mainnet (`contracts/script/DeWeb.s.sol`, signed as the fork's deployer):
- the container opened;
- the 5 dashboard files and the discovery file were written;
- `check.sh deweb` matched every file to the local build;
- a second run skipped every file.

The encryption-key signature was made with `cast wallet sign --data` and passed the library's own recipient-key check. A key signed by anyone other than the circuit's holder was refused, as it should be.

## What it costs

| Step | Transactions | Paid |
|---|---|---|
| 1. Open the container | 1 | 0.08 OKB (the opener's `FEE()`, read on Nov 23), plus gas |
| 2. Publish the dashboard | 9 (24,000 bytes each) | gas only |
| 2b. Activate the name (DomainBinding) | 1 | gas only (`monthlyFee()` was 0 on Nov 25) |
| 3. Publish the discovery file | 1 | gas only |

On the fork, all three steps together cost 0.0801 OKB. So the deployer needs **at least 0.085 OKB** before step 1. I top it up from my main account in OKX Wallet if it has less.

## Contracts I should recognise

- Container opener: `0x536adD8F30f03b69f6fbF29d425A816A0dC50106`
- SiteRegistry: `0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6`
- DomainBinding: `0x68809fd2fb343aa57d0aeb7f33defe477c9666f9`
- Explorer: `https://www.oklink.com/x-layer/tx/<hash>` and `https://www.oklink.com/x-layer/address/<address>`

## Step 0. Names and settings

Local (WSL Ubuntu), from the repo root:

```bash
export PATH="$HOME/.foundry/bin:$PATH"
RPC=https://rpc.xlayer.tech
ME=0x...                    # the Gris deployer address
CIRCUITS=0x...              # from mainnet step 2
CIRCUIT_ID=...              # from mainnet step 3
IDX=...                     # "processor index" printed by: (cd contracts && ./script/check.sh processor <createCPU hash>)
GRIS=$CIRCUIT_ID.2.$IDX     # Gris's circuit name, for example 1.2.443

# Point the dashboard at the mainnet scorecard and at Gris's circuit, then build it.
node scripts/after-mainnet.mjs --gris-circuit $GRIS --dry-run
node scripts/after-mainnet.mjs --gris-circuit $GRIS
npm run build:web           # must say "signed features: off" and 9 tx
```

## Step 1. Open Gris's container

Local (WSL Ubuntu), from `contracts/`:

```bash
# Simulation, no key, nothing sent. Must print "opening the container, fee (wei): 80000000000000000".
STAGE=open CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME

# For real. Forge asks for the gris-deployer keystore password.
STAGE=open CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

./script/check.sh deweb $CIRCUITS $CIRCUIT_ID     # "ok the container is open"; the files are not there yet
```

**Check before step 2.** Explorer, on the open transaction:
- Status Success, From is the deployer, To is the opener `0x536add8f…c50106`;
- Value **0.08 OKB**.

## Step 2. Publish the dashboard

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

./script/check.sh deweb $CIRCUITS $CIRCUIT_ID     # 5 lines "ok <file> on chain matches ../dist/web/<file>"
```

The simulation lists the files and their chunks: index.html 1, app.css 1, app.js 5, config.json 1, network.json 1. If forge stops part way, I run the same command again. Finished files are skipped, and a file cut off half way is resumed.

**Check before step 2b.** Explorer: 9 transactions from the deployer to the SiteRegistry `0xd6efb7ad…9adb6`, all Status Success.

## Step 2b. Activate the name, so the gateway shows the site

The gateway only displays activated names. Until the name is bound, `https://<CIRCUIT_ID>-2-<IDX>.tapekit.org/` does not show the dashboard, even with every file on chain. I missed this on the first run on Nov 25 and did it by hand. Binding is done by the circuit's holder, which is the Gris deployer.

- DomainBinding: `0x68809fd2fb343aa57d0aeb7f33defe477c9666f9`
- The call: `bind("<CIRCUIT_ID>.2.<IDX>.tape", <container>, 12)`.
- On Nov 25, `monthlyFee()` was 0, so the bind cost gas only and was sent with no value. If `monthlyFee()` is not 0, I stop and work out the value before sending.

Local (WSL Ubuntu), from `contracts/`:

```bash
DB=0x68809fd2fb343aa57d0aeb7f33defe477c9666f9
CONTAINER=$(cast call --rpc-url $RPC 0x536adD8F30f03b69f6fbF29d425A816A0dC50106 "accountOf(address,uint256)(address)" $CIRCUITS $CIRCUIT_ID)
cast call --rpc-url $RPC $DB "monthlyFee()(uint256)"                          # must print 0
cast call --rpc-url $RPC $DB "isContainerLive(address)(bool)" $CONTAINER     # false before the bind

# Simulation, no key, nothing sent: must return without "execution reverted".
cast call --rpc-url $RPC --from $ME $DB "bind(string,address,uint256)" "$GRIS.tape" $CONTAINER 12

# For real. cast asks for the gris-deployer keystore password.
cast send --rpc-url $RPC --account gris-deployer $DB "bind(string,address,uint256)" "$GRIS.tape" $CONTAINER 12

./script/check.sh deweb $CIRCUITS $CIRCUIT_ID     # now also "ok the name is activated (isContainerLive)"
```

**Check before step 3.**
- Explorer, on the bind transaction:
  - Status Success, From is the deployer, To is DomainBinding `0x68809fd2…9666f9`, Value 0;
  - method `bind` (selector `0x69e292ce`).
- In a browser, I open `https://<CIRCUIT_ID>-2-<IDX>.tapekit.org/`. The gateway loads the site from chain. It must show the Gris dashboard, read the mainnet scorecard on the Nodes page, and pass a link check.
- This URL is the DeWEB link for `docs/submission.md` and the README.

On mainnet (Nov 25):
- circuit `1.2.449`;
- container `0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12`;
- bind tx `0xc9d84c0c539fd3a5cb063f5ec9fc0059e82f5d3d564eb709f33d9cf43aa364d1`;
- `isContainerLive` true;
- live at https://1-2-449.tapekit.org/.

## Step 3. Publish Gris's encryption key and nodes

The key is made on the droplet, so its secret half only ever exists in the watcher's root-only env file.

Droplet (Ubuntu, over SSH as root), from `/opt/gris/app`:

```bash
node scripts/new-box-key.mjs /etc/gris/watcher.env      # prints only the public key: x25519:...
```

Local (WSL Ubuntu), from the repo root:

```bash
BOX=x25519:...              # the line the droplet printed
node scripts/deweb-discovery.mjs --circuit $GRIS --holder $ME --box-key $BOX \
  --servers relay1.taperelay.com:443,relay2.taperelay.com:443,relay5.taperelay.com:443 --account gris-deployer
```

`cast` asks for the keystore password and signs the key as the circuit's holder. The script checks the signature with the official recipient-key rule and writes `dist/deweb/taperelay.json`. That file is public: it holds only node names, my deployer address and the public key.

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=discovery CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME
STAGE=discovery CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

./script/check.sh deweb $CIRCUITS $CIRCUIT_ID                       # ".well-known/taperelay.json on chain matches"
cd .. && node scripts/check-identity.mjs $GRIS                      # holder = deployer, the 3 nodes, and "ok the encryption key ..."
```

**Check before the alert setup.**
- Explorer: one transaction from the deployer to the SiteRegistry, Status Success.
- `check-identity.mjs` says `ok`. If it says `STOP`, the key was signed by an account that does not hold the circuit, and I do not go on.

## After this: alerts by circuit message

These turn on only after my keyed spikes pass and `SIGNED_FEATURES` is switched on. The order is in `docs/pc-day.md`.

1. In the TapeRelay console, as the Gris deployer, I make a developer key for Gris's circuit with only "send messages" and "receive messages".
2. Droplet: I add it and the circuit name to `/etc/gris/watcher.env`. I paste the key at a hidden prompt, so it never shows on screen or in shell history:

```bash
read -rs -p "TapeRelay developer key: " K && printf 'TAPERELAY_KEY=%s\n' "$K" >> /etc/gris/watcher.env; unset K; echo
printf 'GRIS_CIRCUIT=%s\nGRIS_DASHBOARD_URL=%s\n' "<GRIS>" "https://<CIRCUIT_ID>-2-<IDX>.tapekit.org/" >> /etc/gris/watcher.env
systemctl restart gris-watcher && journalctl -u gris-watcher -n 20 --no-pager
```

3. After `SIGNED_FEATURES` goes on, the dashboard grows from 9 to about 12 transactions. Republishing it is step 2 again: changed files are rewritten, and unchanged ones are skipped.
