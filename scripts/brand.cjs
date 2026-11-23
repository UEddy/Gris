// Renders the brand assets from the grid logo into brand/: the 256 x 256 submission icon, the 400 x 400 X avatar and
// the 1500 x 500 X banner, each in dark and light. The banner's square grid is the real network map
// (data/network-map.json): one column per TapeRelay app, one row per node, the single-node apps highlighted.
// Run: node scripts/brand.cjs   (uses the preinstalled Playwright Chromium; the font is Inter, installed locally)
const { chromium } = require('playwright');
const { readFileSync, mkdirSync } = require('node:fs');

const OUT = process.env.OUT ?? 'brand';
mkdirSync(OUT, { recursive: true });
const svg = readFileSync('web/index.html', 'utf8').match(/<svg class="logo"[\s\S]*?<\/svg>/)[0].replace('class="logo"', 'class="logo" xmlns="http://www.w3.org/2000/svg"');
const map = JSON.parse(readFileSync('data/network-map.json', 'utf8'));
const NODES = ['relay1', 'relay2', 'relay3', 'relay4', 'relay5'];
const apps = map.taperelay.map((c) => ({ nodes: c.nodes.map((h) => h.split('.')[0]) }))
  .sort((a, b) => a.nodes.length - b.nodes.length || NODES.indexOf(a.nodes[0]) - NODES.indexOf(b.nodes[0]));

const THEMES = {
  dark: { bg: '#0f1011', ink: '#ecebe8', ink2: '#a4a5a2', ink3: '#6e7075', cell: '#55575d', hi: '#d9d8d4', off: '#1e1f22', logoOff: '#2a2b2f', logoHi: '#ecebe8' },
  light: { bg: '#efeeea', ink: '#18191b', ink2: '#57595e', ink3: '#8c8e92', cell: '#b3b5b9', hi: '#2a2b2f', off: '#e2e0db', logoOff: '#d4d2cc', logoHi: '#18191b' },
};

const css = (t) => `*{box-sizing:border-box;margin:0}html,body{width:100%;height:100%;background:${t.bg};color:${t.ink};font-family:Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased;overflow:hidden}
.logo .b rect{fill:${t.logoOff}}.logo .f rect{fill:${t.logoHi}}.logo .f .h{fill:none;stroke:${t.logoHi};stroke-width:1.2}`;

const icon = (t, size, scale) => `<style>${css(t)}body{display:grid;place-items:center}.logo{width:${Math.round(size * scale)}px;height:${Math.round(size * scale)}px}</style>${svg}`;

function grid(t, s, gap) {
  const rows = NODES.map((n) => `<div class="r"><span>${n}</span>${apps.map((a) => {
    const on = a.nodes.includes(n), sole = a.nodes.length === 1;
    return `<i style="background:${on ? (sole ? t.hi : t.cell) : t.off}"></i>`;
  }).join('')}</div>`).join('');
  return `<div class="mx" style="--s:${s}px;--g:${gap}px">${rows}</div>`;
}

const banner = (t) => `<style>${css(t)}
body{display:grid;grid-template-columns:470px 1fr;align-items:center;padding:0 70px 0 330px;gap:0}
.txt{align-self:center;transform:translateY(-24px)}
.brand{display:flex;align-items:center;gap:16px;margin-bottom:26px}.brand .logo{width:52px;height:52px}
.brand b{font-size:44px;font-weight:700;letter-spacing:-.045em}
h1{font-size:38px;line-height:1.08;letter-spacing:-.035em;font-weight:650;margin-bottom:16px;max-width:15ch}
p{font-size:21px;line-height:1.35;color:${t.ink2};max-width:25ch}
.right{justify-self:end;transform:translateY(-24px);display:grid;gap:14px}
.mx{display:grid;gap:var(--g)}
.r{display:grid;grid-template-columns:62px repeat(${apps.length},var(--s));gap:var(--g);align-items:center}
.r i{border-radius:4px}
.r span{font:500 12.5px/1 ui-monospace,"DejaVu Sans Mono",monospace;color:${t.ink3}}
.r i{display:block;width:var(--s);height:var(--s);border-radius:3px}
.cap{font-size:14px;color:${t.ink3};padding-left:62px}.cap b{color:${t.ink2};font-weight:600}
</style>
<div class="txt"><div class="brand">${svg}<b>gris</b></div><h1>The availability layer for decentralized storage.</h1><p>Independent proof that storage nodes keep their promise.</p></div>
<div class="right">${grid(t, 18, 4)}<div class="cap">One column per TapeRelay app. <b>Highlighted: files on a single node.</b></div></div>`;

(async () => {
  const browser = await chromium.launch();
  const shots = [];
  for (const [name, t] of Object.entries(THEMES)) {
    shots.push([`icon-256-${name}.png`, 256, 256, icon(t, 256, 0.62)]);
    shots.push([`avatar-400-${name}.png`, 400, 400, icon(t, 400, 0.5)]);   // X crops the avatar to a circle
    shots.push([`banner-1500x500-${name}.png`, 1500, 500, banner(t)]);
  }
  for (const [file, w, h, html] of shots) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    await page.setContent(`<!doctype html><meta charset="utf-8">${html}`);
    await page.screenshot({ path: `${OUT}/${file}`, clip: { x: 0, y: 0, width: w, height: h } });
    await page.close();
    console.log(`${OUT}/${file}`);
  }
  await browser.close();
})();
