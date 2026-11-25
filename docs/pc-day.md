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
  - the check stays off until `after-mainnet` has put the scorecard in `web/config.json` and that commit is on the default branch. GitHub only runs scheduled workflows from the default branch;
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

## Block 4. Signed features and alerts (about 45 min, after the spikes pass)

- [ ] DeWEB step 3 with the droplet's key:
  - on the droplet: `new-box-key.mjs`;
  - locally: `deweb-discovery.mjs` with `--box-key`, then the `discovery` stage;
  - `check-identity.mjs` must say `ok`.

  This replaces the key the console set for spike 8. **15 min**
- [ ] I switch `SIGNED_FEATURES` to `true` in `src/signed/flag.ts`, with any fixes the spikes asked for. The tests must pass. Then `npm run build:web` (about 12 transactions now). **10 min**
- [ ] Republish the dashboard: DeWEB step 2 again. Only the changed files are written. **10 min**
- [ ] Alerts by circuit message:
  - a new developer key for Gris's circuit with only "send messages" and "receive messages";
  - onto the droplet at a hidden prompt, with `GRIS_CIRCUIT` and `GRIS_DASHBOARD_URL` (DeWEB steps, "After this");
  - restart.

  **10 min**
- [ ] Test it end to end with a file of my own: "Subscribe with my signature" on the dashboard. The watcher log then shows "1 subscribed owner(s)". **10 min**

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
