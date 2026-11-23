// Phase 4 (read only): which existing TapeOut processors on X Layer could hold the Gris verdict circuit, and what
// taping it out there costs. The circuit burns 25 NAND + 2 LATCH; tapeout() takes TAPEOUT_FEE() in OKB.
// Run: npx tsx spikes/4/processors.ts   Writes spikes/results/4-processors.json
import { writeFileSync } from 'node:fs';
import { httpRpc, many, sel, call, CONTRACTS } from '../../src/engine/chain.ts';

const NAND = 25n, LATCH = 2n;
const rpc = httpRpc();
const u = (h: string | null) => (h && h.length >= 66 ? BigInt(h.slice(0, 66)) : null);
const a = (h: string | null) => (h && h.length >= 66 ? '0x' + h.slice(26, 66) : null);

const cpuCount = Number(u(await call(rpc, CONTRACTS.factory, sel('cpuCount()'))));
const circuits = (await many(rpc, Array.from({ length: cpuCount + 1 }, (_, i) => ({ to: CONTRACTS.factory, data: sel('cpus(uint256)') + i.toString(16).padStart(64, '0') })))).map(a);
const list = circuits.map((c, i) => ({ index: i, circuits: c })).filter((x): x is { index: number; circuits: string } => !!x.circuits);
const q = async (sig: string, targets: string[]) => many(rpc, targets.map((t) => ({ to: t, data: sel(sig) })));
const transistors = (await q('transistors()', list.map((x) => x.circuits))).map(a);
const fee = (await q('TAPEOUT_FEE()', list.map((x) => x.circuits))).map(u);
const T = transistors.map((t) => t ?? '0x0000000000000000000000000000000000000000');
const [price, pfee, bem, cap, minted, creator, name] = await Promise.all(['mintPrice()', 'protocolFee()', 'BEM()', 'supplyCap()', 'minted()', 'creator()', 'cpuName()'].map((s) => q(s, T)));

const rows = list.map((x, k) => {
  const mp = u(price[k]), pf = u(pfee[k]), token = a(bem[k]), c = u(cap[k]), m = u(minted[k]);
  const ok = mp !== null && pf !== null && fee[k] !== null && c !== null && m !== null;
  const room = ok ? c! - m! : null;
  const mintCost = ok ? (NAND + LATCH) * mp! + 2n * pf! : null; // two mint calls: NAND, then LATCH
  let nm: string | null = null;
  try { const h = name[k]!; const len = Number(BigInt('0x' + h.slice(66, 130))); nm = Buffer.from(h.slice(130, 130 + len * 2), 'hex').toString('utf8'); } catch { /* none */ }
  return { index: x.index, name: nm, circuits: x.circuits, transistors: transistors[k], creator: a(creator[k]), payToken: ok ? (token ?? 'OKB') : null, mintPrice: mp?.toString() ?? null, protocolFee: pf?.toString() ?? null, tapeoutFeeWei: fee[k]?.toString() ?? null, supplyLeft: room?.toString() ?? null, enoughSupply: room !== null && room >= NAND + LATCH, mintCost: mintCost?.toString() ?? null };
});
const usable = rows.filter((r) => r.enoughSupply && r.mintCost !== null);
const okbOnly = usable.filter((r) => r.payToken === 'OKB').sort((x, y) => Number(BigInt(x.mintCost!) + BigInt(x.tapeoutFeeWei!) - BigInt(y.mintCost!) - BigInt(y.tapeoutFeeWei!)));
const bemPaid = usable.filter((r) => r.payToken !== 'OKB').sort((x, y) => Number(BigInt(x.mintCost!) - BigInt(y.mintCost!)));
const fees = [...new Set(usable.map((r) => r.tapeoutFeeWei))];
writeFileSync('spikes/results/4-processors.json', JSON.stringify({ ranAt: new Date().toISOString(), processors: rows.length, usable: usable.length, okbPaid: okbOnly.length, bemPaid: bemPaid.length, tapeoutFees: fees, cheapestOkb: okbOnly.slice(0, 10), cheapestBem: bemPaid.slice(0, 5), rows }, null, 2) + '\n');
console.log(`${rows.length} processors; ${usable.length} with room for 27 transistors; ${okbOnly.length} charge mints in OKB, ${bemPaid.length} in BEM; tapeout fees seen: ${fees.join(', ')}`);
for (const r of okbOnly.slice(0, 8)) console.log(`OKB  #${r.index} ${r.name} mintPrice ${r.mintPrice} protocolFee ${r.protocolFee} -> mints ${Number(r.mintCost) / 1e18} OKB + tapeout ${Number(r.tapeoutFeeWei) / 1e18} OKB; supply left ${r.supplyLeft}; ${r.circuits}`);
for (const r of bemPaid.slice(0, 3)) console.log(`BEM  #${r.index} ${r.name} mintPrice ${r.mintPrice} protocolFee ${r.protocolFee} -> mints ${Number(r.mintCost) / 1e8} BEM; ${r.circuits}`);
