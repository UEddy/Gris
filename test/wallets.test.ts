// Which wallet signs: EIP-6963 discovery with a picker, then window.okxwallet, then window.ethereum.
// Regression for Nov 28: with OKX Wallet and Keplr installed, window.ethereum was Keplr (isMetaMask true).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { discoverWallets, listenForWallets, pickPlan, pickerHtml, rememberId, safeIcon, type FoundWallet } from '../src/web/wallets.ts';

const provider = (name: string) => ({ name, request: async () => [] });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** A window whose wallets answer EIP-6963 requests, like real extensions. */
function fakeWindow(announcers: Array<{ uuid: string; name: string; icon?: string; rdns: string; provider: any }>, extra: Record<string, unknown> = {}) {
  const win = Object.assign(new EventTarget(), extra) as any;
  const announce = () => { for (const a of announcers) win.dispatchEvent(new CustomEvent('eip6963:announceProvider', { detail: Object.freeze({ info: { uuid: a.uuid, name: a.name, icon: a.icon ?? PNG, rdns: a.rdns }, provider: a.provider }) })); };
  win.addEventListener('eip6963:requestProvider', announce);
  return { win, announce };
}

test('EIP-6963: both wallets are found by their own names and icons, once each, even when they announce again', async () => {
  const okx = provider('okx'), keplr = provider('keplr');
  const { win, announce } = fakeWindow([
    { uuid: '1', name: 'OKX Wallet', rdns: 'com.okex.wallet', provider: okx },
    { uuid: '2', name: 'Keplr', rdns: 'app.keplr', provider: keplr },
  ], { ethereum: Object.assign(keplr, { isMetaMask: true }) });
  announce();   // announced on load, before the page asked
  const found = await discoverWallets(win, 10);
  assert.deepEqual(found.map((f) => [f.info.name, f.source]), [['OKX Wallet', 'eip6963'], ['Keplr', 'eip6963']]);
  assert.equal(found[0].provider, okx);
  const again = await discoverWallets(win, 10);
  assert.equal(again.length, 2, 'the listener stays for the page, and repeats are not added twice');
});

test('a second provider claiming a uuid already seen is ignored (the EIP-6963 tampering check)', async () => {
  const { win } = fakeWindow([
    { uuid: 'same', name: 'OKX Wallet', rdns: 'com.okex.wallet', provider: provider('okx') },
    { uuid: 'same', name: 'Not OKX', rdns: 'com.okex.wallet', provider: provider('imposter') },
  ]);
  const found = await discoverWallets(win, 10);
  assert.deepEqual(found.map((f) => f.info.name), ['OKX Wallet']);
});

test('no EIP-6963 answer: window.okxwallet comes before window.ethereum, even when ethereum says isMetaMask (Keplr)', async () => {
  const okx = provider('okx');
  const keplr = Object.assign(provider('keplr'), { isMetaMask: true });
  const both = await discoverWallets(Object.assign(new EventTarget(), { okxwallet: okx, ethereum: keplr }) as any, 5);
  assert.deepEqual(both.map((f) => [f.info.name, f.source]), [['OKX Wallet', 'okxwallet']]);
  assert.equal(both[0].provider, okx);
  const onlyEth = await discoverWallets(Object.assign(new EventTarget(), { ethereum: keplr }) as any, 5);
  assert.deepEqual(onlyEth.map((f) => [f.info.name, f.source]), [['your browser wallet', 'ethereum']], 'isMetaMask is not trusted as a name');
  const okxEth = await discoverWallets(Object.assign(new EventTarget(), { ethereum: Object.assign(provider('o'), { isOkxWallet: true }) }) as any, 5);
  assert.equal(okxEth[0].info.name, 'OKX Wallet');
  assert.deepEqual(await discoverWallets(new EventTarget() as any, 5), []);
});

test('the picker: one wallet is used directly, several ask, and the choice is remembered for the session', () => {
  const w = (name: string, rdns: string): FoundWallet => ({ info: { uuid: name, name, icon: PNG, rdns }, provider: provider(name), source: 'eip6963' });
  const okx = w('OKX Wallet', 'com.okex.wallet'), keplr = w('Keplr', 'app.keplr');
  assert.deepEqual(pickPlan([], null), { none: true });
  assert.deepEqual(pickPlan([okx], null), { use: okx });
  assert.deepEqual(pickPlan([okx, keplr], null), { ask: [okx, keplr] });
  assert.deepEqual(pickPlan([okx, keplr], rememberId(keplr)), { use: keplr });
  assert.deepEqual(pickPlan([okx, keplr], 'com.gone.wallet'), { ask: [okx, keplr] }, 'a remembered wallet that is gone asks again');
  const html = pickerHtml([okx, keplr], esc);
  assert.match(html, /<img src="data:image\/png;base64,iVBORw0KGgo=" alt="" width="20" height="20"><span>OKX Wallet<\/span>/);
  assert.match(html, /data-wallet="1"><img[^>]*><span>Keplr<\/span>/);
});

test('icons only as <img> data URIs of PNG, WebP or SVG; names are escaped and control characters dropped', async () => {
  assert.equal(safeIcon(PNG), PNG);
  assert.equal(safeIcon('data:image/svg+xml,<svg/>'), 'data:image/svg+xml,<svg/>');
  assert.equal(safeIcon('https://evil.example/x.png'), null);
  assert.equal(safeIcon('javascript:alert(1)'), null);
  assert.equal(safeIcon('data:text/html,<script>'), null);
  const { win } = fakeWindow([{ uuid: 'x', name: '<img src=x onerror=alert(1)>\u0007Evil', icon: 'javascript:alert(1)', rdns: 'x', provider: provider('x') }]);
  const [f] = await discoverWallets(win, 10);
  assert.equal(f.info.icon, '');
  const html = pickerHtml([f, f], esc);
  assert.ok(!html.includes('<img src=x') && html.includes('&lt;img src=x onerror=alert(1)&gt;Evil'));
});

test('listenForWallets is installed once per window', () => {
  const win = new EventTarget() as any;
  assert.equal(listenForWallets(win), listenForWallets(win));
});
