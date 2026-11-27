# Fast mirror on Vercel

The canonical dashboard is the copy served from chain on DeWEB: **https://1-2-449.tapekit.org/**. That stays the project URL everywhere (README, submission, X). Vercel is listed only as the mirror.

The mirror is the same `dist/web` folder, byte for byte:
- there is no build on Vercel;
- there is no `vercel.json` and no `package.json` in the folder;
- there is no Vercel-only code.

The page reads `canonical` and `mirror` from its own `config.json`. When it is opened at the mirror address, it shows a note at the top and a footer that link the DeWEB site. On DeWEB, the footer has a "Fast mirror" link. `./script/check.sh mirror` proves the mirror serves the on-chain files: it compares the sha256 of each file fetched from Vercel with the sha256 the DeWEB registry holds.

Cost: Vercel's free Hobby plan. Nothing is paid, nothing is signed with a wallet, and no key goes into the repo. The Vercel login token stays in the CLI's own config on my PC.

## The CLI version

I use `vercel@67.0.0`. It is the `latest` dist-tag on npm, published 2026-11-25 (`npm view vercel dist-tags`). Its `engines` field asks for Node `>= 20`.

The commands below follow Vercel's docs:
- install: `npm i -g vercel` ([CLI overview](https://vercel.com/docs/cli));
- `vercel login` ([login](https://vercel.com/docs/cli/login));
- `vercel project create` ([project](https://vercel.com/docs/cli/project));
- `vercel deploy --prod --yes --project` and `--cwd`, checked against `vercel --help`, `vercel project --help` and `vercel deploy --help` of 67.0.0 ([deploy](https://vercel.com/docs/cli/deploy), [global options](https://vercel.com/docs/cli/global-options)).

A plain folder with no `package.json` and no `vercel.json` is deployed as static files without a build step (the deploy page, "eligible static deployments"). `cleanUrls` is off by default ([vercel.json](https://vercel.com/docs/project-configuration/vercel-json)), so `/app.js` and `/config.json` are served at those exact paths.

## Steps

### 1. Install the CLI and log in (once)

Local (WSL Ubuntu):

```bash
node --version                     # v20 or newer
npm i -g vercel@67.0.0
vercel --version                   # 67.0.0
vercel login                       # opens the browser; I log in to my own Vercel account
```

### 2. Build the same files that go to DeWEB

Local (WSL Ubuntu), from the repo root:

```bash
git pull
npm ci
npm run build:web                  # must say "signed features: ON (signing code included)"
grep -E '"canonical"|"mirror"' dist/web/config.json
#   "canonical": "https://1-2-449.tapekit.org/",
#   "mirror": "https://trygris.vercel.app/"
ls -a dist/web                     # index.html app.css app.js config.json network.json, and nothing else
```

### 3. Create the project and deploy

The Vercel project is `trygris` (lowercase, as Vercel requires), so the mirror is https://trygris.vercel.app/. In prose I write it tryGris, like the X handle.

Local (WSL Ubuntu), from the repo root:

```bash
vercel project create trygris
vercel deploy --cwd dist/web --prod --yes --project trygris
```

The last line prints the production URL. If it is not `https://trygris.vercel.app` (the name can be taken), I do three things:
1. I put the printed URL in `"mirror"` in `web/config.json`.
2. I run `npm run build:web` again.
3. I run the deploy line again.

The mirror must carry the same `config.json` as DeWEB, so this happens before step 4.

`--project` deploys without linking the folder (`vercel deploy --help`), so nothing is added to `dist/web`. If the CLI asks about build settings, I choose "Other" with no build command: the folder is already the site.

### 4. Publish the same build to DeWEB

This is the normal dashboard update in `docs/deweb-steps.md`, step 2: the simulation, then the broadcast I sign with the `gris-deployer` keystore. Only files that changed are written again. It is what puts the "Fast mirror" link on the DeWEB site.

Then:

```bash
cd contracts
./script/check.sh deweb  0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1
./script/check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 https://trygris.vercel.app/
```

The `mirror` stage prints one line per file: "ok `<file>` on the mirror matches the copy on chain". A STOP means the two copies differ, so I redeploy the same `dist/web` to whichever side is behind.

### Later updates

Every dashboard change goes to DeWEB first, then the same `dist/web` goes to Vercel with the deploy line from step 3, and `check.sh mirror` confirms the copies match.
