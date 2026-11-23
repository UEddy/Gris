# Mainnet steps (route B: Gris's own processor)

I run every step here myself and sign every transaction myself. My main wallet is never used. Everything is signed by a dedicated account, "Gris deployer", that I make in OKX Wallet and fund with only what the deploy needs. Its key goes once into a password-protected Foundry keystore (`cast wallet import ... --interactive`, which hides what I paste). After that, forge only asks for the keystore password. The key is never in a file in plain text, an environment variable, a command line or shell history. The watcher gets its own small key, made on the droplet and written straight into a root-only file.

Target: the watcher is writing records on mainnet by **Nov 29**. Steps 1 to 4 take about an hour. I plan them for Nov 24 or 25 so there is slack.

The whole path below (steps 2, 3, 4, then a signed watcher epoch) was rehearsed on a local fork of X Layer mainnet on Nov 23 with `contracts/script/fork-rehearsal.sh`. Every check printed `ok`.

## What it costs

| Step | Paid in BEM | Paid in OKB | Gas |
|---|---|---|---|
| 2. Create processor | 0.1 BEM | | about 0.8M |
| 3. Mint 25 NAND + 2 LATCH, tape out | 0.02 BEM (0.01 per mint call) | 0.0013 OKB | about 0.7M |
| 4. Scorecard | | | about 1.3M |
| 5. Watcher, 7 days hourly | | 0.005 OKB sent to the watcher | about 0.64M per epoch |

Gas on X Layer was about 0.02 gwei on Nov 23, so all of steps 2 to 4 cost well under 0.001 OKB in gas. 0.005 OKB keeps the watcher writing for about two weeks at that price.

So the Gris deployer account needs, on X Layer: **about 0.13 BEM** (0.12 is spent; I buy 0.13 for the tax and a margin) and **about 0.02 OKB** (0.0013 tapeout + gas + 0.005 for the watcher + a margin). I send it the OKB for the BEM swap as well. On the fork rehearsal with exactly 0.13 BEM and 0.02 OKB, the deployer was left with 0.01 BEM and 0.0187 OKB.

## Explorer

X Layer explorer: `https://www.oklink.com/x-layer/tx/<hash>` and `https://www.oklink.com/x-layer/address/<address>`.

Contracts I should recognise:

- TapeOut factory: `0x1f09DAeFA827f02CBb40967cc91b259763760761`
- BEM token: `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952` (8 decimals)

## Step 0. One-time setup on my machine

Local (WSL Ubuntu):

```bash
# Foundry v1.10.0, the exact archive every test and the fork rehearsal used, from the official GitHub release.
mkdir -p ~/.foundry/bin && cd /tmp
curl -fsSLO https://github.com/foundry-rs/foundry/releases/download/v1.10.0/foundry_v1.10.0_linux_amd64.tar.gz
echo "90729233bd9a683b872783ae2e3217fb56876fa2a3c37185f13e39dca8525041  foundry_v1.10.0_linux_amd64.tar.gz" | sha256sum -c -
tar -xzf foundry_v1.10.0_linux_amd64.tar.gz -C ~/.foundry/bin forge cast anvil
export PATH="$HOME/.foundry/bin:$PATH"
forge --version            # must say 1.10.0

cd ~/Gris && git fetch origin && git checkout ccr-729695e7-w7jtq3 && git pull
git submodule update --init contracts/lib/forge-std
cd contracts && forge build && forge test     # 16 passed, 3 skipped (fork tests need XLAYER_RPC)

ME=0x...                    # the Gris deployer address from step 1 (public, safe to type)

# Once, after step 1 has made the account: put the deployer key into an encrypted Foundry keystore.
# In OKX Wallet: Gris deployer account, Export private key. I paste it only at this hidden prompt, then pick a password.
cast wallet import gris-deployer --interactive
cast wallet address --account gris-deployer      # asks for the password; must print the same address as $ME
RPC=https://rpc.xlayer.tech
```

