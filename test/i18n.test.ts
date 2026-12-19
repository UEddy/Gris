// The Chinese (zh-CN) version: every key in both languages, nothing empty, no dashes, language choice, and every owner
// message template within the TapeRelay body limit and Telegram's message limit, in both languages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAIRS, EN, ZH, detectLang, ERR_ZH } from '../src/i18n/site.ts';
import { M, REPLIES_BY_LANG, reasonZh, replyLangOf, textFor, both } from '../src/i18n/messages.ts';
import { ALERT, MAX_BODY_BYTES, bodyBytes, checkSubscription, packSubscription, SUBSCRIBE } from '../src/signed/messages.ts';

const DASHES = /[\u2014\u2013]/;   // em dash (U+2014; the Chinese double dash is two of them) and en dash (U+2013)
const CJK = /[㐀-鿿]/;
/** Sample arguments for a dictionary function: numbers, strings, booleans and lists, so every branch can run. */
function samples(fn: (...a: any[]) => unknown): unknown[][] {
  const n = Math.max(fn.length, 1);
  return [Array(n).fill(2), Array(n).fill(1), Array(n).fill(0), Array(n).fill('x'), Array(n).fill(true), Array(n).fill(false), Array(n).fill('app'), Array(n).fill('plus'), Array(n).fill('personal'), Array(n).fill(['a.txt']), ['plus', 'x', 1, ['a.txt'], ['b.txt']]];
}
/** Every string a dictionary value can produce (plain strings, maps of strings, functions over sample arguments). */
function outputs(v: unknown): string[] {
  if (typeof v === 'string') return [v];
  if (typeof v === 'function') return samples(v as any).flatMap((a) => { try { const r = (v as any)(...a); return typeof r === 'string' ? [r] : []; } catch { return []; } });
  if (v && typeof v === 'object') return Object.values(v as object).flatMap(outputs);
  return [];
}

test('site dictionary: every key has an English and a Chinese value, of the same kind, and none is empty', () => {
  const keys = Object.keys(PAIRS);
  assert.ok(keys.length > 300, `${keys.length} keys`);
  for (const k of keys) {
    const [en, zh] = (PAIRS as any)[k];
    assert.equal(typeof en, typeof zh, `${k}: same kind in both languages`);
    if (en && typeof en === 'object') assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort(), `${k}: same entries`);
    const eo = outputs(en), zo = outputs(zh);
    assert.ok(eo.length && zo.length, `${k}: produces text`);
    for (const t of [...eo, ...zo]) assert.ok(t.trim().length > 0, `${k}: empty string`);
    // A Chinese value really is Chinese, except values that are only names, symbols or code.
    if (!['and', 'listSep', 'semi', 'err', 'ndOf', 'npOkOf', 'cdDays', 'ftFaq'].includes(k) && typeof en !== 'function' && typeof en === 'string')
      assert.ok(CJK.test(zh as string), `${k}: the zh value has no Chinese: ${zh}`);
  }
  assert.deepEqual(Object.keys(EN).sort(), Object.keys(ZH).sort());
});

test('watcher and bot messages: every template and reply exists in both languages, and none is empty', () => {
  for (const [k, v] of Object.entries(M)) {
    assert.equal(typeof v.en, 'function'); assert.equal(typeof v.zh, 'function');
    for (const t of [...outputs(v.en), ...outputs(v.zh)]) assert.ok(t.trim().length > 0, k);
    if (k !== 'tgPrefix') assert.ok(outputs(v.zh).some((t) => CJK.test(t)), `${k}: zh has no Chinese`);
    else assert.equal(M.tgPrefix.zh('x'), 'Gris：x', 'the Chinese prefix uses a full-width colon');
  }
  assert.deepEqual(Object.keys(REPLIES_BY_LANG.en).sort(), Object.keys(REPLIES_BY_LANG['zh-CN']).sort());
  for (const v of Object.values(REPLIES_BY_LANG['zh-CN'])) {
    const t = typeof v === 'function' ? (v as any)(v.length && v === REPLIES_BY_LANG['zh-CN'].status ? [{ owner: '1.2.900.tape', files: [{ label: 'a.txt' }] }] : ['a.txt']) : v;
    assert.ok(CJK.test(t), t);
  }
});

