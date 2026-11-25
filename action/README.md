# Gris record check (GitHub Action)

Checks your TapeRelay files from your own CI, on a schedule you choose. It tells you when a copy goes missing, a node takes a file down (451), or a record is there but its bytes cannot be read, well before the deletion rules remove anything.

## Read this before you add a key

**TapeRelay has no read-only scope.** To list which objects are recorded under your circuit, a key needs the "store and read files" scope (`objects`). That same scope can also upload and claim. So a key you give this Action can write to your storage.

What I recommend:

- Create a **dedicated developer key** just for this Action, on the console's Keys page. Do not reuse your backend's key.
- Tick only **"store and read files"**. Never tick "delete files" for CI.
- Give it the **shortest expiry** that works for you (the console allows up to 366 days; 30 days is a good default), and put a reminder in your calendar to rotate it.
- Store it as a **repository secret** (Settings, Secrets and variables, Actions), for example `TAPERELAY_CI_KEY`. It stays in your repo. Gris never sees it, and the Action masks it in every log line.
- If you ever think it leaked, **revoke it** on the Keys page at once.

Without a key, the Action still checks availability (is every object present on every node, at the right size, with the right hash), which needs no key at all.

## Status

Signed record checks are **on** since my keyed tests passed on mainnet on Nov 25 (release is per node, repair restores records, and released bytes stay readable, so only the signed listing shows a dropped record). With a key, the Action lists your records with the official `checkReplicas`, signed inside the runner. This is the check that warns you within the 30-day window when a node stops recording a block. Availability checks need no key.

## Use

```yaml
name: Gris
on:
  schedule: [{ cron: "17 */6 * * *" }]   # every 6 hours
  workflow_dispatch:
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: UEddy/Gris/action@main
        with:
          files: |
            https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs
          min-copies: 2
          # developer-key: ${{ secrets.TAPERELAY_CI_KEY }}   (optional, read the section above first)
```

The job fails when a file has fewer healthy copies than `min-copies`, and writes a table to the job summary.

Note: a share link carries its file key after `#k=`. Anyone who can read your workflow file can open that file. Put private links in a secret too.
