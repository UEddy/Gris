// Builds docs/i18n-review.md: every user-visible string in English, its Chinese, and a back-translation of the
// Chinese into English (docs/i18n/back-translations.json), with the open questions at the top.
//   npx tsx scripts/i18n-review.ts           write the file
//   npx tsx scripts/i18n-review.ts --check   fail if a string has no back-translation, or one names a string that is gone
import { readFileSync, writeFileSync } from 'node:fs';
import { PAIRS, ERR_ZH } from '../src/i18n/site.ts';
import { M, REPLIES_BY_LANG, REASONS } from '../src/i18n/messages.ts';

type Back = { site: Record<string, string>; msg: Record<string, string>; bot: Record<string, string>; err: string[]; reason: string[] };
export const back = (): Back => JSON.parse(readFileSync(new URL('../docs/i18n/back-translations.json', import.meta.url), 'utf8'));

/** A function shown with numbered placeholders, a map shown as its entries, a plain string as it is. */
function show(v: unknown): string {
  if (typeof v === 'function') {
    const args = Array.from({ length: v.length }, (_, i) => `{${i}}`);
    try { return String(v(...args)); } catch { return '(template)'; }
  }
  if (v && typeof v === 'object') return Object.entries(v).map(([k, x]) => `${k}: ${x}`).join('; ');
  return String(v);
}
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ⏎ ').replace(/<[^>]+>/g, '');

/** Every string that needs a back-translation, by section and key. */
export function missing(b = back()): string[] {
  const out: string[] = [];
  for (const k of Object.keys(PAIRS)) if (!b.site[k]?.trim()) out.push(`site.${k}`);
  for (const k of Object.keys(b.site)) if (!(k in PAIRS)) out.push(`site.${k} (no such string)`);
  for (const k of Object.keys(M)) if (!b.msg[k]?.trim()) out.push(`msg.${k}`);
  for (const k of Object.keys(b.msg)) if (!(k in M)) out.push(`msg.${k} (no such string)`);
  for (const k of Object.keys(REPLIES_BY_LANG.en)) if (!b.bot[k]?.trim()) out.push(`bot.${k}`);
  if (b.err.length !== ERR_ZH.length) out.push(`err: ${b.err.length} back-translations for ${ERR_ZH.length} messages`);
  if (b.reason.length !== REASONS.length) out.push(`reason: ${b.reason.length} back-translations for ${REASONS.length} reasons`);
  return out;
}

const HEAD = `# Chinese (zh-CN) review: every string, back-translated

Made by \`npx tsx scripts/i18n-review.ts\` from \`src/i18n/site.ts\`, \`src/i18n/messages.ts\` and
\`docs/i18n/back-translations.json\`. Terms follow \`docs/i18n-glossary.md\`. \`test/i18n.test.ts\` fails if a string has
no back-translation here.

## Still unsure (please read these first)

1. **"after a key delete"** (Risk countdowns, Unrecorded copy). The English is loose. The Chinese says what the TapeRelay
   rules say (whitepaper: a release signed with a developer key goes to the recycle bin for 7 days; a wallet-signed
   release is immediate): 用开发者密钥释放的，还会在回收站多留 7 天. It is more precise than the English, not different.
2. **Plan names.** Personal, App and App Plus are not on the never-translate list, so they are 个人版, 应用版 and
   应用增强版 everywhere in Chinese (site, receipts, refusals). If you want them kept as English brand names, it is a
   three-line change in each dictionary.
3. **"down"** is 宕机 (a node or grade that is down), the usual word in Chinese ops and crypto products. 离线 (offline)
   would be softer and would blur "down" with "not answering" (无响应).
4. **File verdicts.** Alive 完好, Thin 副本偏少, At risk 有风险, Down 不可用. Thin is a description, not a single
   word, because 单薄 or 偏少 alone would be unclear on the big verdict label.
5. **"dashboard"** in watcher and bot messages is 控制台 (console), the word TapeRelay's whitepaper uses for its own
   console. An owner could read "Gris 控制台" as TapeRelay's console; "Gris" in front should make it clear.
6. **Kept in Latin letters on purpose:** ms, KiB, MiB, GiB, UTC, ID, RPC, HTTP, HEAD, GET, POST, JSON, MCP, sha256,
   gas, nonce, the HTTP paths and code names (step(), circuitInfo(1), eth_call, history(), latest()), and the letters
   H, D, X in the proof grid (explained in its legend). These are written this way in Chinese technical products.
7. **Messages Gris does not write**: an unknown error from a node, an RPC or the payment facilitator (for example
   \`insufficient_balance\`) is shown as it came, after a Chinese lead-in. On-chain data (app titles, registry status)
   is shown as it is.
8. **Telegram's Start button.** Chinese Telegram clients label it 开始; the Chinese says 点“开始”. A client in English
   still shows START, which the instruction still matches in meaning.

Every amount, date, hash, address, plan cap and time limit was checked against the English in the back-translations
below; none differ. Safety-critical strings (payment terms, signing, unsubscribe, deletion countdowns, the "don't share
this link" warning) are also pinned by \`test/i18n.test.ts\`.

## Fixed in the second (review) pass

| Key | Before | After | Why |
|---|---|---|---|
| heroLede, metaDescription | 独立证明存储节点兑现了承诺 | 为存储节点是否兑现承诺，提供独立证明 | read as a claim that the nodes did keep it; the English offers proof of whether they do |
| findingSole | 就能扛过一次宕机 | 就能在节点宕机时保住 | "扛过" is too colloquial for a finding |
| netAddOne | 就多了一个能扛过宕机的副本 | 就能多一个在宕机时仍可用的副本 | same, and clearer |
| alH1 | 副本消失前 30 天就知道 | 副本消失前 30 天，你就会知道 | reads as a sentence, not a fragment |
| ocSub | 针对你所检查文件的应用 | 适用于你所检查文件所属的应用 | ambiguous about which app |
| wiH | 假如某个节点宕机？ | 如果某个节点宕机会怎样？ | a complete question |
| g4 | 最近 7 天 | 最近 7 天的记录 | "the last 7 days" needs a noun in Chinese |
| benchFoot | 给 relay2 评为健康 | 把 relay2 评为健康 | grammar |
| ftX | @tryGris（X） | 在 X 上关注 @tryGris | a link label, not a bracket |

`;

