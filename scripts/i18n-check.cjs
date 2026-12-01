// Language check in a real browser, with the site served (npm run serve:web). Needs the network (live reads).
//   LANG=zh-CN node scripts/i18n-check.cjs   every route with navigator.language zh-CN: fails if any visible text,
//                                             title or aria-label still holds English outside the never-translate list
//   LANG=en node scripts/i18n-check.cjs      every route in English: fails if any Chinese shows (apart from the
//                                             "中文 / EN" toggle and on-chain data), or the page is not lang="en"
// Also checks the toggle (it overrides the browser language and is remembered) and, in zh-CN, phone widths.
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
const lang = process.env.LANG === 'en' ? 'en' : 'zh-CN';
const example = 'https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs';
const ROUTES = [
  ['#/', 'Gris'], ['#/network', ''], ['#/check', ''], ['#/check?link=' + encodeURIComponent(example), 'check'], ['#/nodes', ''],
  ['#/alerts', ''], ['#/states', ''], ['#/guide', ''], ['#/circuit?prove=1', 'prove'], ['#/node/relay2.taperelay.com', 'node'],
];
// Never translated (docs/i18n-glossary.md), plus unit symbols, protocol words and code shown as code.
const KEEP = new Set(('Gris gris TapeRelay TapeOut TapeTape DeWEB Layer OKX Wallet USD USDT0 x402 Telegram tryGrisbot tryGris ' +
  'relay taperelay com tapekit org trygris vercel app txt pdf tape ms KiB MiB GiB PiB UTC ID RPC HTTP HEAD GET POST MCP JSON ' +
  'EN OKLink UEddy Accelerate sha256 gas NFT Multicall3 xx').split(' '));

async function textOf(p) {
  return p.evaluate(() => {
    // #lang is the "中文 / EN" toggle: bilingual on purpose, in both languages.
    const skip = (el) => !!el.closest('[translate="no"], .mono, code, script, style, noscript, #lang');
    const out = [];
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || skip(el) || !n.textContent.trim()) continue;
      if (el.closest('details:not([open])') && !el.closest('summary')) { /* hidden until opened: still checked */ }
      out.push(n.textContent.trim());
    }
    for (const el of document.querySelectorAll('[aria-label], [title], [placeholder]')) {
      if (skip(el)) continue;
      for (const a of ['aria-label', 'title']) if (el.getAttribute(a)) out.push(el.getAttribute(a));
    }
    out.push(document.title);
    return { texts: out, lang: document.documentElement.lang };
  });
}

function englishIn(s) {
  const cleaned = s
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[\w.-]+\.(?:com|org|app|txt|pdf|tape|json|ts)\b/g, ' ')
    .replace(/0x[0-9a-fA-F]+/g, ' ')
    .replace(/\b[0-9a-f]{12,}\b/g, ' ')
    .replace(/\brelay\s?\d\b|\br\d\b/g, ' ')
    .replace(/@\w+/g, ' ')
    .replace(/\/\w+/g, ' ');
  return (cleaned.match(/[A-Za-z][A-Za-z0-9_]*[A-Za-z0-9]|[A-Za-z]{2,}/g) ?? []).filter((w) => w.length > 1 && !KEEP.has(w));
}
const CJK = /[㐀-鿿＀-￯　-〿]/;

(async () => {
  const b = await chromium.launch();
  const problems = [];
  for (const width of lang === 'zh-CN' ? [1280, 390, 360] : [1280]) {
    const ctx = await b.newContext({ locale: lang, viewport: { width, height: 900 }, isMobile: width < 500, hasTouch: width < 500 });
    for (const [r, kind] of ROUTES) {
      if (width < 1280 && kind === 'prove') continue;
      const p = await ctx.newPage();
      p.on('pageerror', (e) => problems.push(`${width} ${r}: page error ${e.message}`));
      await p.goto(base + r, { waitUntil: 'domcontentloaded' });
      if (kind === 'check') await p.waitForSelector('.verdict', { timeout: 90000 }).catch(() => problems.push(`${r}: no result`));
      else if (kind === 'prove') await p.waitForSelector('.proof-big', { timeout: 90000 }).catch(() => problems.push(`${r}: no proof`));
      else if (kind === 'node') await p.waitForSelector('.nstats', { timeout: 90000 }).catch(() => problems.push(`${r}: no node data`));
      await p.waitForTimeout(3500);
      // Open every <details> so what they hide is checked too.
      await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
      const { texts, lang: htmlLang } = await textOf(p);
      if (htmlLang !== lang) problems.push(`${r}: <html lang="${htmlLang}">, not ${lang}`);
      if (lang === 'zh-CN') {
        const bad = [...new Set(texts.flatMap((t) => englishIn(t).map((w) => `${w}  ⟵ ${t.slice(0, 90)}`)))];
        if (width === 1280) for (const x of bad) problems.push(`${r}: English "${x}"`);
        const sw = await p.evaluate(() => document.documentElement.scrollWidth);
        if (sw > width + 1) problems.push(`${r} at ${width}: horizontal overflow (${sw}px)`);
        // Buttons must not be cut: their text fits their box.
        const cut = await p.evaluate(() => [...document.querySelectorAll('button, .btn')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1).map((x) => x.textContent.trim().slice(0, 30)));
        for (const c of cut) problems.push(`${r} at ${width}: truncated button "${c}"`);
        if (width === 1280 && r === '#/') await p.screenshot({ path: 'screenshots/zh-home.png', fullPage: false });
        if (width === 390 && r === '#/alerts') await p.screenshot({ path: 'screenshots/zh-alerts-390.png', fullPage: true });
      } else {
        const cjk = texts.filter((t) => CJK.test(t) && !/^中文\s*\/\s*EN$/.test(t) && t !== '中文');
        for (const t of cjk) problems.push(`${r}: Chinese in the English page: "${t.slice(0, 80)}"`);
        if (!/^Gris · the availability layer/.test(await p.title())) problems.push(`${r}: title ${await p.title()}`);
      }
      if (kind === 'prove' && width === 1280) {
        const big = (await p.locator('.proof-big').innerText().catch(() => '')).replace(/\s+/g, ' ');
        const want = lang === 'zh-CN' ? /^128\/128 在 X Layer 上一致/ : /^128 of 128 match on X Layer/;
        if (!want.test(big)) problems.push(`circuit proof in ${lang}: ${big || 'none'}`);
        console.log(`circuit proof (${lang}): ${big}`);
      }
      await p.close();
    }
    await ctx.close();
  }
  // The toggle: overrides the browser language, is remembered, and sets <html lang>.
  {
    const ctx = await b.newContext({ locale: lang });
    const p = await ctx.newPage();
    await p.goto(base + '#/', { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200);
    await p.click('#lang'); await p.waitForTimeout(300);
    const other = lang === 'zh-CN' ? 'en' : 'zh-CN';
    const after = await p.evaluate(() => [document.documentElement.lang, document.title, localStorage.getItem('gris-lang')]);
    await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForTimeout(1200);
    const kept = await p.evaluate(() => document.documentElement.lang);
    if (after[0] !== other || after[2] !== other || kept !== other) problems.push(`toggle: ${JSON.stringify(after)}, after reload ${kept}`);
    console.log(`toggle from ${lang}: now ${after[0]} ("${after[1]}"), saved ${after[2]}, after reload ${kept}`);
    await ctx.close();
  }
  await b.close();
  console.log(problems.length ? `PROBLEMS (${problems.length}):\n` + problems.join('\n') : `all ${lang} language checks passed`);
  process.exit(problems.length ? 1 : 0);
})();
