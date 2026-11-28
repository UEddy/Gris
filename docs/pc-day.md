# PC day: everything that needs my PC, my keys or my money, in order

One checklist. Each line links to the doc with the exact commands. Times are my estimates for doing it calmly, including the checks.

> **Deadline: the watcher must be writing mainnet records by Nov 29** (7 days of records before the Dec 7 deadline at 23:59 UTC). I aim for Nov 25, so there is slack for a retry.

Money in total:
- about 0.13 BEM (bought with about $1.25 of OKB);
- about 0.11 OKB:
  - the deployer: 0.02 OKB, which includes 0.005 OKB for the watcher;
  - DeWEB: 0.085 OKB, most of it the 0.08 OKB container fee.

Nothing else is paid.

## Block 1. Mainnet: the watcher goes live (about 2 hours, Nov 24 or 25)

From `docs/mainnet-steps.md`:

- [ ] Step 0: Foundry v1.10.0 from the release archive (hash checked), the repo, `forge test`. **15 min**
- [ ] Step 1:
  - make the "Gris deployer" account in OKX Wallet;
  - send it 0.02 OKB plus the swap OKB;
  - buy about 0.13 BEM (check the contract, the price, 2% slippage).

  **20 min**
- [ ] Import the deployer key into the keystore: `cast wallet import gris-deployer --interactive`. **3 min**
- [ ] Step 2: create the Gris processor (simulate, then sign). Explorer checks. **10 min**
- [ ] Step 3: mint and tape out the verdict circuit. `check.sh circuit` must say `5 3 2 27`. **10 min**
- [ ] Step 5a:
  - on the droplet: Node v22.23.5 (hash checked), the code;
  - the watcher key, made straight into the env file;
  - a dry run.

  **25 min**
- [ ] Step 4: deploy the scorecard with that watcher address. `check.sh scorecard`. **10 min**
- [ ] Step 5b: fund the watcher with 0.005 OKB from the deployer account. **5 min**
- [ ] Step 5c: switch the watcher to mainnet. The log must say "mainnet preflight ok" and "write mainnet success". **10 min**
- [ ] **The watcher is live.** `check.sh watcher <scorecard>` says "ok the watcher is writing". The 7-day clock starts. **Must be done by Nov 29.**
- [ ] `node scripts/after-mainnet.mjs --dry-run`, then without `--dry-run`. Commit `contracts/deployments/196.json` and the changed files. **5 min**
- [ ] Telegram alerts:
  - make a bot with @BotFather and get my chat id;
  - on the droplet, add both without showing the token:
    ```bash
    read -rs -p "Bot token: " T && printf 'TELEGRAM_BOT_TOKEN=%s\nTELEGRAM_CHAT_ID=%s\n' "$T" "<chat id>" >> /etc/gris/watcher.env; unset T; echo
    ```
  - `systemctl restart gris-watcher`;
  - the first daily summary arrives at 09:00 Lagos time, and alerts arrive for a failed or missed epoch, a relay degraded or down, and gas below 0.002 OKB.

  **10 min**

- [ ] Dead-watcher check on GitHub:
  - in the repo's Settings, Secrets and variables, Actions, add `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` (the same bot);
  - the check stays off until `after-mainnet` has put the scorecard in `web/config.json` and that commit is on the default branch, `main` (I push to `ccr-729695e7-w7jtq3` and merge into `main`). GitHub only runs scheduled workflows from the default branch;
  - run it once by hand (Actions, "dead-watcher check", Run workflow). It must say "Alive".

  **10 min**

## Block 2. DeWEB: the dashboard on chain (about 30 min, right after block 1)

From `docs/deweb-steps.md`:

- [ ] Step 0: `node scripts/after-mainnet.mjs --gris-circuit <id>.2.<index>`, then `npm run build:web`. **5 min**
- [ ] Top the deployer up to at least 0.085 OKB. **5 min**
- [ ] Step 1: open Gris's container (0.08 OKB). **5 min**
- [ ] Step 2: publish the dashboard (9 transactions). Open `https://<id>-2-<index>.tapekit.org/` and check the Nodes page shows the mainnet scorecard. **15 min**
- [ ] Step 2b: activate the name with DomainBinding `bind` (gas only). Without it the gateway does not show the site. `check.sh deweb` must say "the name is activated". **5 min** (done on Nov 25)
- [ ] Put the DeWEB link in `docs/submission.md` and the README. Commit. **3 min**

