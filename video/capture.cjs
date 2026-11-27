// Films the local dashboard for the demo video. Each clip is a real browser session recorded by Playwright:
// live TapeRelay nodes and live X Layer reads, except the scorecard, which reads a local fork (labelled in the video),
// and the alerts page, whose timeline is the page's own labelled example. Since Nov 25 the scorecard is mainnet
// (web/config.json), so FORK_SC is only for rehearsals.
// Needs: the dashboard served (npm run serve:web), and for the scorecard a local fork with records
// (contracts/script/fork-rehearsal.sh, then a few watcher epochs). FORK_SC is the fork scorecard address.
// Writes public/capture/<clip>.webm plus public/capture/markers.json (seconds into each clip where things happen).
const { chromium } = require('playwright');
const { mkdirSync, readdirSync, renameSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');

const BASE = process.env.BASE ?? 'http://127.0.0.1:8090/';
const OUT = join(__dirname, 'public', 'capture');
const FORK = process.env.FORK_SC ? `scorecard=${process.env.FORK_SC}&scorecardRpc=http://127.0.0.1:8545&` : '';
const W = 1920, H = 1080;   // recorded at 1920 x 1080; the page is zoomed 4/3 so it lays out like a 1440 px desktop
const markers = {};

const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
async function clip(browser, name, run) {
  if (ONLY && !ONLY.includes(name)) return;
  const dir = join(OUT, `.${name}`);
  rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, colorScheme: 'dark', recordVideo: { dir, size: { width: W, height: H } } });
  await ctx.addInitScript(() => { addEventListener('DOMContentLoaded', () => { document.documentElement.style.zoom = String(4 / 3); }); });
  const page = await ctx.newPage();
  const t0 = Date.now();
  const mark = (k) => { (markers[name] ??= {})[k] = Math.round((Date.now() - t0) / 100) / 10; };
  // Where an element sits in the frame right now (0 to 1), so the video can punch in on it.
  const box = async (k, sel) => {
    const r = await page.evaluate((q) => { const el = document.querySelector(q); if (!el) return null; const b = el.getBoundingClientRect(); return { x: b.left / innerWidth, y: b.top / innerHeight, w: b.width / innerWidth, h: b.height / innerHeight }; }, sel);
    if (r) ((markers[name] ??= {}).boxes ??= {})[k] = Object.fromEntries(Object.entries(r).map(([a, v]) => [a, Math.round(v * 1000) / 1000]));
  };
  await run(page, mark, box);
  await ctx.close();
  const f = readdirSync(dir).find((x) => x.endsWith('.webm'));
  renameSync(join(dir, f), join(OUT, `${name}.webm`));
  rmSync(dir, { recursive: true, force: true });
  console.log(`${name}: ${JSON.stringify(markers[name])}`);
}

/** Scrolls smoothly so that `selector` sits `offset` px below the top, over `ms` milliseconds. */
async function glide(page, selector, offset, ms) {
  const target = await page.evaluate(([s, o]) => { const el = document.querySelector(s); return el ? el.getBoundingClientRect().top + scrollY - o : scrollY; }, [selector, offset]);
  const from = await page.evaluate(() => scrollY);
  const steps = Math.max(1, Math.round(ms / 16));
  for (let i = 1; i <= steps; i++) {
    const k = i / steps, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    await page.evaluate((y) => scrollTo(0, y), from + (target - from) * e);
    await page.waitForTimeout(16);
  }
}

(async () => {
  mkdirSync(OUT, { recursive: true });
  const b = await chromium.launch();
  const link = require('../web/config.json').example;

  await clip(b, 'home', async (p, mark) => {
    await p.goto(`${BASE}?theme=dark#/`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(2500); mark('ready');
    await p.waitForTimeout(6000);
  });

  await clip(b, 'check', async (p, mark, box) => {
    await p.goto(`${BASE}?theme=dark#/check`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(1500); mark('empty');
    await p.click('input[name=link]');
    await p.keyboard.type(link, { delay: 6 }); mark('pasted');
    await p.keyboard.press('Enter'); mark('submitted');
    await p.waitForFunction(() => /Alive|Thin|At risk|Down/.test(document.querySelector('main')?.innerText ?? ''), null, { timeout: 60000 });
    mark('verdict');
    await p.waitForTimeout(400); await box('verdict', '.verdict');
    await p.waitForTimeout(4600);
    mark('scroll');
    await glide(p, 'h2', 90, 1800);
    await p.waitForTimeout(500);
    const hasRisk = await p.evaluate(() => [...document.querySelectorAll('h2')].findIndex((h) => /Risk countdowns/.test(h.textContent)));
    await p.evaluate((i) => document.querySelectorAll('h2')[i]?.setAttribute('data-risk', '1'), hasRisk);
    await glide(p, 'h2[data-risk]', 60, 2600); mark('rules');
    await p.waitForTimeout(16000);
  });

  await clip(b, 'alerts', async (p, mark) => {
    await p.goto(`${BASE}?theme=dark#/alerts`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(2000); mark('top');
    await glide(p, '.tl', 150, 3000); mark('timeline');
    await p.waitForTimeout(12000);
    await glide(p, '.resp', 420, 3000); mark('repair');
    await p.waitForTimeout(16000);
  });

  await clip(b, 'network', async (p, mark, box) => {
    await p.goto(`${BASE}?theme=dark#/network`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(3000); mark('top'); await box('insight', '.insight'); await box('h1', 'main h1');
    await p.waitForTimeout(7000);
    await glide(p, '.seg', 120, 2500); mark('whatif'); await box('bigsay', '.big-say'); await box('deps', '.dep');
    await p.waitForTimeout(3000);
    await p.click('[data-whatif="relay2.taperelay.com"]'); mark('relay2');
    await p.waitForTimeout(3500);
    await p.click('[data-whatif="relay1.taperelay.com"]'); mark('relay1');
    await p.waitForTimeout(8000);
  });

  await clip(b, 'nodes', async (p, mark, box) => {
    await p.goto(`${BASE}?${FORK}theme=dark#/nodes`, { waitUntil: 'networkidle' });
    await p.waitForTimeout(6000); mark('ready'); await box('sum', '.sum'); await box('graded', '.sum + p'); await box('table', '.sr2.th'); await box('strip', '.sr2 .strip');
    await p.waitForTimeout(24000);
  });

  let all = {};
  try { all = JSON.parse(require('node:fs').readFileSync(join(OUT, 'markers.json'), 'utf8')); } catch {}
  // The deletion rules, read live from each node's /v1/info, for the opening scene.
  if (!ONLY || ONLY.includes('rules')) {
    const rules = {};
    for (const n of [1, 2, 3, 4, 5]) {
      const host = `relay${n}.taperelay.com`;
      try { rules[host] = (await (await fetch(`https://${host}/v1/info`)).json()).retention; } catch { rules[host] = null; }
    }
    writeFileSync(join(OUT, 'rules.json'), JSON.stringify({ readAt: new Date().toISOString(), rules }, null, 2) + '\n');
  }
  writeFileSync(join(OUT, 'markers.json'), JSON.stringify({ ...all, ...markers }, null, 2) + '\n');
  await b.close();
})();
