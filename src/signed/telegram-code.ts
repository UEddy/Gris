// Shared by the dashboard and the watcher: the bot, the one-time link code and the deep link.
// Telegram (core.telegram.org/bots/features#deep-linking): the start parameter can be up to 64 characters, and only
// A-Z, a-z, 0-9, _ and - are allowed. 32 random bytes in base64url without padding are 43 such characters (256 bits).
export const BOT_USERNAME = 'tryGrisbot';
export const TG_CODE_RE = /^[A-Za-z0-9_-]{43}$/;

export function newLinkCode(random: (b: Uint8Array<ArrayBuffer>) => Uint8Array = (b) => { crypto.getRandomValues(b); return b; }): string {
  const bytes = random(new Uint8Array(new ArrayBuffer(32)));
  let bin = '';
  for (const x of bytes) bin += String.fromCharCode(x);
  const code = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (!TG_CODE_RE.test(code)) throw new Error('link code has the wrong shape');
  return code;
}

export const deepLink = (code: string) => `https://t.me/${BOT_USERNAME}?start=${code}`;
