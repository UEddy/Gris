// Which wallet gets the signature request, in a real browser with fake wallets injected (no real wallet, nothing
// is signed). Regression for Nov 28: OKX Wallet and Keplr installed, window.ethereum was Keplr (isMetaMask true).
// Run with the site served (npm run serve:web). Needs the network for the example link's check.
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
// LANG=zh-CN runs every check with the browser set to Chinese (the page then speaks Chinese).
const ZH = process.env.LANG === 'zh-CN', LOCALE = ZH ? 'zh-CN' : 'en-US';
const example = 'https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// Injected before the page loads. Each fake wallet records the methods it was asked and never answers, so the page
// stays on "Waiting for ...".
const wallets = ({ mode, png }) => {
  window.__calls = [];
  const make = (name, flags) => Object.assign({ request: ({ method }) => { window.__calls.push(`${name}:${method}`); return new Promise(() => {}); } }, flags);
  const okx = make('okx', { isOkxWallet: true }), keplr = make('keplr', { isMetaMask: true });
  window.ethereum = keplr;   // what happened on Nov 28
  window.okxwallet = okx;
  if (mode === 'eip6963') {
    const announce = () => {
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: { uuid: 'u-okx', name: 'OKX Wallet', icon: png, rdns: 'com.okex.wallet' }, provider: okx }) }));
      window.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: { uuid: 'u-keplr', name: 'Keplr', icon: png, rdns: 'app.keplr' }, provider: keplr }) }));
    };
    window.addEventListener('eip6963:requestProvider', announce);
    announce();
  }
};

