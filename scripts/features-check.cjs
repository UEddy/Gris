// Checks the circuit page, the rerun, the deep link, the before/after panel and the FAQ in a real browser,
// against live X Layer data. Read-only. Run with the site served (npm run serve:web).
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
const out = process.env.OUT ?? 'screenshots';
// LANG=zh-CN runs the same checks with the browser set to Chinese, expecting the Chinese text.
const ZH = process.env.LANG === 'zh-CN', LOCALE = ZH ? 'zh-CN' : 'en-US';
const example = 'https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs';
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const problems = [];
  const ctx = await b.newContext({ locale: LOCALE, viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: 'dark' });
  const p = await ctx.newPage();
  const sent = [];
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith(base)) sent.push(u + ' ' + (r.postData() ?? '')); });
  p.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  // 1. Circuit page: netlist from the tapeout tx, and the rerun.
  await p.goto(`${base}#/circuit`, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => /read from the tapeout transaction|built-in copy|读取自流片交易|内置副本/.test(document.body.innerText), null, { timeout: 60000 });
  const t = await p.locator('main').innerText();
  if (!(ZH ? /读取自流片交易/ : /read from the tapeout transaction/).test(t)) problems.push('netlist did not come from the chain');
  if (!(ZH ? /183 字节 · 25 个与非门 · 2 个锁存器/ : /183 bytes · 25 NAND · 2 LATCH/).test(t)) problems.push('netlist shape is not 183 bytes, 25 NAND, 2 LATCH');
  if (!(ZH ? /逐字节一致/ : /byte for byte the netlist in this site/).test(t)) problems.push('netlist differs from the build');
  await p.click('[data-act=rerun]');
  await p.waitForFunction(() => !!document.querySelector('.tbl.rerun') || /Could not rerun|暂时无法重算/.test(document.querySelector('main')?.innerText ?? ''), null, { timeout: 90000 });
  const rr = await p.locator('main').innerText();
  const m = rr.match(ZH ? /全部 (\d) 个一致/ : /All (\d) match/);
  if (!m) problems.push(`rerun: ${rr.match(/does not match|Could not rerun[^\n]*|不一致|暂时无法重算[^\n]*/)?.[0] ?? 'no result'}`);
  console.log(`circuit page: ${m ? `rerun says "All ${m[1]} match"` : 'rerun failed'}; ${(rr.match(/Epoch \d+ \([^)]+\)|周期 \d+（[^）]+）/) ?? [''])[0]}`);
  await p.screenshot({ path: `${out}/circuit-desktop.png`, fullPage: true });
  // 2. Deep link: the share link (with its #k key) url-encoded after #/check?link=
  sent.length = 0;
  await p.goto(`${base}#/check?link=${encodeURIComponent(example)}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => /Alive|Thin|At risk|Down|Could not check|完好|副本偏少|有风险|不可用|无法检查/.test(document.querySelector('.verdict, .error')?.textContent ?? ''), null, { timeout: 90000 });
  const v = await p.locator('.verdict .w, .error').first().innerText();
  console.log(`deep link: ${v.split('\n')[0]}`);
  const key = 'rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs';
  const leaks = sent.filter((x) => x.includes(key) || x.includes(encodeURIComponent(key)));
  if (leaks.length) problems.push(`the key left the page in ${leaks.length} request(s)`);
  console.log(`deep link: ${sent.length} outside requests, ${leaks.length} carried the key`);
  // 3. Network before/after and landing FAQ.
  await p.goto(`${base}#/network`, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500);
  const n = await p.locator('main').innerText();
  if (ZH ? !/之前与之后/.test(n) || !/无法访问/.test(n) || !/都能保住/.test(n) : !/before and after/i.test(n) || !/go dark/i.test(n) || !/both survive/i.test(n)) problems.push('before/after panel missing or wrong');
  await p.screenshot({ path: `${out}/network-ba.png`, clip: await p.locator('.ba').boundingBox() });
  await p.goto(`${base}#/`, { waitUntil: 'networkidle' }); await p.waitForTimeout(1500);
  const faqs = await p.locator('.faq details').count();
  if (faqs !== 11) problems.push(`FAQ has ${faqs} questions, not 11`);
  await p.locator('.faq details').first().click();
  await p.screenshot({ path: `${out}/faq.png`, clip: await p.locator('.faq').boundingBox() });
  await ctx.close();
  // The Telegram checkbox: its accessible name carries the bot's handle (the same constant as the deep link).
  const bot = /BOT_USERNAME = '([A-Za-z0-9_]+)'/.exec(require('fs').readFileSync('src/signed/telegram-code.ts', 'utf8'))[1];
  const ctxA = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 } });
  const pa = await ctxA.newPage(); await pa.goto(`${base}#/alerts`, { waitUntil: 'networkidle' });
  const cdp = await ctxA.newCDPSession(pa);
  const ax = (await cdp.send('Accessibility.getFullAXTree')).nodes.find((x) => x.role?.value === 'checkbox')?.name?.value;
  const wantAx = ZH ? `同时通过 Telegram 提醒我 （通过 @${bot}：签名一次，再点一下）` : `Also alert me on Telegram (through @${bot}: one signature, then one tap)`;
  if (String(ax).replace(/\s+/g, ' ') !== wantAx) problems.push(`Telegram checkbox accessible name is ${JSON.stringify(ax)}, not ${JSON.stringify(wantAx)}`);
  console.log(`telegram checkbox accessible name: ${JSON.stringify(ax)}`);
  // The one-time link warning next to the Telegram option, and the owner's two buttons with plain words before any
  // wallet opens. Pressed without a checked file, a button asks for one and opens no wallet.
  const warn = ZH ? '此链接只能使用一次，有效期 30 分钟。请勿分享：谁先打开，谁就会收到你的提醒。' : "This link works once, for 30 minutes. Don't share it: whoever opens it first gets your alerts.";
  const [UNLINK, UNSUB] = ZH ? ['解除所有 Telegram 绑定', '取消订阅'] : ['Unlink all Telegram chats', 'Unsubscribe'];
  const shownWarn = await pa.locator('.tgwarn').first().innerText();
  if (shownWarn !== warn || !(await pa.locator('.tgwarn').first().isVisible())) problems.push(`Telegram warning is ${JSON.stringify(shownWarn)}`);
  const btns = await pa.getByRole('button', { name: new RegExp(`^(${UNLINK}|${UNSUB})$`) }).allInnerTexts();
  const ctl = (await pa.locator('.owner-ctl').innerText()).replace(/\s+/g, ' ');
  const words = ZH ? ['签名一次。与你的应用绑定的每个 Telegram 聊天都将不再收到 Gris 提醒', '监测照常继续', 'Gris 将停止监测你的所有文件，并移除你的 Telegram 聊天。已付费的方案在到期日前仍然有效'] : ['One signature. Every Telegram chat linked to your app stops getting Gris alerts', 'Watching continues', 'Gris stops watching all your files and removes your Telegram chats. A paid plan stays valid until its date if you subscribe again.'];
  if (btns.join('|') !== `${UNLINK}|${UNSUB}` || words.some((x) => !ctl.includes(x))) problems.push(`owner controls: ${btns.join('|')} / ${ctl}`);
  let walletAsked = 0;
  await pa.exposeFunction('__walletAsked', () => { walletAsked++; });
  await pa.evaluate(() => window.addEventListener('eip6963:requestProvider', () => window.__walletAsked()));
  await pa.getByRole('button', { name: UNLINK }).click();
  await pa.waitForTimeout(400);
  const needVisible = await pa.locator('[data-need="tg-unlink"]').isVisible();
  if (!needVisible || walletAsked) problems.push(`unlink without a file: need note ${needVisible}, wallet asked ${walletAsked}`);
  const js = require('fs').readdirSync('dist/web').filter((f) => f.endsWith('.js')).map((f) => require('fs').readFileSync(`dist/web/${f}`, 'utf8')).join('');
  if (!js.includes(warn.replace("'", "\\'")) && !js.includes(warn)) problems.push('the warning is not next to Open in Telegram in the built page');
  console.log(`telegram warning: ${JSON.stringify(shownWarn)}; owner buttons: ${btns.join(', ')}; without a file: need note shown ${needVisible}, wallet asked ${walletAsked}`);
  await pa.locator('.owner-ctl').scrollIntoViewIfNeeded();
  await pa.screenshot({ path: `${out}/owner-controls.png`, clip: await pa.locator('.owner-ctl').boundingBox() });
  await ctxA.close();
  // Plans: with a payTo in config.json each paid plan says amount, token, recipient, cap and renewal before any
  // wallet opens; without one the paid plans are disabled and say so. Above 1,000 files: ask @tryGris.
  for (const payTo of ['0x000000000000000000000000000000000000dEaD', null]) {
    const cx = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 } });
    await cx.route('**/config.json', async (route) => { const r = await route.fetch(); const c = await r.json(); c.payTo = payTo; await route.fulfill({ response: r, json: c }); });
    const pp = await cx.newPage(); await pp.goto(`${base}#/alerts`, { waitUntil: 'networkidle' });
    const radios = await pp.locator('input[name=gris-plan]').evaluateAll((xs) => xs.map((x) => `${x.value}:${x.disabled ? 'off' : 'on'}`));
    const ask = await pp.locator('.plans a[href="https://x.com/tryGris"]').count();
    if (payTo) {
      await pp.check('input[name=gris-plan][value=app]');
      const app = await pp.locator('[data-explain]').innerText();
      await pp.check('input[name=gris-plan][value=plus]');
      const plus = await pp.locator('[data-explain]').innerText();
      const ok = radios.join() === 'free:on,personal:on,app:on,plus:on' && ask === 1
        && (ZH ? app.includes(`向 Gris（地址 ${payTo}）支付 20 USD₮0（X Layer 上的 USDT0）`) && app.includes('最多 100 个文件') && app.includes('每 30 天再签名一次即可续费；不会自动扣款')
              : app.includes(`20 USD₮0 (USDT0 on X Layer) to Gris at ${payTo}`) && app.includes('up to 100 files') && app.includes('Renew by signing again every 30 days; there are no automatic charges'))
        && plus.includes('50 USD₮0') && plus.includes(ZH ? '最多 1,000 个文件' : 'up to 1,000 files') && plus.includes(ZH ? '不按比例折算' : 'not prorated');
      if (!ok) problems.push(`plans with payTo: ${radios.join()} ask=${ask} app=${JSON.stringify(app)} plus=${JSON.stringify(plus)}`);
      console.log(`plans (payTo set): ${radios.join(', ')}; App: ${app}`);
    } else {
      const text = await pp.locator('[data-explain]').innerText();
      const ok = radios.join() === 'free:on,personal:off,app:off,plus:off' && (ZH ? /尚未开通付费监测/ : /not set up on this site yet/).test(text);
      if (!ok) problems.push(`plans without payTo: ${radios.join()} ${JSON.stringify(text)}`);
      console.log(`plans (payTo unset): ${radios.join(', ')}; ${text}`);
    }
    await cx.close();
  }
  // Prove every case against mainnet, a node page, and the guide, with service workers blocked (as in a WebView
  // without them, e.g. TapeTape) and checking the site never registers one itself.
  {
    const cx = await b.newContext({ locale: LOCALE, viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
    const pp = await cx.newPage();
    pp.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
    await pp.goto(`${base}#/circuit?prove=1`, { waitUntil: 'domcontentloaded' });
    await pp.waitForFunction(() => /\d+ of \d+\s*match on X Layer|Could not prove|\d+\/\d+ 在 X Layer 上一致|暂时无法完成验证/.test(document.body.innerText), null, { timeout: 90000 });
    const big = (await pp.locator('.proof-big').innerText().catch(() => '')).replace(/\s+/g, ' ');
    const meta = await pp.locator('.proof-big + p').innerText().catch(() => '');
    if (!(ZH ? /^128\/128 在 X Layer 上一致/ : /^128 of 128 match on X Layer/).test(big)) problems.push(`circuit proof: ${big || 'no result'}`);
    console.log(`circuit proof: ${big}; ${meta.split('.')[0]}`);
    const red = await pp.locator('.pg-cells i.miss').count();
    if (red) problems.push(`${red} mismatched cases`);
    const regs = await pp.evaluate(async () => ('serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0));
    if (regs) problems.push(`the site registered ${regs} service worker(s)`);
    await pp.goto(`${base}#/node/relay2.taperelay.com`, { waitUntil: 'domcontentloaded' });
    await pp.waitForFunction(() => /Uptime, last 7 days|Could not read|近 7 天在线率|暂时无法读取/i.test(document.body.innerText), null, { timeout: 90000 });
    const node = (await pp.locator('h1').innerText()) + ' / ' + (await pp.locator('.nstats div').first().innerText()).replace(/\s+/g, ' ');
    if (!(ZH ? /relay2 当前(健康|降级|宕机)/ : /relay2 is (healthy|degraded|down)/).test(node)) problems.push(`node page: ${node}`);
    console.log(`node page: ${node}`);
    await pp.goto(`${base}#/nodes`, { waitUntil: 'domcontentloaded' }); await pp.waitForTimeout(2000);
    const links = await pp.locator('a.nlink').evaluateAll((xs) => xs.map((x) => x.getAttribute('href')));
    if (links.length !== 5) problems.push(`Nodes page links ${links.length} node pages, not 5`);
    await pp.goto(`${base}#/guide`, { waitUntil: 'domcontentloaded' }); await pp.waitForTimeout(800);
    const steps = await pp.locator('.steps5 li').count();
    const hrefs = await pp.locator('.steps5 li a').evaluateAll((xs) => xs.map((x) => x.getAttribute('href')));
    if (steps !== 5 || hrefs.some((h) => /#k=|k%3D/.test(h))) problems.push(`guide: ${steps} steps, ${hrefs.join(' ')}`);
    console.log(`guide: ${steps} steps (${hrefs.join(', ')}); service workers registered by the site: ${regs}`);
    await cx.close();
  }
  // 4. Phone widths: no horizontal overflow on the new parts.
  for (const w of [390, 360]) {
    const c2 = await b.newContext({ locale: LOCALE, viewport: { width: w, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', isMobile: true, hasTouch: true });
    for (const h of ['#/circuit', '#/network', '#/', '#/guide', '#/node/relay2.taperelay.com', '#/alerts']) {
      const q = await c2.newPage(); await q.goto(`${base}${h}`, { waitUntil: 'networkidle' }); await q.waitForTimeout(3000);
      const sw = await q.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w + 1) problems.push(`${h} at ${w}: overflow ${sw}`);
      if (h === '#/circuit' && w === 390) await q.screenshot({ path: `${out}/circuit-390.png`, fullPage: true });
      await q.close();
    }
    await c2.close();
  }
  await b.close();
  console.log(problems.length ? 'PROBLEMS:\n' + problems.join('\n') : 'all checks passed');
  process.exit(problems.length ? 1 : 0);
})();