The keystore is an encrypted file in `~/.foundry/keystores/`. When the deploy is done and the leftover funds are moved back, I can delete it with `rm ~/.foundry/keystores/gris-deployer`.

Every `forge script` below is run twice: first **without** `--broadcast` and without any key, as a free simulation against live mainnet state, then for real. If the simulation fails, I stop.

## Step 1. Buy about 0.13 BEM

OKX Wallet (phone app or browser extension):

1. Add a new account (not a new wallet, not an import) and name it **Gris deployer**. I copy its X Layer address into my notes as `ME`.
2. From my main account, I send it about **0.02 OKB plus the OKB for the swap** (about $1.25 worth) on X Layer. That is the only thing my main account does.
3. I switch to the Gris deployer account and open Swap:

   1. Network at the top of the swap screen: **X Layer**. Both the "from" and the "to" side must say X Layer.
   2. From: **OKB** on X Layer.
   3. To: I do **not** pick BEM from the list by name or logo. I paste the contract address into the token search: `0x60e62efa9405d6873c5deabd4e6cc91c25363952`. If more than one result appears, I take only the one whose contract matches.
   4. I open the token's details and compare the contract address **character by character**, all 40 characters after `0x`: `60e62efa9405d6873c5deabd4e6cc91c25363952`. The network must be X Layer. If the wallet shows a risk or "unverified" warning, I stop.
   5. Price: about **$9 per BEM** (it was $9.245 on Nov 23). If it is far from that, it is the wrong token or a broken pool, and I stop.
   6. Amount: I type **0.13** into the "to" (BEM) side, so I pay about $1.20 in OKB.
   7. Slippage: BEM has a **0.9% transfer tax**, so I set slippage to **2%** (not higher).
   8. "Minimum received" must be **at least 0.121 BEM**. "Price impact" should be under 1% (the pool has about $169K of liquidity).
   9. OKB is the native coin, so no approval is needed. If the wallet asks me to approve some other token, I stop.
   10. I confirm the swap.

**Check before step 2.**

Explorer, on the swap transaction:
- Status Success, network X Layer.
- Under token transfers, BEM from contract `0x60e62efa…25363952` arrives at the deployer address.

Explorer, on the deployer's address page:
- The token holdings show BEM with that contract, balance at least 0.12.

Local (WSL Ubuntu), from `contracts/`:

```bash
./script/check.sh balances $ME       # both lines must say ok: >= 0.12 BEM and >= 0.01 OKB
```

## Step 2. Create the Gris processor

This sends 2 transactions:
- an approval of 0.1 BEM to the TapeOut factory;
- `createCPU("Gris", "GRIS", ...)`.

Local (WSL Ubuntu), from `contracts/`:

```bash
# Simulation, no key, nothing sent. Must end with "Script ran successfully" and list 2 transactions.
STAGE=processor forge script script/Deploy.s.sol --rpc-url $RPC --sender $ME

# For real. Forge asks for the gris-deployer keystore password.
STAGE=processor forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

./script/check.sh txs                               # lists approve and createCPU with their hashes and status
./script/check.sh processor <createCPU hash>        # every line must say ok
CIRCUITS=0x...                                      # the "circuits contract" line from the check
```

If forge stops with an error **after** it has sent createCPU, I do **not** run step 2 again (that would make a second processor and pay 0.1 BEM again). I run `./script/check.sh txs` and the explorer first.

**Check before step 3.** Explorer:

- The approve transaction: Status Success, To is the BEM contract `0x60e62efa…25363952`.
- The createCPU transaction:
  - Status Success, From is the deployer address, To is the factory `0x1f09daef…60761`;
  - 0.1 BEM leaves the deployer address under token transfers.
- The circuits contract address page (`CIRCUITS`):
  - it is a contract;
  - token name **Gris**, symbol **GRIS**.

## Step 3. Mint the transistors and tape out the verdict circuit

