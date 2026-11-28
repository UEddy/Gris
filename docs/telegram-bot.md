# @tryGrisbot: BotFather texts

Paste these in BotFather (Telegram, @BotFather), for the bot @tryGrisbot. Limits are from the Bot API (core.telegram.org/bots/api): the description is 0 to 512 characters, the short description 0 to 120, and each command 1 to 32 lowercase letters, digits or underscores with a description of 1 to 256 characters.

## /setdescription (what a new user sees before pressing Start, 338 characters)

```
Gris alerts for files on TapeRelay. Link this chat from the Gris dashboard: subscribe to a file with "Also alert me on Telegram" ticked, sign once, then tap Open in Telegram. You will hear here when a copy is lost, a node stops recording a block, or a node your app uses is in trouble. /status shows what this chat gets. /stop unlinks it.
```

## /setabouttext (the short description, 98 characters)

```
Alerts when your TapeRelay files lose a copy or a record. Linked from the Gris dashboard, one tap.
```

## /setcommands

```
status - What this chat gets alerts for
stop - Unlink this chat from Gris alerts
```

`/start` is not listed: it only works through the dashboard's link, which carries the one-time code.

## Settings to leave alone

- No webhook. The watcher reads updates by long polling, and Telegram refuses `getUpdates` while a webhook is set. `docs/pc-day.md` has the read-only check.
- Group privacy stays on, and the bot is not added to groups: it answers private chats only.