## Block 3. Keyed spikes 3 to 8 (about 2 hours over two hourly windows, Nov 25 to 27)

From `spikes/FINDINGS.md`, "How to run". I run them on Gris's own circuit, so no second circuit or fee is needed.

> **Spike guard (`spikes/src/guard.ts`).** Spikes 3 to 8 only ever touch their own throwaway test files, never a file the watcher grades.
> - Before any release, repair or cleanup, spike 3 to 5 compares every object hash it is about to touch with the watched set: every object of every file in `config/targets.json`, the list the watcher reads. Any overlap, or a watched set it cannot build, stops the spike before anything is touched.
> - Spike 8 refuses to message any circuit but its own.
> - Every spike from 3 to 8 refuses to start outside minutes 05 to 40 of the hour (UTC). The watcher writes at the top of each hour, so nothing a spike does can fall inside an epoch's checks and show up as a degraded record.
> - `npm run guard` shows the watched set and the clock, without a key.

- [ ] Before spikes 3 to 5:
  - publish a nodes-only discovery file. This is DeWEB step 3 with `--no-key` instead of `--box-key`. It costs gas only;
  - in the TapeRelay console, make a developer key for Gris's circuit with "store and read files" and "delete files";
  - put it in `spikes/.env` (git-ignored).

  **15 min**
- [ ] `cd spikes && npm ci --ignore-scripts && npm run guard`. It must list the watched hashes (6 today). **3 min**
- [ ] **Window 1** (in one hour):
  1. Wait until the watcher's log shows this hour's `write mainnet success`: `journalctl -u gris-watcher -n 5 --no-pager` on the droplet.
  2. Between minute 05 and 40, run in this order:
     - `npm run 06 && npm run 07` (read only, about 1 min);
     - `npm run 03 -- --cleanup` (release, repair and listing on the test file, about 5 min).

  **15 min**
- [ ] After the next hour's epoch, `./script/check.sh watcher <scorecard>` must show all five relays with verdict 0 (healthy). If one is not, I stop and look before spike 8. **5 min**
- [ ] Before spike 8:
  - add "send messages" and "receive messages" to the key;
  - set the encryption key on the console's Keys page;
  - save the `.trkb` backup into `spikes/`;
  - put `TAPERELAY_RECOVERY` in `spikes/.env`.

  **15 min**