This sends 5 transactions:
- approve 0.01 BEM, then mint 25 NAND;
- approve 0.01 BEM, then mint 2 LATCH;
- `tapeout` with exactly 0.0013 OKB.

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=circuit CIRCUITS=$CIRCUITS forge script script/Deploy.s.sol --rpc-url $RPC --sender $ME
STAGE=circuit CIRCUITS=$CIRCUITS forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

./script/check.sh txs
./script/check.sh circuit $CIRCUITS <tapeout hash>
CIRCUIT_ID=...                                      # the "verdict circuit id" line, 1 on a new processor
```

The circuit check reads the live circuit. It must show:
- shape `5 3 2 27` (5 inputs, 3 outputs, 2 state bits, 25 NAND + 2 LATCH);
- a clean round answers healthy;
- one unreachable round answers degraded.

If forge stops before `tapeout` was sent, it is safe to run step 3 again: it counts the transistors I already hold and mints only what is missing. If `tapeout` was sent, I do not run step 3 again.

**Check before the watcher key and step 4.** Explorer:

- Both mint transactions: Status Success, To is the transistors contract, 0.01 BEM out of the deployer address each.
- The tapeout transaction:
  - Status Success, To is `CIRCUITS`, Value **0.0013 OKB**;
  - an NFT (ERC-721) transfer of token id `CIRCUIT_ID` to the deployer address;
  - the 25 NAND and 2 LATCH tokens are burned from the deployer address.

## Step 5a. Make the watcher key on the droplet (before step 4)

The scorecard fixes its watcher address forever when it is deployed, so the watcher key must exist before step 4. Steps 5b and 5c (funding and starting) come after step 4.

The repo is private, so the code travels as an archive. No GitHub token goes on the droplet.

Local (WSL Ubuntu), from the repo root:

```bash
git archive --format=tar.gz -o /tmp/gris.tgz HEAD
scp /tmp/gris.tgz root@<droplet ip>:/tmp/gris.tgz
```

Droplet (Ubuntu, over SSH as root):

```bash
uname -m                    # must say x86_64

# Node v22.23.5 (current 22 LTS, released 2026-11-11; the version every test ran on), checked against nodejs.org's SHASUMS256.
cd /tmp && curl -fsSLO https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-x64.tar.xz
echo "cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8  node-v22.23.5-linux-x64.tar.xz" | sha256sum -c -
tar -xJf node-v22.23.5-linux-x64.tar.xz -C /usr/local --strip-components=1
/usr/local/bin/node --version          # v22.23.5

id gris 2>/dev/null || useradd --system --create-home --home-dir /opt/gris --shell /usr/sbin/nologin gris
install -d /opt/gris/app && tar -xzf /tmp/gris.tgz -C /opt/gris/app && rm /tmp/gris.tgz
cd /opt/gris/app && npm ci --ignore-scripts --omit=dev
install -d -o gris -g gris /opt/gris/data
install -d -m 700 /etc/gris
cp deploy/watcher.env.example /etc/gris/watcher.env && chmod 600 /etc/gris/watcher.env

# Makes the watcher key and writes it into /etc/gris/watcher.env without showing it. Prints only the address.
node scripts/new-watcher-key.mjs /etc/gris/watcher.env
```

I copy the printed address into my notes as `WATCHER`. To print it again later: `node scripts/new-watcher-key.mjs /etc/gris/watcher.env --address`.

Then I start the watcher in its default dry-run mode. It writes nothing on chain and only proves the droplet can reach the five nodes:

```bash
cp deploy/gris-watcher.service /etc/systemd/system/ && systemctl daemon-reload && systemctl enable --now gris-watcher
journalctl -u gris-watcher -n 20 --no-pager      # "starting in dry-run mode", then an "epoch ..." line with five grades
```

## Step 4. Deploy the scorecard

Local (WSL Ubuntu), from `contracts/`:

```bash
WATCHER=0x...               # the address printed in step 5a
STAGE=scorecard CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID WATCHER=$WATCHER forge script script/Deploy.s.sol --rpc-url $RPC --sender $ME
STAGE=scorecard CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID WATCHER=$WATCHER forge script script/Deploy.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME

