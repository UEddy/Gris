// Alerts: always to the watcher's own log; to Telegram when TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID are set.
// The token is read from the environment only. It never goes into a log line, a file or an error message.
/** zh: the same alert in Simplified Chinese, for owners whose subscription said zh-CN (operators always get `text`). */
import { both } from '../i18n/messages.ts';
export type Alert = { at: string; kind: string; text: string; file?: string; node?: string; owner?: string; zh?: string };   // owner: for billing messages to one owner   // file: the root hash, for copy alerts; node: the host, for node alerts
export type AlertSink = (a: Alert) => Promise<void>;

/** Whether Telegram alerts can be sent, and if not, which variables are missing or empty. Never shows a value. */
export function telegramStatus(env: NodeJS.ProcessEnv): { on: boolean; missing: string[] } {
  const missing = ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'].filter((k) => !String(env[k] ?? '').trim());
  return { on: missing.length === 0, missing };
}

export function telegramSink(env: NodeJS.ProcessEnv = process.env, f: typeof fetch = fetch, api = 'https://api.telegram.org'): AlertSink | null {
  if (!telegramStatus(env).on) return null;
  const token = env.TELEGRAM_BOT_TOKEN!.trim(), chat = env.TELEGRAM_CHAT_ID!.trim();
  return async (a) => {
    try {
      const r = await f(`${api}/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: `Gris: ${a.text}`, disable_web_page_preview: true }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) console.error(`telegram: HTTP ${r.status}`);
    } catch { console.error('telegram: request failed'); }
  };
}

/**
 * Shortens alert and log text to at most `max` characters without cutting an address, a hash or a word in half:
 * it cuts at the last space before the limit and adds "…". A single token longer than `max` is kept whole.
 */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.lastIndexOf(' ', max - 1);
  return (cut > 0 ? t.slice(0, cut) : t.split(' ')[0]).replace(/[\s,;:(]+$/, '') + ' …';
}

/** Changes worth telling the owner about, compared with the last epoch. */
export function diffAlerts(prev: { verdicts: Record<string, string>; copies: Record<string, number> } | null, now: { verdicts: Record<string, string>; copies: Record<string, number>; labels: Record<string, string> }): Array<{ kind: string; text: string; zh: string; file?: string; node?: string }> {
  const out: Array<{ kind: string; text: string; zh: string; file?: string; node?: string }> = [];
  const t = (m: { en: string; zh: string }) => ({ text: m.en, zh: m.zh });
  for (const [host, v] of Object.entries(now.verdicts)) {
    const before = prev?.verdicts[host];
    if (before && before !== v) out.push({ kind: 'verdict', node: host, ...t(both('verdictNow', host, v, before)) });
    else if (!before && v !== 'healthy') out.push({ kind: 'verdict', node: host, ...t(both('verdictIs', host, v)) });
  }
  for (const [file, c] of Object.entries(now.copies)) {
    const before = prev?.copies[file];
    if (before !== undefined && c < before) out.push({ kind: 'copies', file, ...t(both('copiesLost', now.labels[file] ?? file, c, before)) });
    else if (before === undefined && c < 2) out.push({ kind: 'copies', file, ...t(both('copiesLow', now.labels[file] ?? file, c)) });
  }
  return out;
}
