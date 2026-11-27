// Dashboard screenshots: every main screen, desktop (1440), phone (390 and 360), dark and light, at 2x.
// Also loads each screen at 412 px and fails loudly on horizontal overflow or page errors.
// Run with the site served (npm run serve:web). OUT sets the folder (default: a scratch folder, not the repo).
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
const out = process.env.OUT ?? 'screenshots';
const fork = process.env.FORK_Q ?? '';
const shots = [['home', '#/', ''], ['network', '#/network', ''], ['check', '#/check', 'check=example'], ['nodes', '#/nodes', fork], ['alerts', '#/alerts', ''], ['states', '#/states', ''], ['circuit', '#/circuit', '']];
const sizes = [['desktop', 1440, 900], ['phone', 412, 915], ['iphone390', 390, 844], ['phone360', 360, 780]];
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const problems = [];
  for (const theme of ['dark', 'light']) for (const [sz, w, h] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: theme, isMobile: sz !== 'desktop', hasTouch: sz !== 'desktop' });
    for (const [name, hash, q] of shots) {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => problems.push(`${theme} ${sz} ${name}: ${e.message}`));
      const qs = [q, `theme=${theme}`].filter(Boolean).join('&');
      await p.goto(`${base}?${qs}${hash}`, { waitUntil: 'networkidle', timeout: 90000 });
      await p.waitForTimeout(name === 'check' ? 9000 : 5000);
      const sw = await p.evaluate(() => document.documentElement.scrollWidth);
      if (sw > w + 1) problems.push(`${theme} ${sz} ${name}: horizontal overflow ${sw} > ${w}`);
      if (sz !== 'phone') {
        await p.addStyleTag({ content: '.tabs-m{position:absolute!important;bottom:0}body{position:relative}' });
        await p.screenshot({ path: `${out}/${name}-${sz}-${theme}.png`, fullPage: true });
      }
      await p.close();
    }
    await ctx.close();
  }
  console.log(problems.length ? problems.join('\n') : 'no page errors, no horizontal overflow at 1440, 412, 390 or 360');
  await b.close();
})();