test('no em dash, en dash or Chinese double dash in any Chinese (or English) string the site, the watcher or the bot can produce', () => {
  const all: Array<[string, string]> = [];
  for (const [k, [en, zh]] of Object.entries(PAIRS) as Array<[string, readonly [unknown, unknown]]>) { for (const t of outputs(zh)) all.push([`site zh ${k}`, t]); for (const t of outputs(en)) all.push([`site en ${k}`, t]); }
  for (const [k, v] of Object.entries(M)) { for (const t of outputs(v.zh)) all.push([`msg zh ${k}`, t]); for (const t of outputs(v.en)) all.push([`msg en ${k}`, t]); }
  for (const [l, r] of Object.entries(REPLIES_BY_LANG)) for (const [k, v] of Object.entries(r)) all.push([`bot ${l} ${k}`, typeof v === 'function' ? (v as any)(k === 'status' ? [{ owner: 'a.tape', files: [{ label: 'b' }] }] : ['b']) : v]);
  for (const [, zh] of ERR_ZH) all.push(['error zh', zh]);
  for (const [where, t] of all) assert.ok(!DASHES.test(t), `${where}: ${t}`);
  // A bad string is caught.
  assert.ok(DASHES.test('一个\u2014\u2014破折号') && DASHES.test('a \u2013 b') && DASHES.test('a \u2014 b'));
});

test('language choice: any browser language starting with "zh" gives zh-CN, a saved choice wins, everything else is English', () => {
  for (const l of ['zh', 'zh-CN', 'zh-TW', 'zh-HK', 'zh-Hans', 'zh-Hant', 'ZH-cn']) assert.equal(detectLang([l], null), 'zh-CN', l);
  assert.equal(detectLang(['en-US', 'zh-CN'], null), 'zh-CN', 'any entry, not only the first');
  for (const l of [['en-US'], ['ja-JP'], ['fr'], [], undefined]) assert.equal(detectLang(l as any, null), 'en');
  assert.equal(detectLang(['zh-CN'], 'en'), 'en', 'the saved choice overrides the browser');
  assert.equal(detectLang(['en-US'], 'zh-CN'), 'zh-CN');
  assert.equal(detectLang(['zh-CN'], 'garbage'), 'zh-CN', 'an unknown saved value is ignored');
  assert.equal(replyLangOf('zh-hans'), 'zh-CN'); assert.equal(replyLangOf('zh'), 'zh-CN'); assert.equal(replyLangOf('en'), 'en'); assert.equal(replyLangOf(undefined), 'en');
});

test('the signed subscription carries an optional lang (en or zh-CN) in part 1; anything else is refused; missing stays missing', () => {
  const base = { type: SUBSCRIBE, owner: '1.2.900.tape', files: [{ label: 'x', root: 'a'.repeat(64), objects: ['a'.repeat(64)] }] };
  assert.doesNotThrow(() => checkSubscription({ ...base, lang: 'zh-CN' }));
  assert.doesNotThrow(() => checkSubscription({ ...base, lang: 'en' }));
  assert.throws(() => checkSubscription({ ...base, lang: 'fr' }), /lang must be en or zh-CN/);
  assert.throws(() => checkSubscription({ ...base, lang: 1 }), /lang must be en or zh-CN/);
  const parts = packSubscription('1.2.900.tape', [{ label: 'big', root: 'a'.repeat(64), objects: Array.from({ length: 60 }, (_, i) => i.toString(16).padStart(64, '0')) }], undefined, undefined, 'zh-CN');
  assert.ok(parts.length > 1 && parts[0].lang === 'zh-CN' && parts.slice(1).every((p) => !('lang' in p)));
  assert.ok(packSubscription('1.2.900.tape', base.files).every((p) => !('lang' in p)), 'an old page sends no lang');
});

// ---------- sizes ----------

