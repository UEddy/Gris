// Which wallet signs. Found live on Nov 28: with OKX Wallet and Keplr both installed, window.ethereum was Keplr
// (isMetaMask true, not isOkxWallet), so a signature went to Keplr and nothing appeared. So:
//  1. EIP-6963 (eips.ethereum.org/EIPS/eip-6963, Final): the page adds its "eip6963:announceProvider" listener
//     first and never removes it, then dispatches "eip6963:requestProvider"; each wallet answers with
//     { info: { uuid, name, icon, rdns }, provider }. Several wallets: the owner picks, by each wallet's own name and
//     icon, and the choice is remembered for the session. rdns is self-attested, so it only remembers a choice.
//  2. No EIP-6963 answer: window.okxwallet, then window.ethereum.
// Icons are shown only as <img src> and only when they are data:image URIs, as EIP-6963 asks; names are escaped.
export type Eip1193 = { request(a: { method: string; params?: unknown[] }): Promise<any>; [k: string]: unknown };
export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string };
export type FoundWallet = { info: WalletInfo; provider: Eip1193; source: 'eip6963' | 'okxwallet' | 'ethereum' };
type Win = EventTarget & { okxwallet?: Eip1193; ethereum?: Eip1193 & { isOkxWallet?: boolean; isMetaMask?: boolean } };

export const REMEMBER_KEY = 'gris-wallet';
const OKX_RDNS = 'com.okex.wallet';

/** A wallet icon we will put in an <img>: a data URI of a common image type, nothing else. */
export function safeIcon(icon: unknown): string | null {
  // EIP-6963: the icon MUST be a data URI; PNG, WebP or SVG are recommended; SVG MUST be rendered with <img>.
  return typeof icon === 'string' && /^data:image\/(svg\+xml|png|webp)[;,]/i.test(icon) && icon.length < 200_000 ? icon : null;
}

const isProvider = (p: unknown): p is Eip1193 => !!p && typeof (p as Eip1193).request === 'function';
const cleanName = (n: unknown) => String(n ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) || 'Wallet';

const registries = new WeakMap<object, Map<string, FoundWallet>>();
/**
 * Starts listening for wallet announcements, once per window, for the life of the page (EIP-6963: the listener is
 * added before the first request and never removed). Wallets that announced on load are caught too.
 */
export function listenForWallets(win: Win): Map<string, FoundWallet> {
  let found = registries.get(win);
  if (found) return found;
  const reg = new Map<string, FoundWallet>();
  found = reg;
  registries.set(win, reg);
  win.addEventListener('eip6963:announceProvider', (e: Event) => {
    const d = (e as CustomEvent).detail;
    if (!d || !isProvider(d.provider) || !d.info || typeof d.info.uuid !== 'string') return;
    if ([...reg.values()].some((f) => f.provider === d.provider)) return;   // the same wallet announcing again
    if (reg.has(d.info.uuid)) return;   // a second provider claiming a uuid already seen: keep the first (spec: tampering check)
    reg.set(d.info.uuid, { info: { uuid: d.info.uuid, name: cleanName(d.info.name), icon: safeIcon(d.info.icon) ?? '', rdns: String(d.info.rdns ?? '') }, provider: d.provider, source: 'eip6963' });
  });
  return reg;
}

/** EIP-6963 discovery, then the two fallbacks. Asks wallets to announce and waits `ms` for answers. */
export async function discoverWallets(win: Win, ms = 350): Promise<FoundWallet[]> {
  const found = listenForWallets(win);
  win.dispatchEvent(new Event('eip6963:requestProvider'));
  await new Promise((r) => setTimeout(r, ms));
  if (found.size) return [...found.values()];
  if (isProvider(win.okxwallet)) return [{ info: { uuid: 'okxwallet', name: 'OKX Wallet', icon: '', rdns: OKX_RDNS }, provider: win.okxwallet, source: 'okxwallet' }];
  if (isProvider(win.ethereum)) {
    const e = win.ethereum;
    // Several wallets claim isMetaMask (Keplr did), so the name is only trusted for OKX's own flag.
    return [{ info: { uuid: 'ethereum', name: e.isOkxWallet ? 'OKX Wallet' : 'your browser wallet', icon: '', rdns: e.isOkxWallet ? OKX_RDNS : '' }, provider: e, source: 'ethereum' }];
  }
  return [];
}

/** One wallet: use it. Several: the one remembered this session (by rdns, else name), or ask. */
export function pickPlan(found: FoundWallet[], remembered: string | null): { use: FoundWallet } | { ask: FoundWallet[] } | { none: true } {
  if (!found.length) return { none: true };
  if (found.length === 1) return { use: found[0] };
  const hit = remembered ? found.find((f) => (f.info.rdns || f.info.name) === remembered) : undefined;
  return hit ? { use: hit } : { ask: found };
}
export const rememberId = (f: FoundWallet) => f.info.rdns || f.info.name;

/** The picker's HTML: one button per wallet, its own icon (as an <img>) and name. */
export function pickerHtml(found: FoundWallet[], esc: (s: unknown) => string): string {
  return `<div class="wpick" role="group" aria-label="Choose a wallet"><p>Several wallets are installed. Which one holds the app's owner account?</p>${found.map((f, i) => `<button class="btn" data-wallet="${i}">${safeIcon(f.info.icon) ? `<img src="${esc(f.info.icon)}" alt="" width="20" height="20">` : ''}<span>${esc(f.info.name)}</span></button>`).join('')}</div>`;
}

/** Session memory that never breaks the page (private mode can throw). */
export const sessionMemory = {
  get(): string | null { try { return sessionStorage.getItem(REMEMBER_KEY); } catch { return null; } },
  set(v: string) { try { sessionStorage.setItem(REMEMBER_KEY, v); } catch { /* fine: asked again next time */ } },
};
