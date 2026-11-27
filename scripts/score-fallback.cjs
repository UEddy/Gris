// Forces the on-chain scorecard read to fail, then to be slow, and checks that #/nodes never shows a grade
// that did not come from the scorecard. Run with the site served (npm run serve:web).
const { chromium } = require('playwright');
const base = process.env.BASE ?? 'http://127.0.0.1:8090/';
const out = process.env.OUT ?? 'screenshots';
const SC = 'd99bbb647770e78ad7139f005c6900afb5fbdc02';
const grades = /\b(healthy|degraded|down)\b/i;
async function run(b, mode) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', isMobile: true, hasTouch: true });
  const p = await ctx.newPage();
  let hits = 0;
  await p.route('**/*', async (route) => {
    const r = route.request();
    if (r.method() === 'POST' && (r.postData() ?? '').toLowerCase().includes(SC)) {
      hits++;
      if (mode === 'fail') return route.abort('failed');
      await new Promise((res) => setTimeout(res, 25_000)); // slower than the 15 s per-try limit
      return route.continue().catch(() => {});
    }
    return route.continue();
  });
  await p.goto(`${base}#/nodes`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(3000);
  const early = await p.locator('main').innerText();
  await p.screenshot({ path: `${out}/nodes-${mode}-reading.png`, fullPage: true });
  await p.waitForFunction(() => /could not be read just now/.test(document.body.innerText), null, { timeout: 120_000 });
  const late = await p.locator('main').innerText();
  await p.screenshot({ path: `${out}/nodes-${mode}-failed.png`, fullPage: true });
  const problems = [];
  if (!/Reading the on-chain scorecard/.test(early)) problems.push(`${mode}: no "Reading the on-chain scorecard" state`);
  for (const [when, t] of [['reading', early], ['failed', late]]) {
    const body = t.replace(/Grades come only from[^.]*\./g, '').replace(/Healthy, degraded or down[^.]*\./gi, '');
    if (/\d of 5\s*healthy/i.test(t)) problems.push(`${mode} ${when}: shows "x of 5 healthy"`);
    const rowGrades = (body.match(/^\s*(healthy|degraded|down)\s*$/gim) ?? []);
    if (rowGrades.length) problems.push(`${mode} ${when}: a row shows a grade (${rowGrades.join(', ')})`);
  }
  if (!/No grade/.test(late)) problems.push(`${mode}: the failed state does not say "No grade"`);
  if (hits < 4) problems.push(`${mode}: only ${hits} scorecard tries`);
  await ctx.close();
  return { problems, hits };
}
(async () => {
  require('fs').mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const all = [];
  for (const mode of ['fail', 'slow']) { const r = await run(b, mode); console.log(`${mode}: ${r.hits} scorecard requests intercepted, ${r.problems.length ? r.problems.join('; ') : 'no grade shown, the reading and failed states are right'}`); all.push(...r.problems); }
  await b.close();
  process.exit(all.length ? 1 : 0);
})();
