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

## How a chat is linked and unlinked

- **Linked** by `/start <code>`, where the code (256 bits) came inside an accepted, signature-verified subscription. It works once, for 30 minutes. Whoever opens the link first gets the alerts, so the dashboard says "Don't share it" next to the button.
- **Unlinked** by `/stop` in that chat (that chat only), by the owner's signed **Unlink all Telegram chats** (`gris/telegram-unlink/v1`: every chat linked to that owner, watching continues), by the owner's signed **Unsubscribe** (the same, and watching stops), or when a chat blocks the bot.
- A chat removed by its owner gets one last message: "This chat was unlinked by the owner of <circuit>." The owner gets "Unlinked N Telegram chat(s). Watching continues." in their TapeRelay inbox.
- `/status` lists only what this chat gets. No reply ever shows another chat or a chat id, and the watcher's log says "telegram: N chat(s) unlinked by owner <circuit>", never a chat id.

Which alert goes to which chat: README, "How Telegram alerts reach the right person".

## Languages

- Replies to `/start`, `/stop` and `/status` are in Simplified Chinese when the sender's Telegram `language_code` starts with `zh`, and in English otherwise.
- Alerts, receipts and goodbyes in a linked chat follow the owner's language (the `lang` in their signed subscription; missing means English).
- BotFather has a separate description per language (`/setdescription`, then choose the language). Chinese texts to paste for `zh`:

```
Gris 为 TapeRelay 上的文件发送提醒。请在 Gris 控制台绑定此聊天：订阅文件时勾选“同时通过 Telegram 提醒我”，签名一次，然后点击“在 Telegram 中打开”。当副本丢失、节点不再记录某一块，或你的应用使用的节点出现问题时，你会在这里收到提醒。/status 查看此聊天会收到什么，/stop 解除绑定。
```

```
当你在 TapeRelay 上的文件丢失副本或记录时提醒你。在 Gris 控制台绑定，只需点一下。
```

Commands for `zh` (`/setcommands`, then choose the language):

```
status - 此聊天会收到哪些提醒
stop - 解除此聊天与 Gris 提醒的绑定
```

## Settings to leave alone

- No webhook. The watcher reads updates by long polling, and Telegram refuses `getUpdates` while a webhook is set. `docs/pc-day.md` has the read-only check.
- Group privacy stays on, and the bot is not added to groups: it answers private chats only.