cat deployments/196.json     # chainId, deployer, watcher, verdictCircuits, verdictCircuitId, scorecard
SC=0x...                     # the scorecard address
./script/check.sh scorecard $SC
```

Before sending anything, the script refuses if `CIRCUIT_ID` is not a 5-in, 3-out, 2-state, 27-gate circuit.

**Check before step 5b.**

`check.sh scorecard` must show:
- `watcher` equal to `WATCHER`;
- `verdictCircuits` equal to `CIRCUITS`;
- `verdictCircuitId` equal to `CIRCUIT_ID`;
- `lastEpoch` 0.

Explorer, on the deployment transaction:
- Status Success, From is the deployer address, Value 0;
- it created the contract `SC`.

On the `SC` address page, it is a contract with no balance.

Optional, for the "verified" badge: I can upload the source as "standard JSON input" on the explorer's verify page, if it offers that. Compiler 0.8.39, optimizer on, 10,000 runs, EVM version cancun.

Local (WSL Ubuntu), from `contracts/`:

```bash
forge verify-contract --show-standard-json-input $SC src/GrisScorecard.sol:GrisScorecard > /tmp/gris-scorecard-input.json
cast abi-encode "constructor(address,address,uint256)" $WATCHER $CIRCUITS $CIRCUIT_ID    # constructor arguments
```

Then I commit `contracts/deployments/196.json`: it holds only public addresses.

## Step 5b. Fund the watcher

OKX Wallet, in the **Gris deployer** account:
1. Send, network **X Layer**, asset **OKB**.
2. To: `WATCHER`. I check the first 6 and last 6 characters against my notes.
3. Amount: **0.005 OKB**.

**Check before step 5c.** Explorer, on the `WATCHER` address page:
- balance 0.005 OKB on X Layer;
- the transfer from the deployer address with Status Success.

## Step 5c. Switch the watcher to mainnet and start it

Droplet (Ubuntu, over SSH as root):

```bash
SC=0x...                     # the scorecard address from step 4
sed -i "s|^GRIS_WATCHER_ARGS=.*|GRIS_WATCHER_ARGS=--mainnet|" /etc/gris/watcher.env
printf 'GRIS_SCORECARD=%s\nGRIS_I_UNDERSTAND_THIS_SPENDS_OKB=yes\n' "$SC" >> /etc/gris/watcher.env
grep -v PRIVATE_KEY /etc/gris/watcher.env       # check the settings without printing the key
systemctl stop gris-watcher
rm -rf /opt/gris/data/*        # clear the dry-run state, so the first mainnet record is written straight away
systemctl start gris-watcher
journalctl -u gris-watcher -n 20 --no-pager
curl -s http://127.0.0.1:8787/health
```

The log must show:
- `mainnet preflight ok: writing to scorecard <SC> as watcher <WATCHER>, balance 0.005 OKB`;
- then `epoch ...: relay1 ..., relay5 ...; write mainnet success`.

The preflight refuses to start if:
- the RPC is not chain 196;
- there is no contract at `SC`;
- the scorecard's watcher is not this key's address;
- the balance is 0.

The first record is written straight away, then one per hour on the hour.

**Check that it is live.**

Local (WSL Ubuntu), from `contracts/`:

```bash
./script/check.sh watcher $SC       # batches written >= 1, five relays with verdict 0 = healthy, and "ok the watcher is writing"
```

Explorer:
- On the `WATCHER` address page: an outgoing transaction to `SC`, method `writeEpoch`, Status Success, about 0.64M to 0.73M gas.
- On the `SC` page, under events: `EpochWritten` and five `NodeRecorded`.

An hour later, `batches written` has gone up by one.

## After it is live

- Once a day: `./script/check.sh watcher $SC`. If the watcher balance drops below 0.001 OKB, I send another 0.003 OKB.
- The dashboard reads the scorecard when it is given `?scorecard=<SC>`.
- The 7-day clock for the hackathon starts at the first mainnet record.
