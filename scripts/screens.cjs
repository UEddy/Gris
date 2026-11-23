// Takes the dashboard screenshots: every main screen on desktop and on phones 360 and 412 px wide.
// Run with the site served (npm run serve:web) and, for the scorecard, the local fork from the rehearsal.
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
const fork = process.env.FORK_Q ?? '';
const shots = [
  ['network', '#/', ''],
  ['check', '#/check', 'check=example'],
  ['nodes', '#/nodes', fork],
  ['alerts', '#/alerts', ''],
  ['states', '#/states', ''],
];
const lightShots = [['check-light', '#/check', 'check=example&theme=light'], ['network-light', '#/', 'theme=light']];
const sizes = [['desktop', 1440, 900], ['phone-360', 360, 780], ['phone-412', 412, 915]];
(async () => {
  const b = await chromium.launch();
  const errors = [];
  for (const [sz, w, h] of sizes) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: 'dark', isMobile: sz !== 'desktop', hasTouch: sz !== 'desktop' });
    for (const [name, hash, q] of shots) {
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errors.push(`${sz} ${name}: ${e.message}`));
      p.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errors.push(`${sz} ${name} console: ${m.text()}`); }); // 404s are the checks finding absent blocks
      await p.goto(`${base}${q ? '?' + q : ''}${hash}`, { waitUntil: 'networkidle', timeout: 90000 });
      await p.waitForTimeout(name === 'check' ? 9000 : 5000);
      const overflow = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) errors.push(`${sz} ${name}: horizontal overflow (${await p.evaluate(() => document.documentElement.scrollWidth)} > ${w})`);
      // Full-page captures keep fixed elements where the screen would show them; pin the phone tab bar to the page bottom.
      await p.addStyleTag({ content: '.tabs-m{position:absolute!important;bottom:0}body{position:relative}' });
      await p.screenshot({ path: `docs/screenshots/${name}-${sz}.png`, fullPage: true });
      await p.close();
    }
    await ctx.close();
  }
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light' });
  for (const [name, hash, q] of lightShots) {
    const p = await ctx.newPage();
    await p.goto(`${base}?${q}${hash}`, { waitUntil: 'networkidle', timeout: 90000 });
    await p.waitForTimeout(name.startsWith('check') ? 9000 : 5000);
    await p.screenshot({ path: `docs/screenshots/${name}-desktop.png`, fullPage: true });
    await p.close();
  }
  await ctx.close();
  console.log(errors.length ? errors.join('\n') : 'no page errors, no horizontal overflow');
  await b.close();
})();