async function checked(p) {
  await p.goto(`${base}#/check?link=${encodeURIComponent(example)}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-act=records]', { timeout: 90000 });
}
(async () => {
  const b = await chromium.launch();
  const problems = [];
  const expect = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };

  // 1. EIP-6963 with two wallets: the picker shows both by name and icon; OKX is chosen and gets the request.
  const ctx = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript(wallets, { mode: 'eip6963', png: PNG });
  const p = await ctx.newPage();
  await checked(p);
  await p.click('[data-act=records]');
  await p.waitForSelector('.wpick', { timeout: 10000 });
  const names = await p.locator('.wpick [data-wallet] span').allInnerTexts();
  const icons = await p.locator('.wpick [data-wallet] img').count();
  expect(names.join(',') === 'OKX Wallet,Keplr' && icons === 2, `picker shows each wallet's own name and icon (${names.join(', ')}; ${icons} icons)`);
  await p.locator('.wpick [data-wallet]', { hasText: 'OKX Wallet' }).click();
  await p.waitForFunction(() => /(Waiting for|正在等待) OKX Wallet/.test(document.querySelector('[data-out=records]')?.textContent ?? ''), null, { timeout: 10000 });
  let calls = await p.evaluate(() => window.__calls);
  expect(calls.length && calls.every((c) => c.startsWith('okx:')), `the request went to OKX Wallet only (${calls.join(', ')})`);
  // Same session: the choice is remembered, no picker.
  await checked(p);
  await p.click('[data-act=repair]');
  await p.waitForFunction(() => /(Waiting for|正在等待) OKX Wallet/.test(document.querySelector('[data-out=repair]')?.textContent ?? ''), null, { timeout: 10000 });
  expect(await p.locator('.wpick').count() === 0, 'the choice is remembered for the session (no picker the second time)');
  calls = await p.evaluate(() => window.__calls);
  expect(calls.every((c) => c.startsWith('okx:')), 'repair also went to OKX Wallet');
  // Subscribe, the third signing flow, after the same check.
  await p.evaluate(() => { location.hash = '#/alerts'; });
  await p.waitForSelector('[data-act=subscribe]');
  expect(await p.locator('[data-need=subscribe]').count() === 0, 'with a checked link, no "Check a share link first" note');
  await p.click('[data-act=subscribe]');
  await p.waitForFunction(() => /(Waiting for|正在等待) OKX Wallet/.test(document.querySelector('[data-out=subscribe]')?.textContent ?? ''), null, { timeout: 60000 });
  calls = await p.evaluate(() => window.__calls);
  expect(calls.every((c) => c.startsWith('okx:')), 'subscribe also went to OKX Wallet');
  // Unlink all Telegram chats and Unsubscribe: the same picker and signing path, each in a fresh page.
  for (const act of ['tg-unlink', 'unsubscribe']) {
    const u = await ctx.newPage();
    await checked(u);
    await u.evaluate(() => { location.hash = '#/alerts'; });
    await u.waitForSelector(`[data-act=${act}]`);
    expect(await u.locator(`[data-need=${act}]`).count() === 0, `${act}: with a checked link, no "Check a share link" note`);
    await u.click(`[data-act=${act}]`);
    // A fresh page asks which wallet first: the same EIP-6963 picker as subscribe, both wallets by name.
    await u.waitForSelector(`[data-out=${act}] [data-wallet]`, { timeout: 60000 });
    const names = await u.locator(`[data-out=${act}] [data-wallet]`).allInnerTexts();
    expect(names.join('|') === 'OKX Wallet|Keplr', `${act}: the picker offers ${names.join(', ')}`);
    await u.click(`[data-out=${act}] [data-wallet]:has-text("OKX Wallet")`);
    await u.waitForFunction((a) => /(Waiting for|正在等待) OKX Wallet/.test(document.querySelector(`[data-out=${a}]`)?.textContent ?? ''), act, { timeout: 60000 });
    const got = await u.evaluate(() => window.__calls);
    expect(got.length > 0 && got.every((c) => c.startsWith('okx:')), `${act} went to OKX Wallet (${got.join(', ')})`);
    console.log(`${act}: ${got.join(', ')}`);
  }
  await ctx.close();

  // 2. No EIP-6963: window.okxwallet comes before window.ethereum (Keplr), and the 60 s hint appears.
  const c2 = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 } });
  await c2.addInitScript(wallets, { mode: 'none', png: PNG });
  const q = await c2.newPage();
  await checked(q);
  await q.clock.install();
  await q.click('[data-act=records]');
  await q.waitForFunction(() => /(Waiting for|正在等待) OKX Wallet/.test(document.querySelector('[data-out=records]')?.textContent ?? ''), null, { timeout: 10000 });
  expect(await q.locator('.wpick').count() === 0, 'one wallet found by fallback: no picker');
  calls = await q.evaluate(() => window.__calls);
  expect(calls.length && calls.every((c) => c.startsWith('okx:')), `fallback chose window.okxwallet over window.ethereum (${calls.join(', ')})`);
  await q.clock.fastForward(61_000);
  const hint = await q.locator('[data-out=records]').innerText();
  const wantHint = ZH ? '没有弹窗？请从浏览器工具栏打开 OKX Wallet。' : 'No popup? Open OKX Wallet from your browser toolbar.';
  expect(hint.includes(wantHint), `after 60 s: "${wantHint}"`);
  await c2.close();

  // 3. Subscribe with no checked link: the note is right next to the button, and flashes on click.
  const c3 = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 } });
  const r = await c3.newPage();
  await r.goto(`${base}#/alerts`, { waitUntil: 'networkidle' });
  const near = await r.evaluate(() => { const btn = document.querySelector('[data-act=subscribe]'); const n = document.querySelector('[data-need=subscribe]'); return !!(btn && n && btn.parentElement === n.parentElement) ? n.textContent : null; });
  await r.click('[data-act=subscribe]');
  const flashed = await r.locator('[data-need=subscribe].flash').count();
  expect(near === (ZH ? '请先检查一条分享链接：检查链接' : 'Check a share link first: Check a link') && flashed === 1, `"Check a share link first" sits next to Subscribe and flashes on click (${near})`);
  await c3.close();

  await b.close();
  console.log(problems.length ? `${problems.length} problem(s)` : 'all wallet checks passed');
  process.exit(problems.length ? 1 : 0);
})();