- [ ] **Window 2** (a later hour, between minute 05 and 40): `npm run 08` (messages to Gris's own inbox only, about 1 min). Then check the next epoch again, as above. **10 min**
- [ ] Send me the results in `spikes/results/local/` (they hold no key). I update FINDINGS and the code to match. **5 min**
- [ ] Revoke the spike developer key in the console, and delete `spikes/.env` and the `.trkb` file. **5 min**

## Block 4. Signed features and alerts (about 1 hour, Nov 25 or 26)

The spikes passed on Nov 25, and `SIGNED_FEATURES` is now on in the code (`spikes/FINDINGS.md`, "Keyed spikes on mainnet"). These are the exact commands, in order. Gris's circuit is `1.2.449`, the deployer is `0x44B50416759638987f91aCC8269cbDe3aC579DB8`, and the container is `0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12`.

The spike guard does not apply here: nothing in this block releases or removes a file.

### 4.1 Pull and build (5 min)

Local (WSL Ubuntu), from the repo root:

```bash
export PATH="$HOME/.foundry/bin:$PATH"
git pull
npm ci --ignore-scripts && npm test             # all pass
npm run build:web                               # "signed features: ON", 12 tx in dist/web-size.txt
RPC=https://rpc.xlayer.tech
ME=0x44B50416759638987f91aCC8269cbDe3aC579DB8
CIRCUITS=0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb
CIRCUIT_ID=1
GRIS=1.2.449
```

### 4.2 Update the watcher's code on the droplet (10 min)

Local (WSL Ubuntu), from the repo root:

```bash
git archive --format=tar.gz -o /tmp/gris.tgz HEAD
scp /tmp/gris.tgz root@<droplet ip>:/tmp/gris.tgz
```

Droplet (Ubuntu, over SSH as root):

```bash
rm -rf /opt/gris/app.new && mkdir /opt/gris/app.new && tar -xzf /tmp/gris.tgz -C /opt/gris/app.new && rm /tmp/gris.tgz
cd /opt/gris/app.new && npm ci --ignore-scripts --omit=dev
cd /opt/gris && rm -rf app.old && mv app app.old && mv app.new app
cp /opt/gris/app/deploy/gris-watcher.service /etc/systemd/system/ && systemctl daemon-reload && systemctl restart gris-watcher
journalctl -u gris-watcher -n 15 --no-pager      # "mainnet preflight ok", then this hour's epoch
```

The env file in `/etc/gris/` is not touched. `app.old` is the way back: `mv app app.bad && mv app.old app && systemctl restart gris-watcher`.

### 4.3 Gris's message key, made on the droplet (2 min)

Droplet (Ubuntu, over SSH as root):

```bash
cd /opt/gris/app && node scripts/new-box-key.mjs /etc/gris/watcher.env      # prints only x25519:...
```

I copy that one line. The secret half is in the env file, never on screen.

### 4.4 The discovery file with that key, signed as the deployer (5 min)

Local (WSL Ubuntu), from the repo root:

```bash
BOX=x25519:...        # the line from 4.3
node scripts/deweb-discovery.mjs --circuit $GRIS --holder $ME --box-key $BOX \
  --servers relay2.taperelay.com:443,relay5.taperelay.com:443,relay1.taperelay.com:443 --account gris-deployer
```

- `cast` asks for the gris-deployer keystore password.
- relay2 and relay5 come first because they keep unread messages 30 days, and relay1 only 3 (spike 6).
- The script checks the signature with the official rule before it writes `dist/deweb/taperelay.json`.

### 4.5 Publish it: the discovery stage (5 min)

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=discovery CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME
STAGE=discovery CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME
```

The simulation must say `wrote .well-known/taperelay.json, chunks: 1`. That is 1 transaction, gas only.

### 4.6 Check the identity (2 min)

Local (WSL Ubuntu), from the repo root:

```bash
node scripts/check-identity.mjs $GRIS
```

- `holder` must be the deployer.
- `nodes` must be relay2, relay5, relay1.
- `key` must be exactly the `$BOX` line from 4.3, not the old console key `x25519:0sna…62w`.
- The last line must say `ok`.

If the key is still the old one, the discovery stage did not land, and I stop.

### 4.7 Republish the dashboard (10 min)

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME
./script/check.sh deweb $CIRCUITS $CIRCUIT_ID
```

- The simulation must say `wrote app.css, chunks: 1` and `wrote app.js, chunks: 8`, and "already on chain" for the other three.
- That is **9 transactions**, gas only. I rehearsed this exact republish on a fork of mainnet on Nov 25: 9 transactions, all succeeded, and every file then matched.
- `check.sh deweb` must say "ok" for the name and for all 6 files, including `.well-known/taperelay.json`.
- Then open https://1-2-449.tapekit.org/ with a normal reload (F5, or close and reopen the tab; not a hard reload, which bypasses the DeWEB service worker): the Nodes page shows "inbox 3 d" on relay1, and "Subscribe with my signature" is enabled.

### 4.8 The alerts-only key, onto the droplet (10 min)

In the TapeRelay console, as the Gris deployer, I make a new developer key for `1.2.449`:
- only **"send messages"** and **"receive messages"**, nothing else;
- expiry: 30 days.

I make it after 4.5, so the key's server list is the new discovery file's.

Droplet (Ubuntu, over SSH as root):

```bash
read -rs -p "TapeRelay developer key: " K && printf 'TAPERELAY_KEY=%s\n' "$K" >> /etc/gris/watcher.env; unset K; echo
printf 'GRIS_CIRCUIT=1.2.449\nGRIS_DASHBOARD_URL=https://1-2-449.tapekit.org/\n' >> /etc/gris/watcher.env
grep -c '^TAPERELAY_KEY=trk1_' /etc/gris/watcher.env       # must print 1 (the key itself is not shown)
systemctl restart gris-watcher && journalctl -u gris-watcher -n 15 --no-pager
```

At the next epoch the log must show `0 subscribed owner(s)`, and no "circuit-message alerts are off" line.

### 4.9 End to end with a file of my own (15 min)

The owner is Gris's own circuit, which I hold, so it costs nothing.

1. **Upload a small test file to my app.** TapeRelay console, Gris deployer, app `1.2.449`: upload any small file (not a whitepaper), and copy its share link.
2. **Subscribe.** On desktop, with OKX Wallet on the **Gris deployer** account:
   1. open https://1-2-449.tapekit.org/#/check and paste the link: it says "Alive";
   2. open Alerts, then **Subscribe with my signature**;
   3. the wallet asks for one signature (a session for "send" only), and the page says "Subscribed".
3. **The watcher picks it up.** At the next epoch, the droplet log shows `1 subscribed owner(s)`.
4. **Send a test message and read it back.**

   Droplet (Ubuntu, over SSH as root):

   ```bash
   cd /opt/gris/app
   ( set -a; . /etc/gris/watcher.env; set +a; node bin/gris-watcher.mjs --send-test-alert )   # "1 test message(s) sent"
   sleep 60
   ( set -a; . /etc/gris/watcher.env; set +a; node bin/gris-watcher.mjs --show-inbox )       # the test message, opened
   ```

   The parentheses keep the env file's values out of my login shell. Both commands only send or read messages, and exit.

**What 4.9 proves:**
- the owner's browser signs and sends a sealed subscription;
- the watcher verifies it and checks the file every epoch (for alerts, never for the grade);
- a sealed alert goes out from Gris's circuit and is delivered and opened.

**What it does not show:** a dropped record. Released bytes stay readable (spike 3), so a check without the owner's key cannot see one. A dropped record shows up in two places:
- the owner's own signed check on the dashboard (Check a link, then "Repair with my signature", which lists records first);
- the Gris Action in the owner's CI, which uses the signed listing since the switch went on.

The real alert and repair for the video come from there (`docs/acceptance.md`, section 3).

Optional, for a message in a real app inbox: an app I hold that has an encryption key set in the console can subscribe the same way. Its TapeRelay inbox then shows the test message.

## Video: dropped record and repair, on mainnet (about 2 hours, across two epochs)

This puts a real dropped record on screen for the video's alert and repair scenes. It touches **gris-test.txt only**, on **one node only** (relay2), and `spikes/src/release-one.ts` refuses anything else.

A released record is not lost at once: the node keeps the bytes for 30 days. Repair (step 6) claims it back within the hour. If anything goes wrong, the same repair works any time in those 30 days.

### 0. Once, before the day (about 30 min)

Local (WSL Ubuntu), from the repo root:

```bash
git pull && npm ci --ignore-scripts && npm test && npm run build:web
git archive --format=tar.gz -o /tmp/gris.tgz HEAD
scp /tmp/gris.tgz root@<droplet ip>:/tmp/gris.tgz
```

Droplet (Ubuntu, over SSH as root):

```bash
rm -rf /opt/gris/app.new && mkdir /opt/gris/app.new && tar -xzf /tmp/gris.tgz -C /opt/gris/app.new && rm /tmp/gris.tgz
cd /opt/gris/app.new && npm ci --ignore-scripts --omit=dev
cd /opt/gris && rm -rf app.old && mv app app.old && mv app.new app
```

**Key R: lets the watcher list Gris's own records.** In the TapeRelay console, as the Gris deployer, make a developer key for `1.2.449` with only **"store and read files"**, expiring in 30 days.

Droplet (Ubuntu, over SSH as root):

```bash
read -rs -p "Records key (store and read files only): " K && printf 'GRIS_RECORDS_KEY=%s\n' "$K" >> /etc/gris/watcher.env; unset K; echo
systemctl restart gris-watcher && journalctl -u gris-watcher -n 20 --no-pager | grep -E "telegram|record checks|preflight"
```

It must print `record checks of my own files are on (key for 1.2.449.tape, objects only, expires ...)`.

**Republish the dashboard.** It adds the "Records" section and fixes the listing client: `app.js`, 9 transactions, gas only.

Local (WSL Ubuntu), from `contracts/`:

```bash
STAGE=site CIRCUITS=0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb CIRCUIT_ID=1 forge script script/DeWeb.s.sol --rpc-url https://rpc.xlayer.tech --sender 0x44B50416759638987f91aCC8269cbDe3aC579DB8
STAGE=site CIRCUITS=0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb CIRCUIT_ID=1 forge script script/DeWeb.s.sol --rpc-url https://rpc.xlayer.tech --broadcast --slow --account gris-deployer --sender 0x44B50416759638987f91aCC8269cbDe3aC579DB8
./script/check.sh deweb 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1
```

**Key D: release only.** In the console, make a developer key for `1.2.449` with only **"delete files"**, expiring in **1 day**. I keep it in my password manager until step 2. It is never saved anywhere else.

I also have ready:
- gris-test.txt's share link;
- a screen recorder on the desktop and on the phone, with Telegram open on the phone.

### 1. The healthy shot (just after an epoch, minute 01 to 04)

Droplet (Ubuntu, over SSH as root):

```bash
journalctl -u gris-watcher -n 8 --no-pager | grep -E "epoch|subscribed|ALERT"
```

It must show this hour's `write mainnet success` and `1 subscribed owner(s)`, and no `ALERT record`.

Desktop, recording, on https://1-2-449.tapekit.org/#/check with the wallet on the **Gris deployer** account:
1. Paste gris-test.txt's link: **"Alive"**.
2. Click **Check records with my signature** and sign the 15-minute session. The Records section must say `relay1: all N blocks recorded.`, and the same for `relay2` and `relay5`.

### 2. Release on relay2 (minute 05 to 40)

Local (WSL Ubuntu), from `spikes/`:

```bash
npx tsx src/release-one.ts --link '<gris-test.txt share link>' --node relay2.taperelay.com
```

What it prints, in order:
- `guard ok: minute NN, inside the quiet window (05 to 40)`;
- `guard ok: release of gris-test.txt touches N object(s), none of the 6 watched`;
- `target: gris-test.txt (N objects) on relay2.taperelay.com:443 only. Its other nodes keep their records: ...`;
- `Developer key with ONLY "delete files" (hidden):`: I paste key D. Nothing shows as I paste;
- `key ok: 1.2.449.tape, scope release only, expires in 1.0 days (key not shown)`;
- `before: HEAD on relay2.taperelay.com: 200 200 ...`;
- `Type gris-test.txt to release its record on relay2.taperelay.com:`: I type `gris-test.txt`;
- `released: N objects of gris-test.txt on relay2.taperelay.com:443`;
- `after: HEAD on relay2.taperelay.com: 200 200 ...  (bytes are still served after a release; ...)`.

### 3. The gap on screen (straight after step 2)

Desktop, recording: click **Check records with my signature** again.
- The Records section says `relay2: N of N blocks no longer recorded. That copy will be deleted about 30 days after the release unless it is repaired.`
- relay2's cells in the coverage map turn amber ("there, but no longer recorded: it will be deleted").
- The keyless "Alive" stays, because the bytes are still served. That is the point of the scene.

### 4. The alert (the next epoch, at the top of the hour)

Droplet (Ubuntu, over SSH as root), at about minute 01:

```bash
journalctl -u gris-watcher -n 15 --no-pager | grep -E "ALERT|circuit message|epoch"
```

It must show:
- `ALERT record: gris-test.txt: relay2 no longer records N of its N blocks. That copy will be deleted about 30 days after the release unless it is repaired. Repair with one signature: https://1-2-449.tapekit.org/.`;
- `circuit message sent to 1.2.449.tape`;
- the epoch line, with all five relays healthy. Subscribed files never change the grade.

Phone, recording: the same alert arrives on Telegram.

The circuit message landed in Gris's own inbox. Gris is the owner here, so only the droplet holds the key that opens it.

Droplet (Ubuntu, over SSH as root):

```bash
cd /opt/gris/app && ( set -a; . /etc/gris/watcher.env; set +a; node bin/gris-watcher.mjs --show-inbox )
```

The first line after the count is the record alert, opened.

### 5. Revoke key D

In the console, I revoke the release-only key now. It is not needed again.

### 6. Repair (minute 05 to 40 of that hour)

Desktop, recording: click **Repair with my signature** and sign once.
- The Repair lines say `relay2: N claimed back.` and `Checked again: every node now has every block recorded.`
- The coverage map turns green on all three nodes.

### 7. The all-clear (the next epoch)

Droplet (Ubuntu, over SSH as root):

```bash
journalctl -u gris-watcher -n 15 --no-pager | grep -E "ALERT|circuit message"
```

It must show `ALERT record: gris-test.txt: relay2 records all N blocks again. The deletion countdown on relay2 is gone.`, and the same on Telegram.

### 8. Into the video

Done on Nov 27 with screenshots instead of recordings (gris-capture.zip, seven shots).
- The alert scene (28 s) and the repair scene (16 s) are built from them. Each shot has one camera move (`stills` in `video/src/scenes.ts`).
- They go in `video/public/capture/nov27/` with their metadata stripped. The Telegram shot is cropped to the alert message only.
- I render with `--props='{"voice":true}'`.
- A screen recording can still replace them: save it as `video/public/capture/alert.mp4` or `repair.mp4`, and render with `"alertCapture":true` or `"repairCapture":true`.

## Block 4b. Per-owner Telegram alerts through @tryGrisbot (about 40 min, Nov 28)

One signature and one tap link an owner's own Telegram chat to their subscription. Nothing here is a transaction except the dashboard republish in 4b.4 (12 transactions, gas only, signed by me).

### 4b.1 Pull, test and build (5 min)

Local (WSL Ubuntu), from the repo root:

```bash
git pull && npm ci && npm test && npm run build:web    # tests all pass; build says "signed features: ON"
```

### 4b.2 Update the watcher on the droplet (10 min)

Same steps as 4.2 (archive, copy, install, restart). The env file is not touched: the bot token already in it is @tryGrisbot's, and the same bot does both jobs.

Droplet (Ubuntu, over SSH as root), after the restart:

```bash
chown -R gris:gris /opt/gris/data
( set -a; . /etc/gris/watcher.env; set +a; curl -s "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/getWebhookInfo" | grep -o '"url":"[^"]*"' )
#   must print "url":""  (no webhook: Telegram refuses getUpdates while one is set). The token is not printed.
journalctl -u gris-watcher -n 20 --no-pager | grep -E "telegram links|subscribed owner"
#   "telegram links: polling @tryGrisbot for /start, /stop and /status (long polling, no webhook), 0 chat link(s)"
```

If the first command shows a URL, the bot has a webhook from somewhere else. I remove it with `deleteWebhook` (same form, `.../deleteWebhook`), then restart the watcher.

### 4b.3 The bot's texts (5 min)

In Telegram, @BotFather, for @tryGrisbot: `/setdescription`, `/setabouttext` and `/setcommands`, with the texts in `docs/telegram-bot.md`.

### 4b.4 Republish the dashboard (10 min)

Local (WSL Ubuntu), from `contracts/`, with my step 0 settings from `docs/deweb-steps.md`:

```bash
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --sender $ME
STAGE=site CIRCUITS=$CIRCUITS CIRCUIT_ID=$CIRCUIT_ID forge script script/DeWeb.s.sol --rpc-url $RPC --broadcast --slow --account gris-deployer --sender $ME
./script/check.sh deweb 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1
```

- The simulation must write `app.css` (2 chunks) and `app.js` (10 chunks), and say "already on chain" for the other files. That is **12 transactions**, gas only.
- Then the mirror, from the repo root: `vercel deploy --cwd dist/web --prod --yes --project trygris`, and `./script/check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 https://trygris.vercel.app/` from `contracts/` says ok for all five files.

### 4b.5 End to end: my own chat, gris-test.txt, a test alert (10 min)

The owner is Gris's own circuit `1.2.449`, which I hold, so it costs nothing.

1. **Check the file.** On desktop, open https://1-2-449.tapekit.org/#/check with a normal reload (F5, or close and reopen the tab; a hard reload breaks the DeWEB service worker) and paste the share link of `gris-test.txt`. It says "Alive".
2. **Subscribe with Telegram.** Open Alerts and tick **Also alert me on Telegram**. Then **Subscribe with my signature**: OKX Wallet, Gris deployer account, one signature. The page says "Subscribed" and shows **Open in Telegram** with `@tryGrisbot`.
3. **Link.** Within 30 minutes, tap Open in Telegram, then **Start**, on the Telegram account I want the alerts on. The bot answers: `Linked. You'll get Gris alerts for gris-test.txt here. Send /stop to unlink.`
   - If it says the link was not found, the watcher has not read the new subscription yet. It re-reads Gris's inbox when an unknown code arrives (at most every 20 seconds), so I wait a minute and tap Start again.
   - The droplet log shows `telegram: a chat linked to 1.2.449.tape (1 file)`, with no chat id.
4. **Status.** I send `/status`. It lists `gris-test.txt (1.2.449)`.
5. **A test alert.**

   Droplet (Ubuntu, over SSH as root):

   ```bash
   cd /opt/gris/app
   ( set -a; . /etc/gris/watcher.env; set +a; runuser -u gris -m -- node bin/gris-watcher.mjs --send-test-telegram )
   #   "1 linked chat(s); 1 test message(s) sent"
   ```

   It runs as the `gris` user so the link file stays the service's. My chat gets `Gris: test alert. This chat is linked for gris-test.txt. ...`. It only sends, and exits.
6. **Optional: the real path.** The video steps above (a release on relay2, the next epoch) now also send the dropped-record alert and the all-clear to this chat, next to the TapeRelay inbox.
7. **Unlink (optional).** `/stop` gives `Unlinked. ...`, and `/status` then says the chat is not linked. Tapping the same Open in Telegram link again says it was already used.

**What 4b proves:**
- the code travels only inside the sealed, signed subscription;
- the watcher links a chat only for a subscription it verified;
- the code works once, within 30 minutes;
- owner alerts reach the linked chat, and operator alerts stay on my own chat.

## Block 4c. Paid watching through x402 (about 40 min, Nov 28)

Pricing: checking a link is free, always. Each owner's first watched file is free; each extra file is 2 USD₮0 per 30 days. Three days before a paid file lapses the owner is warned, then Gris stops watching it. Nothing is ever deleted.

The owner signs one EIP-3009 authorization (no gas) on the Alerts page. It travels inside the sealed, signed subscription. The watcher:
1. checks it against its own requirements;
2. calls OKX's facilitator (`/api/v6/pay/x402/verify`, then `/settle` with `syncSettle` true);
3. confirms the USD₮0 Transfer to `GRIS_PAY_TO` on chain before crediting.

The only transactions in this block are the dashboard republish (4c.5), which I sign. The settle transactions are sent and paid for by OKX's facilitator.

### 4c.1 A new receive address (5 min)

In OKX Wallet, I make a **new** account for receiving USD₮0 on X Layer: not the deployer, not the watcher. I copy its address. That address is `GRIS_PAY_TO`.

### 4c.2 The OKX API key (5 min)

OKX Developer Portal (https://web3.okx.com/onchainos/dev-portal): I create an API key. I keep the API key, secret key and passphrase in my password manager. They go only into the droplet's env file, in 4c.4.

### 4c.3 Pull, test, set the receive address in the site, build (5 min)

Local (WSL Ubuntu), from the repo root:

```bash
git pull && npm ci && npm test
node -e 'const f="web/config.json";const c=JSON.parse(require("fs").readFileSync(f,"utf8"));c.payTo=process.argv[1];require("fs").writeFileSync(f,JSON.stringify(c,null,2)+"\n")' 0xMY_RECEIVE_ADDRESS
grep '"payTo"' web/config.json          # the address from 4c.1
npm run build:web                       # "signed features: ON"
git commit -am "Site: payTo is my receive address" && git push origin HEAD:main HEAD:ccr-729695e7-w7jtq3
```

The site shows the recipient to the owner before they sign. The watcher only credits payments to `GRIS_PAY_TO`, so a mismatch is refused, never paid to the wrong place.

### 4c.4 The four keys on the droplet, and the update (10 min)

First the code update, the same as 4.2 (archive, copy, `npm ci --ignore-scripts --omit=dev`, restart). It brings `@okxweb3/x402-core` 0.1.0, pinned.

Then the keys. Droplet (Ubuntu, over SSH as root). Each value is typed at a hidden prompt; nothing is echoed or kept in the shell history:

```bash
for k in OKX_API_KEY OKX_SECRET_KEY OKX_PASSPHRASE GRIS_PAY_TO; do
  read -rs -p "$k: " v; echo
  sed -i "/^$k=/d" /etc/gris/watcher.env
  printf '%s=%s\n' "$k" "$v" >> /etc/gris/watcher.env
  unset v
done
chmod 600 /etc/gris/watcher.env
for k in OKX_API_KEY OKX_SECRET_KEY OKX_PASSPHRASE GRIS_PAY_TO; do printf '%s set: ' "$k"; grep -c "^$k=." /etc/gris/watcher.env; done   # each prints 1; no value is shown
systemctl restart gris-watcher
journalctl -u gris-watcher -n 30 --no-pager | grep -E "payments:|preflight"
#   "payments: on", and the preflight line ends with "payments: on"
```

If it says `payments: off (...)`, the reason names what is missing or that the USD₮0 check on chain failed. It never shows a value.

Capacity is optional: `GRIS_MAX_FILES` (default 2000) caps watched files across all owners, and a plan counts as its full cap. It is not a secret, so a plain line is fine: `echo 'GRIS_MAX_FILES=2000' >> /etc/gris/watcher.env`. `--show-payments` prints how much of it is committed.

On its first read after this update, the watcher builds its ledger (`/opt/gris/data/watching.json`) from the subscriptions in Gris's inbox, oldest first. Each owner's earliest file becomes their free file.

### 4c.5 Republish the dashboard (10 min)

Same as 4b.4: the DeWEB site stage (simulation, then broadcast with the `gris-deployer` keystore), `check.sh deweb`, the Vercel deploy and `check.sh mirror`. The simulation must write `app.css` (2 chunks), `app.js` (10) and `config.json` (1): **13 transactions**, gas only. That covers paid watching and the App plans together.

### 4c.6 End to end: a paid extra file (15 min)

1. **A second file.** In the TapeRelay console (Gris deployer, app `1.2.449`), I upload a second small file and copy its share link. `gris-test.txt` stays the free file.
2. **Funds for the test.** The wallet account that holds `1.2.449` (the Gris deployer) needs 2 USD₮0 on X Layer. It needs no OKB for this, because the payer pays no gas.
3. **Subscribe and pay.** I open https://1-2-449.tapekit.org/#/check with a normal reload and check the second file. Then:
   1. on Alerts, I tick "This is an extra file: pay 2 USD₮0 for 30 days" and read the line under it: 2 USD₮0, USDT0 on X Layer, to my receive address;
   2. **Subscribe with my signature**: one signature for the session, then one EIP-712 signature for the payment;
   3. the page says "Subscribed", and that the payment goes through when Gris reads it.
4. **Within 5 minutes:**
   - the TapeRelay inbox (and Telegram, if linked) gets `Paid: 2 USD₮0 for <file>. Gris watches it until <date>. Transaction on X Layer: 0x...`;
   - the tx on OKLink shows a USD₮0 transfer from the deployer to my receive address.
5. **Read back.** Droplet (Ubuntu, over SSH as root):

   ```bash
   cd /opt/gris/app
   ( set -a; . /etc/gris/watcher.env; set +a; runuser -u gris -m -- node bin/gris-watcher.mjs --show-payments )
   #   one line: file hash, label, payer, 2 USD₮0, tx hash, paid until
   ```

6. **A refusal, for comparison (optional).** I subscribe a third file without ticking the box. The inbox gets "... is an extra file: watching it costs 2 USD₮0 for 30 days. Your free file is gris-test.txt. ..." and nothing is charged.

## Block 5. Ship (Dec 4 to 6)

The full final checklist, with a pass or fail box per line, is `docs/acceptance.md`.

- [ ] Final video pass (`video/NOTES.md`):
  - recapture with real mainnet records;
  - the alert scene as a sequence;
  - under 2:30;
  - voiceover from ElevenLabs into `video/public/vo/`;
  - render.

  **3 to 4 hours, Dec 4 to 5**
- [ ] Fill the README evidence table with the transaction links. **20 min**
- [ ] Secret scan of the full history again (README, "Secret scan"). It must say "no leaks found". **5 min**
- [ ] Make the repo public on GitHub. **2 min, Dec 5**
- [ ] Post the launch post on X with the video (`docs/submission.md`). **10 min**
- [ ] `check.sh watcher <scorecard>` shows at least 7 days of records, with no long gaps. **2 min**
- [ ] Submit the form (`docs/submission.md`). **30 min, Dec 6, a day early**
