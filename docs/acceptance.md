# Acceptance: the last checks before I submit (Dec 4 and 5)

I run every line on the live product, not on my laptop's build. I tick pass or fail for each. Any fail gets fixed and the line is checked again before Dec 6.

- Devices:
  - **Phone:** my Android phone, Chrome;
  - **Desktop:** Chrome on Windows, window at least 1280 px wide.
- Links:
  - **Live link:** the DeWEB link `https://<circuit id>-2-<processor index>.tapekit.org/`;
  - **Explorer:** `https://www.oklink.com/x-layer/...`.

## 1. Every screen and state, from the live DeWEB link

Theme: the switch in the top right. I check each screen in dark and in light.

| # | Check | How I check it | Phone | Desktop |
|---|---|---|---|---|
| 1.1 | The site loads from chain | Open the live link in a private window. The Gris header appears, and the status in the top right says "5 of 5 nodes answering" (or names the node that is not). | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.2 | Home | The definition, the live finding ("2 of 25 apps..."), both buttons, and the square grid with its caption. No text cut off, no sideways scrolling. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.3 | Network | The two single-node apps come first. Tap each relay in "what if a node goes down": the numbers and the grid change. App names show, with circuit ids under them. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.4 | Check a link: Alive | Paste the English whitepaper link from the README. "Alive" within about 15 s, the coverage map, the risk countdowns with real dates. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.5 | Check a link: bad input | Paste `hello`, then a share link with its `#k=` part cut off. Each gives a plain error, not a crash or a blank page. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.6 | Check a link: a manifest hash | Paste `<hash>@1.2.0` for the Chinese whitepaper's manifest, if I have one; otherwise skip and note it. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.7 | Nodes | "5 of 5 healthy" (or the truth), graded by circuit `#<circuit id>`, epochs counted from the first mainnet record, the gap count matches `check.sh watcher`. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.8 | Alerts | The timeline, the phone message, the repair rows. The "example data" label is gone once signed checks are on. The live cutoff line is there. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.9 | States page (`#/states`) | Every designed state renders, labelled as examples: the cell legend, the grades, empty, "Could not check this link" and "Reading the nodes". | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.10 | Light theme | Lines 1.2 to 1.9 again in light. The highlighted grid columns, red cells and warnings are readable. | ☐ pass ☐ fail | ☐ pass ☐ fail |
| 1.11 | Phone layout | Bottom tabs work. The legend folds into "what the squares mean". Nothing overlaps the tabs. | ☐ pass ☐ fail | n/a |
| 1.12 | Signed buttons | "Repair with my signature" and "Subscribe with my signature" open my wallet (OKX Wallet extension on desktop, OKX Wallet's browser on the phone). Cancelling leaves a plain "Stopped" line. | ☐ pass ☐ fail | ☐ pass ☐ fail |

## 2. The live system

| # | Check | How I check it | Result |
|---|---|---|---|
| 2.1 | 7 days of records | `contracts/script/check.sh watcher <scorecard>`: at least 168 batches since the first record, and the first record at least 7 days before the deadline. | ☐ pass ☐ fail |
| 2.2 | No long gaps | The same output and the Nodes page: gaps are few and short. Each one has a line in the watcher's log saying why. | ☐ pass ☐ fail |
| 2.3 | Telegram self-alerts | The 09:00 Lagos summary arrived every day since the watcher went live. Its numbers match `check.sh watcher`. | ☐ pass ☐ fail |
| 2.4 | Watcher health | On the droplet: `curl -s http://127.0.0.1:8787/health` says `"ok":true`, `"telegram":"on"` and `"circuitMessages":"on"`, and `systemctl is-enabled gris-watcher` says enabled. The startup log has no "WARNING: Telegram alerts are OFF" line. | ☐ pass ☐ fail |
| 2.4b | Dead-watcher check | GitHub, Actions, "dead-watcher check": every run that GitHub did schedule is green and says "Alive" (GitHub runs the schedule far less often in practice than hourly, so the count of runs is not the test). A manual run today is green. | ☐ pass ☐ fail |
| 2.5 | Watcher gas | The balance is above 0.002 OKB and covers the days to the deadline. | ☐ pass ☐ fail |
| 2.6 | Gris's identity | `node scripts/check-identity.mjs <Gris circuit>` says `ok`: the holder is the deployer, the 3 nodes, and the encryption key. | ☐ pass ☐ fail |

## 3. Real alert and real repair, captured for the video

The video needs both of these on mainnet, with signed features on, on a test file of my own.

| # | Check | How I check it | Result |
|---|---|---|---|
| 3.1 | A real alert | On my own test file in `1.2.449`, already subscribed (Block 4.9):<br>- release its record on one node (TapeRelay console delete on that node, or the spike script with `--target` inside the spike guard's window);<br>- run "Check a link" and "Repair with my signature" on the dashboard: the signed listing shows the missing record and its 30-day deletion countdown;<br>- the Gris Action in a repo of mine, with my CI key, flags the same record on its next run.<br>I screen-record the dashboard on the phone. The watcher's keyless check cannot see a dropped record, because released bytes stay readable (spike 3). That is why this path is signed. | ☐ pass ☐ fail |
| 3.2 | A real repair | "Repair with my signature" on the dashboard. The result lines show the nodes' answers, and the next check shows every block recorded. I screen-record it. | ☐ pass ☐ fail |
| 3.3 | Nothing watched was touched | The test file is not in `config/targets.json`. The whitepapers stayed healthy on the scorecard through 3.1 and 3.2. | ☐ pass ☐ fail |

## 4. Contracts and evidence

| # | Check | How I check it | Result |
|---|---|---|---|
| 4.1 | Scorecard source verified | The scorecard's explorer page shows a "Contract" tab with source (standard JSON input from `docs/mainnet-steps.md`, step 4). | ☐ pass ☐ fail |
| 4.2 | Verdict circuit on chain | `check.sh circuit <circuits> <tapeout tx>` prints `5 3 2 27`, healthy for a clean round, and degraded for one unreachable round. | ☐ pass ☐ fail |
| 4.3 | Every README number links to its proof | Go through the README top to bottom. Each number links to a transaction, a node response or a file, and each link opens on the right thing:<br>- the gas per epoch;<br>- 25 apps and 2 on relay1;<br>- 128 rows;<br>- 16 of 16;<br>- the addresses;<br>- the record count. | ☐ pass ☐ fail |
| 4.4 | The evidence table is complete | No `<...>` placeholder is left in the README or `docs/submission.md`: `grep -n "<[a-z]" README.md docs/submission.md` shows none of them. | ☐ pass ☐ fail |

## 5. The repo

| # | Check | How I check it | Result |
|---|---|---|---|
| 5.1 | Quick start from a fresh clone | In a new folder on Windows (PowerShell) and in WSL: the three quick-start lines from the README, exactly as written. Under 60 seconds to "3 healthy copies of 3 expected". | ☐ pass ☐ fail |
| 5.2 | Tests from a fresh clone | `npm ci --ignore-scripts && npm test && npm run typecheck` pass. | ☐ pass ☐ fail |
| 5.3 | Clean secret scan | `gitleaks git . --log-opts="--all" --redact -c .gitleaks.toml` says "no leaks found", run on the final commit. | ☐ pass ☐ fail |
| 5.4 | Nothing private tracked | `git ls-files` shows no `.env`, `.trkb`, keystore or `watcher.env` (only `watcher.env.example`). | ☐ pass ☐ fail |
| 5.5 | No attribution and first person | No "Co-Authored-By" or tool attribution in `git log` or in any file. The README and docs read as "I". | ☐ pass ☐ fail |
| 5.6 | Repo public | The repo is public on GitHub. A logged-out browser opens it and the README shows. | ☐ pass ☐ fail |

## 6. The same words everywhere

The definition is: **"Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise."**

| # | Check | How I check it | Result |
|---|---|---|---|
| 6.1 | README | The first line is exactly the definition. | ☐ pass ☐ fail |
| 6.2 | Site | The home page and the header subtitle use the same words. | ☐ pass ☐ fail |
| 6.3 | Form | The elevator pitch in the form is the definition, word for word (copy it from `docs/submission.md`). | ☐ pass ☐ fail |
| 6.4 | X | On [@tryGris](https://x.com/tryGris): the launch post opens with the definition's first sentence, the bio matches, and the avatar and banner are the `brand/` dark versions. | ☐ pass ☐ fail |
| 6.5 | Video | It ends on "Gris. The availability layer for decentralized storage." | ☐ pass ☐ fail |
| 6.6 | Addresses and links agree | The processor, circuit id, scorecard and DeWEB link are the same in:<br>- the README;<br>- `docs/submission.md`;<br>- the form;<br>- the X post;<br>- the video. | ☐ pass ☐ fail |

## 7. Submit

| # | Check | How I check it | Result |
|---|---|---|---|
| 7.1 | The video | Under 2:30, with voiceover. It plays from the link in a logged-out browser. | ☐ pass ☐ fail |
| 7.2 | The form | Every field from `docs/submission.md` filled, and the personal fields too. Submitted on Dec 6, and the confirmation saved. | ☐ pass ☐ fail |