const LABEL_ZH = '文'.repeat(80), LABEL_EN = 'f'.repeat(80);   // checkSubscription allows labels up to 80 characters
const HOST = 'relay5.taperelay.com', TX = '0x' + 'ab'.repeat(32), APP = '1388.2.265', LINK = 'https://1-2-449.tapekit.org/#/check?link=' + 'x'.repeat(150);
const T0 = 1798761600;   // 2027-01-01
/** Worst-case arguments per template: the longest label (in Chinese, 3 bytes a character), hosts, hashes, links. */
const CASES = (label: string): Record<keyof typeof M, unknown[][]> => ({
  copiesLost: [[label, 1, 3]], copiesBack: [[label, 2, 3]], nodeUnstable: [[HOST, 6, 6]], copiesLow: [[label, 0], [label, 1]], verdictNow: [[HOST, 'degraded', 'healthy']], verdictIs: [[HOST, 'down']],
  recordDropped: [[label, 'relay5', 2000, 2000, LINK], [label, 'relay5', 1, 3, '']], recordBack: [[label, 'relay5', 2000]],
  cutoffWho: [['9', HOST], ['', '']], cutoffProposed: [['operator 9 (relay5.taperelay.com)', T0, TX], ['x', 0, TX]], cutoffExecuted: [['operator 9 (relay5.taperelay.com)', TX]], cutoffCancelled: [['operator 9 (relay5.taperelay.com)', TX]],
  planPayOff: [['not set up on this watcher'], ['']], planRefused: [['Gris is at capacity (2,000 watched files across all apps), so App Plus could not be served and was not bought. Nothing was charged. Above 1,000 files, ask @tryGris on X.']],
  planPaid: [[50, 'plus', APP, T0, TX]], filePayOff: [[label, 'the token check failed']], extraFile: [[label, label], [label, '']],
  fileRefused: [[label, `no USD₮0 Transfer of the exact amount from the payer to Gris in that transaction (tx ${TX})`]], filePaid: [[2, label, T0, TX]],
  capacityFull: [[label, 2000]], freeWatching: [[label]], atCap: [[label, APP, 'app'], [label, APP, 'plus']], underPlan: [[label, 'plus', 1000, T0, true]],
  planEnded: [['plus', APP, T0, [label, label], [label]]], planWarn: [['plus', APP, T0, 1000]], fileLapsed: [[label, T0]], fileWarn: [[label, T0]],
  unlinkReply: [[16]], unlinkedByOwner: [['1388.2.265.tape']], tgPrefix: [['x'.repeat(10)]], relayTest: [[[label, label, label]]], tgTest: [[[label, label, label]]],
});

test('every owner message template fits the TapeRelay body limit (2,000 bytes) untrimmed, in both languages, with the longest fields', () => {
  for (const label of [LABEL_EN, LABEL_ZH]) {
    const cases = CASES(label);
    assert.deepEqual(Object.keys(cases).sort(), Object.keys(M).sort(), 'every template has a size case');
    for (const [k, argSets] of Object.entries(cases)) for (const args of argSets) for (const lang of ['en', 'zh'] as const) {
      const text = (M as any)[k][lang](...args) as string;
      const body = { type: ALERT, text, file: label, node: HOST, deleteFrom: null, link: 'x'.repeat(200) };
      const bytes = bodyBytes(body);
      assert.ok(bytes <= MAX_BODY_BYTES, `${k} (${lang}, ${label === LABEL_ZH ? 'Chinese' : 'English'} label): ${bytes} bytes`);
      assert.ok([...M.tgPrefix[lang](text)].length <= 4096, `${k} (${lang}): over Telegram's 4,096 characters`);
    }
  }
});

test('bot replies fit Telegram, and the Chinese ones say the same things as the English (links, 30 minutes, /stop)', () => {
  const files = Array.from({ length: 16 }, () => LABEL_ZH);
  for (const l of ['en', 'zh-CN'] as const) {
    const R = REPLIES_BY_LANG[l];
    assert.ok(R.linked(files).length <= 4096 && R.status([{ owner: '1388.2.265.tape', files: files.map((label) => ({ label })) }]).length <= 4096);
  }
  const zh = REPLIES_BY_LANG['zh-CN'];
  assert.match(zh.expired, /30 分钟/); assert.match(zh.linked(['a']), /\/stop/); assert.match(zh.status([{ owner: '1.2.900.tape', files: [{ label: 'a' }] }]), /1\.2\.900（|1\.2\.900）|\/stop/);
});

