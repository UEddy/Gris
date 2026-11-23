// The keyless network dependency map: every circuit that uses TapeRelay, and the nodes it names.
// Route (Phase 1b item 3): factory -> processors -> circuits -> containers (opener.accountOf)
// -> SiteRegistry paths -> the discovery file .well-known/taperelay.json -> its server names.
import { parseDiscovery } from '@taperelay/client/src/discovery.mjs';
import { CONTRACTS, dec, enc, many, sel, call, type Rpc } from './chain.ts';
import { hostOf } from './http.ts';

export const DISCOVERY_PATH = '.well-known/taperelay.json';

export type MapCircuit = { circuit: string; container: string; servers: string[]; nodes: string[]; title: string | null };
export type NetworkMap = { at: string; processors: number; circuits: number; openedContainers: number; sites: number; taperelay: MapCircuit[]; nodeUse: Record<string, number>; soleNode: Record<string, string[]> };

const u = (h: string | null) => (h && h.length >= 66 ? BigInt(h.slice(0, 66)) : null);
const a = (h: string | null) => (h && h.length >= 66 ? '0x' + h.slice(26, 66) : null);

/** Counts how many circuits name each node, and which circuits depend on a single node. Pure. */
export function summarise(circuits: MapCircuit[]): Pick<NetworkMap, 'nodeUse' | 'soleNode'> {
  const nodeUse: Record<string, number> = {};
  const soleNode: Record<string, string[]> = {};
  for (const c of circuits) {
    for (const n of c.nodes) nodeUse[n] = (nodeUse[n] ?? 0) + 1;
    if (c.nodes.length === 1) (soleNode[c.nodes[0]] ??= []).push(c.circuit);
  }
  return { nodeUse, soleNode };
}

/**
 * The app's own name, as its DeWEB site publishes it: the <title> of its on-chain index.html, cleaned. Pure.
 * (Custom domains bound through DomainBinding cannot be listed: the contract has no reverse lookup.)
 */
export function titleFromHtml(html: string): string | null {
  const m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  if (!m) return null;
  const t = m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();
  return t ? t.slice(0, 60) : null;
}

/** Node hosts from a discovery file's bytes. Pure; returns [] when the file does not parse. */
export function nodesFromDiscovery(bytes: Uint8Array, circuit: string): { servers: string[]; nodes: string[] } {
  try {
    const d = parseDiscovery(bytes, circuit);
    const servers: string[] = (d.serverNames ?? []).filter((s: unknown) => typeof s === 'string');
    return { servers, nodes: [...new Set(servers.map(hostOf))] };
  } catch { return { servers: [], nodes: [] }; }
}

export async function networkMap(rpc: Rpc, onProgress: (s: string) => void = () => {}): Promise<NetworkMap> {
  const cpuCount = Number(u(await call(rpc, CONTRACTS.factory, sel('cpuCount()'))));
  const cpus = (await many(rpc, Array.from({ length: cpuCount + 1 }, (_, i) => ({ to: CONTRACTS.factory, data: enc('cpus(uint256)', ['uint256'], [BigInt(i)]) })))).map(a);
  const list = [...new Set(cpus.filter((x): x is string => Boolean(x)))];
  const ids = (await many(rpc, list.map((c) => ({ to: c, data: sel('nextId()') })))).map((x) => Number(u(x) ?? 0n));
  const circuits: Array<{ cpu: string; cpuIndex: number; id: number }> = [];
  list.forEach((cpu, k) => { for (let id = 1; id <= ids[k]; id++) circuits.push({ cpu, cpuIndex: cpus.indexOf(cpu), id }); });
  onProgress(`${list.length} processors, ${circuits.length} circuits`);
  const accounts = (await many(rpc, circuits.map((c) => ({ to: CONTRACTS.opener, data: enc('accountOf(address,uint256)', ['address', 'uint256'], [c.cpu, BigInt(c.id)]) })))).map(a);
  const opened = (await many(rpc, circuits.map((c) => ({ to: CONTRACTS.opener, data: enc('isOpened(address,uint256)', ['address', 'uint256'], [c.cpu, BigInt(c.id)]) })))).map((x) => u(x) === 1n);
  const live = circuits.map((_, i) => i).filter((i) => opened[i] && accounts[i]);
  onProgress(`${live.length} opened containers`);
  const counts = (await many(rpc, live.map((i) => ({ to: CONTRACTS.siteRegistry, data: enc('pathCount(address)', ['address'], [accounts[i]]) })))).map((x) => Number(u(x) ?? 0n));
  const withSite = live.filter((_, k) => counts[k] > 0);
  const disc = await many(rpc, withSite.map((i) => ({ to: CONTRACTS.siteRegistry, data: enc('fileInfo(address,string)', ['address', 'string'], [accounts[i], DISCOVERY_PATH]) })), 50);
  const has = withSite.filter((_, k) => { try { return Number((dec(['uint', 'string', 'bytes32', 'uint', 'uint'], disc[k]!) as bigint[])[4]) > 0; } catch { return false; } });
  const reads = await many(rpc, has.map((i) => ({ to: CONTRACTS.siteRegistry, data: enc('read(address,string)', ['address', 'string'], [accounts[i], DISCOVERY_PATH]) })), 25);
  // Site titles: index.html of each TapeRelay app that has one.
  const pages = await many(rpc, has.map((i) => ({ to: CONTRACTS.siteRegistry, data: enc('read(address,string)', ['address', 'string'], [accounts[i], 'index.html']) })), 10);
  const taperelay: MapCircuit[] = has.map((i, k) => {
    const circuit = `${circuits[i].id}.2.${circuits[i].cpuIndex}`;
    let bytes: Uint8Array = new Uint8Array();
    try { bytes = dec(['bytes'], reads[k]!)[0] as Uint8Array; } catch { /* unreadable */ }
    let title: string | null = null;
    try { title = titleFromHtml(new TextDecoder().decode(dec(['bytes'], pages[k]!)[0] as Uint8Array)); } catch { /* no index.html */ }
    return { circuit, container: accounts[i]!, title, ...nodesFromDiscovery(bytes, `${circuit}.tape`) };
  });
  return { at: new Date().toISOString(), processors: list.length, circuits: circuits.length, openedContainers: live.length, sites: withSite.length, taperelay, ...summarise(taperelay) };
}