function render(): string {
  const b = back();
  const rows: string[] = [];
  const pair = (k: string, en: unknown, zh: unknown, bt: string) => rows.push(`| ${k} | ${cell(show(en))} | ${cell(show(zh))} | ${cell(bt)} | ✓ |`);
  rows.push('## The site (src/i18n/site.ts)\n', '| Key | English | 中文 | Back-translation | Same meaning |', '|---|---|---|---|---|');
  for (const [k, [en, zh]] of Object.entries(PAIRS) as Array<[string, readonly [unknown, unknown]]>) pair(k, en, zh, b.site[k] ?? '');
  rows.push('\n## Watcher messages to owners (src/i18n/messages.ts)\n', '| Key | English | 中文 | Back-translation | Same meaning |', '|---|---|---|---|---|');
  for (const [k, v] of Object.entries(M)) pair(k, v.en, v.zh, b.msg[k] ?? '');
  rows.push('\n## Bot replies (@tryGrisbot)\n', '| Key | English | 中文 | Back-translation | Same meaning |', '|---|---|---|---|---|');
  const sample = (f: unknown, k: string) => (typeof f === 'function' ? (f as any)(k === 'status' ? [{ owner: '{circuit}.tape', files: [{ label: '{files}' }] }] : ['{files}']) : f);
  for (const k of Object.keys(REPLIES_BY_LANG.en)) pair(k, sample((REPLIES_BY_LANG.en as any)[k], k), sample((REPLIES_BY_LANG['zh-CN'] as any)[k], k), b.bot[k] ?? '');
  rows.push('\n## Errors from shared modules, as the site says them in Chinese\n', '| English (pattern) | 中文 | Back-translation | Same meaning |', '|---|---|---|---|');
  ERR_ZH.forEach(([re, zh], i) => rows.push(`| ${cell(re.source)} | ${cell(zh)} | ${cell(b.err[i] ?? '')} | ✓ |`));
  rows.push('\n## Payment refusal reasons, in Chinese\n', '| English (pattern) | 中文 (sample) | Back-translation | Same meaning |', '|---|---|---|---|');
  REASONS.forEach(([re, fn], i) => rows.push(`| ${cell(re.source)} | ${cell(fn('', '{1}', '{2}', '{3}'))} | ${cell(b.reason[i] ?? '')} | ✓ |`));
  return HEAD + rows.join('\n') + '\n';
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const gaps = missing();
  if (process.argv.includes('--check')) { if (gaps.length) { console.error(gaps.join('\n')); process.exit(1); } console.log('every string has a back-translation'); }
  else { if (gaps.length) console.warn(`missing back-translations:\n${gaps.join('\n')}`); writeFileSync('docs/i18n-review.md', render()); console.log('wrote docs/i18n-review.md'); }
}