test('the language of an alert: Chinese only for an owner who chose zh-CN and only when a Chinese text exists', () => {
  const m = both('copiesLost', 'a.txt', 1, 3);
  assert.equal(textFor({ text: m.en, zh: m.zh }, 'zh-CN'), 'a.txt 丢失了一个副本：还剩 1 个健康副本（原为 3 个）。');
  assert.equal(textFor({ text: m.en, zh: m.zh }, 'en'), 'a.txt lost a copy: 1 healthy copy left (was 3).');
  assert.equal(textFor({ text: m.en, zh: m.zh }, undefined), m.en, 'missing lang (an old subscription) stays English');
  assert.equal(textFor({ text: 'operator only' }, 'zh-CN'), 'operator only', 'an alert with no Chinese text is sent as it is');
});

test('payment refusal reasons are said in Chinese; amounts, hashes and plan names keep their meaning', () => {
  const cases: Array<[string, RegExp]> = [
    ['the amount is not a Gris plan (2, 20 or 50 USD₮0)', /2、20 或 50 USD₮0/],
    ['wrong amount (needs 20 USD₮0)', /需要 20 USD₮0/],
    ['expired (the payment is valid for one hour after signing; sign again)', /一小时内有效/],
    ['this payment was already used (same nonce)', /已被使用过/],
    ['verify refused: insufficient_balance', /验证被拒绝：insufficient_balance/],
    ['settle refused: nonce_already_used', /结算被拒绝：nonce_already_used/],
    [`the settle transaction failed on chain (tx ${TX})`, new RegExp(`交易 ${TX}`)],
    [`no USD₮0 Transfer of the exact amount from the payer to Gris in that transaction (tx ${TX})`, /确切金额 USD₮0/],
    ['you already have App Plus until 2027-01-01; App would lower your cap, so it was not bought. Nothing was charged', /你已有应用增强版方案，有效期至 2027-01-01；应用版会降低你的上限.*没有收取任何费用/],
    ['Gris is at capacity (2,000 watched files across all apps), so App could not be served and was not bought. Nothing was charged. Above 1,000 files, ask @tryGris on X.', /2,000 个监测文件.*应用版方案.*没有购买.*没有收取任何费用/],
    ['Gris is at capacity (2,000 watched files across all apps), so b.txt could not be served and was not paid for. Nothing was charged. Above 1,000 files, ask @tryGris on X.', /b\.txt 的监测.*没有收款/],
  ];
  for (const [en, want] of cases) assert.match(reasonZh(en), want, en);
  assert.equal(reasonZh('facilitator_code_42'), 'facilitator_code_42', 'an unknown reason is kept as it is');
});

test('safety-critical Chinese text keeps every number and the exact payment terms', () => {
  const payTo = '0x2b32b940f102c5db116bfda7fff9e662d993eb90';
  const zh = ZH.plExplain(payTo, 'app', 20, '100'), en = EN.plExplain(payTo, 'app', 20, '100');
  for (const t of [payTo, '20 USD₮0', 'USDT0', 'X Layer', '30']) { assert.ok(en.includes(t), `en: ${t}`); assert.ok(zh.includes(t), `zh: ${t}`); }
  assert.match(zh, /最多 100 个文件/); assert.match(zh, /无需支付 gas/); assert.match(zh, /一小时内/); assert.match(zh, /不会自动扣款/);
  assert.equal(EN.alTgWarn, 'This link works once, for 30 minutes. Don\'t share it: whoever opens it first gets your alerts.');
  assert.match(ZH.alTgWarn, /只能使用一次.*30 分钟.*请勿分享.*谁先打开，谁就会收到你的提醒/);
  assert.match(ZH.faq5A, /2 USD₮0.*20 USD₮0.*100 个文件.*50 USD₮0.*1,000 个文件.*不会自动扣款.*三天.*不会被删除/);
  assert.match(ZH.ocUnsub, /停止监测你的所有文件.*移除你的 Telegram 聊天.*到期日前仍然有效/);
  assert.match(ZH.alH1, /30 天/);
});

test('docs/i18n-review.md: every string has a back-translation to English (docs/i18n/back-translations.json)', async () => {
  const { missing } = await import('../scripts/i18n-review.ts');
  assert.deepEqual(missing(), []);
});
