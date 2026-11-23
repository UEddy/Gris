// The Gris dashboard. One small module, no framework: every screen is a function that returns HTML for #view.
// All checks run in this page, keyless, against the TapeRelay nodes and the X Layer RPC.
import { checkFile, stateText, worst } from '../engine/checks.ts';
import { shareLinkFile, parseInput, manifestFile } from '../engine/inputs.ts';
import { packageExpiry, daysLeft, RECYCLE_BIN_DAYS } from '../engine/countdown.ts';
import { verdictStep, bitsFor, type Bits } from '../engine/verdict.ts';
import { hostOf } from '../engine/http.ts';
import type { CellState, FileReport } from '../engine/types.ts';
import { browserReaders, browserRpc, historyOf, nodeInfoBrowser, paidOf, scorecardInfo, standingOf, type ScoreRecord, type Standing } from './readers.ts';
import { networkMap } from '../engine/network.ts';
import { repairMissing } from './owner.ts';

type Cfg = { rpc: string[]; scorecard: string | null; scorecardRpc: string | null; nodes: string[]; example: string };
type MapData = { at: string; processors: number; circuits: number; taperelay: Array<{ circuit: string; nodes: string[] }> };
type NodeLive = { host: string; ok: boolean; ms: number; operatorId: string | null; standing: Standing | null };

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const short = (h: string) => h.replace('.taperelay.com', '');
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const kib = (n: number | null) => (n === null ? '?' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} bytes`);
const MARK = '<span class="mark" aria-hidden="true"><i></i><i></i><i></i><i></i><i class="o"></i><i></i><i></i><i></i><i></i></span>';
const OPERATOR: Record<string, string> = { 'relay1.taperelay.com': '1', 'relay2.taperelay.com': '6', 'relay3.taperelay.com': '7', 'relay4.taperelay.com': '8', 'relay5.taperelay.com': '9' };

const params = new URLSearchParams(location.search);
const S = {
  cfg: null as unknown as Cfg,
  rpc: null as unknown as ReturnType<typeof browserRpc>,
  map: null as MapData | null,
  live: [] as NodeLive[],
  liveAt: 0,
  whatIf: params.get('whatif') ?? 'relay1.taperelay.com',
  check: { state: 'empty' as 'empty' | 'loading' | 'done' | 'error', step: 0, input: '', report: null as FileReport | null, paid: {} as Record<string, { paidBytes: number; nextExpiry: number } | null>, error: '' },
  alerts: [] as Array<{ level: '' | 'warn' | 'bad'; text: string; at: number }>,
  score: null as null | { info: Awaited<ReturnType<typeof scorecardInfo>>; history: Record<string, ScoreRecord[]> } | { error: string },
};

// ---------- small renderers ----------

const tone = (s: CellState | 'healthy' | 'degraded' | 'down') => (['ok', 'healthy'].includes(s) ? '' : ['missing', 'hash-mismatch', 'recorded-unreadable', 'taken-down', 'down'].includes(s) ? 'bad' : 'warn');
const verdictTone = (v: number) => (v === 0 ? '' : v === 1 ? 'warn' : 'bad');
const VERDICT = ['healthy', 'degraded', 'down'];

function cell(state: CellState | 'absent' | 'unchecked', sampled = false, title = '') {
  return `<span class="c ${state}${sampled ? ' s' : ''}" title="${esc(title || (state === 'absent' ? 'not stored here (not one of its nodes)' : state === 'unchecked' ? 'not checked' : stateText(state as CellState)))}"></span>`;
}

function legend() {
  const L: Array<[string, string]> = [['ok', 'healthy'], ['missing', 'missing'], ['taken-down', 'taken down (451)'], ['unreachable', 'node unreachable'], ['size-mismatch', 'wrong size or unreadable'], ['hash-mismatch', 'corrupted, or recorded but unreadable'], ['absent', 'not one of its nodes'], ['unchecked', 'not checked']];
  return `<div class="legend"><span class="faint">I index · B block · E envelope · M manifest</span>${L.map(([c, t]) => `<span>${cell(c as CellState)}${esc(t)}</span>`).join('')}<span><span class="c s"></span>bytes fully hashed this round</span></div>`;
}

// ---------- network ----------

function nodeChannel(host: string) {
  const live = S.live.find((n) => n.host === host);
  const count = S.map ? S.map.taperelay.filter((c) => c.nodes.includes(host)).length : 0;
  const total = S.map?.taperelay.length ?? 0;
  const st = live?.standing;
  const status = !live ? '<span class="badge skel">checking</span>'
    : !live.ok ? '<span class="badge warn">not answering</span>'
    : st?.cutoff.open ? `<span class="badge bad">cutoff proposed</span>`
    : st && !st.inGoodStanding ? `<span class="badge bad">${esc(st.status)}</span>`
    : `<span class="badge">answering</span>`;
  return `<button class="ch" aria-pressed="${S.whatIf === host}" data-whatif="${host}">
    <div class="name"><h3>${short(host)}</h3><span class="faint mono" style="font-size:12px">operator ${OPERATOR[host] ?? '?'}</span></div>
    <div class="grow">
      <div class="kv"><span>apps that name it</span><b class="num">${count}/${total}</b></div>
      <div class="meter"><i style="width:${total ? (count / total) * 100 : 0}%"></i></div>
      <div class="kv">${status}<span class="num faint">${live?.ok ? live.ms + ' ms' : ''}</span></div>
      <div class="kv hide-m"><span>registry</span><b>${st ? (st.cutoff.open ? `executable ${day(st.cutoff.executableAt)}` : st.inGoodStanding ? 'in good standing' : esc(st.status)) : '…'}</b></div>
    </div>
    <span class="big num">${count}</span>
  </button>`;
}

function whatIf() {
  if (!S.map) return '';
  const down = S.whatIf;
  const apps = S.map.taperelay;
  const lost = apps.filter((a) => a.nodes.length && a.nodes.every((n) => n === down));
  const thin = apps.filter((a) => a.nodes.includes(down) && a.nodes.filter((n) => n !== down).length === 1);
  const touched = apps.filter((a) => a.nodes.includes(down));
  const say = lost.length || thin.length
    ? `If <b>${short(down)}</b> goes down, ${lost.length ? `<span class="bad-t">${plural(lost.length, 'app')} lose${lost.length === 1 ? 's' : ''} every copy</span>` : 'no app loses every copy'}${thin.length ? `, and <span class="warn-t">${plural(thin.length, 'app')} ${thin.length === 1 ? 'is' : 'are'} left on a single node</span>` : ''}.`
    : `If <b>${short(down)}</b> goes down, ${touched.length ? `${plural(touched.length, 'app')} lose${touched.length === 1 ? 's' : ''} one copy and keep at least two.` : 'no app is affected.'}`;
  const order = [...apps].sort((a, b) => Number(lost.includes(b)) - Number(lost.includes(a)) || Number(thin.includes(b)) - Number(thin.includes(a)));
  return `<div class="whatif">
    <div class="panel pad"><h2>What if a node goes down?</h2><p class="say" style="margin:12px 0 8px">${say}</p>
      <p class="muted" style="margin:0;font-size:13.5px">Pick a node above to see who depends on it. Each app stores its files on the nodes its discovery file names, and nodes do not copy to each other.</p>
      <p class="faint" style="margin:12px 0 0;font-size:12.5px;display:flex;gap:8px;align-items:center"><span class="pips" style="display:inline-flex;gap:3px"><i style="width:7px;height:7px;border-radius:2px;background:var(--cell-hi)"></i><i style="width:7px;height:7px;border-radius:2px;box-shadow:inset 0 0 0 1px var(--ink-3)"></i><i style="width:7px;height:7px;border-radius:2px;background:var(--cell-off)"></i></span>Each tile shows relay1 to relay5: used, the node you picked, not used.</p></div>
    <div class="apps" role="list">${order.map((a) => {
      const cls = lost.includes(a) ? 'lost' : thin.includes(a) ? 'thin' : '';
      return `<div class="app ${cls}" role="listitem"><span class="mono" style="font-size:13px">${esc(a.circuit)}</span><span class="pips" aria-label="${esc(a.nodes.map(short).join(', '))}">${S.cfg.nodes.map((n) => `<i class="${a.nodes.includes(n) ? (n === down ? 'gone' : 'on') : ''}"></i>`).join('')}</span></div>`;
    }).join('')}</div>
  </div>`;
}

function viewNetwork() {
  const m = S.map;
  if (!m) return `<p class="kicker">TapeRelay network</p><h1 class="skel">Reading the network…</h1>`;
  const sole = m.taperelay.filter((a) => a.nodes.length === 1);
  return `<p class="kicker">TapeRelay network on X Layer</p>
  <h1>${plural(m.taperelay.length, 'app')} keep files on TapeRelay. ${sole.length ? `${plural(sole.length, 'depends', 'depend')} on a single node.` : 'None depends on a single node.'}</h1>
  <p class="lede">Five nodes, all run by one team during the test. Gris checks each one without a key and grades it with a rule anyone can rerun on chain.</p>
  <section class="section"><div class="section-head"><h2>Nodes</h2><span class="faint" style="font-size:12.5px">live from each node and the TapeRelay registry</span></div>
    <div class="channels">${S.cfg.nodes.map(nodeChannel).join('')}</div>
    ${whatIf()}
  </section>
  <p class="foot">Counted from the discovery file of every TapeOut circuit on X Layer (${m.circuits.toLocaleString('en')} circuits on ${m.processors} processors), ${esc(m.at.slice(0, 16).replace('T', ' '))} UTC. <button class="btn ghost" data-act="recount">Recount from chain now</button></p>`;
}

// ---------- check a link ----------

const STEPS = ['Reading the link', 'Finding its nodes on X Layer', 'Opening the file index', 'Checking every object on every node', 'Reading package dates from the payment contract'];

function viewCheck() {
  const c = S.check;
  const ask = `<p class="kicker">Share-link checker</p><h1>Is this link still alive?</h1>
    <p class="lede">Paste a TapeRelay share link. Gris lists every block of the file and asks each node for it. <b>No wallet.</b> The key in your link stays in this page.</p>
    <form class="ask" data-form="check"><label class="field"><span class="sr">Share link</span><input name="link" autocomplete="off" spellcheck="false" placeholder="https://www.taperelay.com/f/…#k=…" value="${esc(c.input)}"></label><button class="btn primary" ${c.state === 'loading' ? 'disabled' : ''}>Check the link</button></form>
    <div class="hint"><button class="btn ghost" data-act="example">Try the TapeRelay whitepaper</button><span>Also accepts a public manifest hash with its circuit, like <span class="mono">hash@1.2.0</span>.</span></div>`;
  if (c.state === 'empty') return ask + `<div class="section empty">${MARK}<p style="margin:0">Nothing checked yet. Results appear here: one row per node, one cell per block.</p></div>`;
  if (c.state === 'loading') return ask + `<ol class="steps" aria-live="polite">${STEPS.map((s, i) => `<li class="${i < c.step ? 'done' : i === c.step ? 'now' : ''}"><i></i>${s}${i < c.step ? '' : i === c.step ? '…' : ''}</li>`).join('')}</ol>`;
  if (c.state === 'error') return ask + `<div class="section error" role="alert"><b>Could not check this link.</b><p style="margin:6px 0 0">${esc(c.error)}</p></div>`;
  return ask + result(c.report!);
}

function result(r: FileReport) {
  const exp = r.perNode.filter((n) => n.expected);
  const word = r.healthyCopies === 0 ? ['Down', 'bad'] : r.healthyCopies < 2 ? ['At risk', 'bad'] : r.healthyCopies < r.expectedCopies ? ['Thin', 'warn'] : ['Alive', ''];
  const problems = exp.filter((n) => n.state !== 'ok');
  const sentence = r.healthyCopies === r.expectedCopies
    ? `Every block is on all ${r.expectedCopies} of its nodes, at the right size${r.sampled.length ? ', and the bytes checked this round hash to their names' : ''}.`
    : `${plural(r.healthyCopies, 'healthy copy', 'healthy copies')} of ${r.expectedCopies}. ${problems.map((p) => `${short(p.host)}: ${stateText(p.state)}`).join('; ')}.`;
  const objs = r.file.objects;
  const head = `<div class="colhead" aria-hidden="true">${objs.map((o) => `<span title="${o.role}">${o.role === 'envelope' ? 'E' : o.role === 'manifest' ? 'M' : o.role === 'index' ? 'I' : 'B'}</span>`).join('')}</div>`;
  const rowFor = (host: string) => r.file.objects.map((o) => {
    const c = r.cells.find((x) => x.host === host && x.object === o.hash);
    const expected = r.perNode.find((n) => n.host === host)?.expected;
    if (!c) return cell('unchecked');
    if (!expected && c.state === 'missing') return cell('absent');
    return cell(c.state, r.sampled.includes(o.hash) && c.sample !== null, `${o.role} ${o.hash.slice(0, 12)}… on ${short(host)}: ${stateText(c.state)}`);
  }).join('');
  const grid = `<div class="grid" style="grid-template-columns:auto auto 1fr"><span></span>${head}<span></span>${r.perNode.map((n) => `<div class="lbl${n.expected ? '' : ' dim'}"><b>${short(n.host)}</b><small>${n.expected ? 'one of its nodes' : 'not one of its nodes'}</small></div><div class="cells">${rowFor(n.host)}</div><div class="state ${n.expected ? tone(n.state) + '-t' : 'faint'}">${n.expected ? stateText(n.state) : 'not stored here'}</div>`).join('')}</div>`;
  const mobile = `<div class="mcov">${r.perNode.filter((n) => n.expected).map((n) => `<div class="mnode"><div class="hd"><b>${short(n.host)}</b><span class="${tone(n.state)}-t" style="font-size:13px">${stateText(n.state)}</span></div><div class="cells">${rowFor(n.host)}</div><span class="faint" style="font-size:12px">${n.objectsOk} of ${n.objects} objects healthy</span></div>`).join('')}</div>`;
  return `<div class="verdict"><div class="word2 ${word[1]}">${word[0]}</div><p>${esc(sentence)}</p></div>
  <div class="facts"><span>File<b>${esc(r.file.name ?? r.file.id.slice(0, 16))}</b></span><span>Size<b class="num">${kib(r.file.size)}</b></span><span>Blocks and index<b class="num">${objs.length} objects</b></span><span>App<b class="mono">${esc((r.file.circuit ?? '').replace(/\.tape$/, ''))}</b></span><span>Kind<b>${r.file.kind === 'encrypted' ? 'encrypted' : 'public'}</b></span></div>
  <section class="section"><div class="section-head"><h2>Coverage map</h2><span class="faint" style="font-size:12.5px">${r.sampled.length} of ${new Set(objs.map((o) => o.hash)).size} objects fully hashed this round</span></div>
    <div class="panel pad cmap">${grid}${mobile}${legend()}</div></section>
  ${countdowns(r)}
  ${problems.length ? repairCard(r) : ''}`;
}

function countdowns(r: FileReport) {
  const now = Math.floor(Date.now() / 1000);
  const rows = r.perNode.filter((n) => n.expected).map((n) => {
    const p = S.check.paid[n.host];
    const c = p ? packageExpiry(p.nextExpiry, now) : null;
    const d = c ? daysLeft(c.at, now) : null;
    const t = d === null ? '' : d <= 7 ? 'bad' : d <= 30 ? 'warn' : '';
    return `<div class="row"><b>${short(n.host)}</b><span class="what muted">${c ? esc(c.text) : p ? 'No paid package: the free 5 GiB only, which does not expire.' : 'Package date could not be read.'}</span><span class="days num ${t}">${d !== null && d > 0 ? `${d}d` : '<span class="faint" style="font-size:15px">no date</span>'}</span></div>`;
  }).join('');
  return `<section class="section"><div class="section-head"><h2>Risk countdowns</h2><span class="faint" style="font-size:12.5px">deletion rules from the developer guide</span></div>
  <div class="panel pad"><div class="rows">${rows}
    <div class="row locked"><b>Over quota</b><span class="what">90 days after an app goes over its space, the newest records are removed. Usage needs the owner's signature.</span><span class="lock">owner only</span></div>
    <div class="row locked"><b>Unrecorded copy</b><span class="what">Bytes no longer recorded are deleted after 30 days (${RECYCLE_BIN_DAYS} more in the recycle bin after a key delete). Needs the owner's listing.</span><span class="lock">owner only</span></div>
  </div></div></section>`;
}

function repairCard(r: FileReport) {
  const bad = r.perNode.filter((n) => n.expected && n.state !== 'ok');
  const src = r.perNode.find((n) => n.expected && n.state === 'ok');
  return `<section class="section"><div class="section-head"><h2>Repair</h2></div><div class="panel pad">
    <p style="margin:0 0 6px;font-size:17px">Restore ${bad.map((b) => short(b.host)).join(' and ')} ${src ? `from ${short(src.host)}, which still has every block` : 'once a node with every block is found'}.</p>
    <p class="muted" style="margin:0">Repair first asks the node to re-record bytes it still holds, then copies what is missing. Nothing is paid and no transaction is sent; the proof is the nodes' own answers.</p>
    <div style="display:flex;gap:14px;align-items:center;margin-top:16px;flex-wrap:wrap"><button class="btn primary" data-act="repair" disabled>Repair with my signature</button><span class="lock">Turns on when signed checks are switched on. Only the app's owner can sign.</span></div>
  </div></section>`;
}

// ---------- nodes (scorecards) ----------

function viewNodes() {
  const sc = S.score;
  const head = `<p class="kicker">Node scorecards</p><h1>Every node, graded by a rule anyone can rerun.</h1>
    <p class="lede">Each round checks five things: reachable, recorded, right size, right bytes, fast enough. A TapeOut circuit turns them into a grade: one failed round is <b>degraded</b>, three in a row is <b>down</b>, one good round resets it.</p>`;
  if (!S.cfg.scorecard) return head + `<div class="section empty">${MARK}<p style="margin:0 0 6px"><b>The on-chain scorecard starts with the watcher.</b></p><p style="margin:0">Until then this page grades each node live, from this browser, for one round.</p></div>` + liveGrades();
  if (!sc) return head + `<div class="section cards">${S.cfg.nodes.map(() => '<div class="card"><div class="v skel">healthy</div><div class="strip skel"></div></div>').join('')}</div>`;
  if ('error' in sc) return head + `<div class="section error" role="alert"><b>Could not read the scorecard.</b><p style="margin:6px 0 0">${esc(sc.error)}</p></div>` + liveGrades();
  const cards = S.cfg.nodes.map((host) => {
    const all = sc.history[host] ?? [];
    // Start at this node's first record: epochs before the scorecard existed are not gaps.
    const first = all.findIndex((x) => x.epoch);
    const h = first < 0 ? [] : all.slice(first);
    const rec = h.filter((x) => x.epoch);
    const last = rec.at(-1);
    const v = last ? last.verdict : -1;
    const avail = rec.length ? Math.round((rec.filter((x) => x.verdict === 0).length / rec.length) * 100) : null;
    const lat = rec.length ? rec.map((x) => x.latencyMs).sort((a, b) => a - b)[Math.floor(rec.length / 2)] : null;
    const leds = last ? ledsFor(last.bits, last.objectsChecked > 0) : '';
    return `<article class="card ${v > 0 ? verdictTone(v) : ''}"><div class="top"><div><h3>${short(host)}</h3><span class="faint mono" style="font-size:12px">operator ${OPERATOR[host]}</span></div><div class="v ${v > 0 ? verdictTone(v) : ''}">${v < 0 ? '<span class="faint">no record</span>' : VERDICT[v]}</div></div>
      <div class="stats"><div>healthy rounds<b>${avail === null ? '–' : avail + '%'}</b></div><div>median latency<b>${lat === null ? '–' : lat + ' ms'}</b></div><div>objects ok<b>${last ? (last.objectsChecked ? `${last.objectsOk}/${last.objectsChecked}` : '<span class="faint" style="font-size:13px;font-family:var(--sans)">no watched file</span>') : '–'}</b></div></div>
      <div><div class="strip" aria-label="last ${h.length} epochs">${h.map((x) => `<i class="${!x.epoch ? 'gap' : x.verdict ? 'd' + x.verdict : ''}" title="${x.epoch ? `epoch ${x.epoch}: ${VERDICT[x.verdict]}` : 'no record (gap)'}"></i>`).join('')}</div>
      <div class="kv faint" style="margin-top:6px"><span>${plural(rec.length, 'epoch')} recorded</span><span>${h.length - rec.length ? `${plural(h.length - rec.length, 'gap')}, shown empty` : 'no gaps'}</span></div></div>
      <div class="leds">${leds}</div></article>`;
  }).join('');
  return head + `<p class="foot" style="margin-top:20px">Read from scorecard <span class="mono">${esc(S.cfg.scorecard)}</span> · ${sc.info.batches} epochs written · graded by TapeOut circuit #${sc.info.verdictCircuitId} on <span class="mono">${esc(sc.info.verdictCircuits.slice(0, 10))}…</span> · writer <span class="mono">${esc(sc.info.watcher.slice(0, 10))}…</span></p><div class="section cards">${cards}</div>`;
}

function ledsFor(bits: number, tested: boolean) {
  const names = ['reachable', 'recorded', 'right size', 'right bytes', 'fast enough'];
  return names.map((n, i) => {
    const on = (bits >> i) & 1;
    const na = !tested && i > 0 && i < 4;
    return `<span class="led ${na ? 'na' : on ? '' : 'off'}" title="${na ? 'not tested this round: no watched file on this node' : on ? 'passed' : 'failed'}"><i></i>${n}</span>`;
  }).join('');
}

function liveGrades() {
  const r = S.check.report;
  const cards = S.cfg.nodes.map((host) => {
    const live = S.live.find((n) => n.host === host);
    const expected = !!r?.perNode.find((n) => n.host === host && n.expected);
    const b: Bits = r && expected ? bitsFor(host, [r], !!live?.ok) : { reachable: !!live?.ok, recorded: true, sizeMatch: true, hashMatch: true, latencyInBand: !!live?.ok && (live?.ms ?? 9999) <= 3000 };
    const v = verdictStep(b, 0).verdict;
    const bits = (b.reachable ? 1 : 0) | (b.recorded ? 2 : 0) | (b.sizeMatch ? 4 : 0) | (b.hashMatch ? 8 : 0) | (b.latencyInBand ? 16 : 0);
    return `<article class="card ${v === 'healthy' ? '' : tone(v as any)}"><div class="top"><div><h3>${short(host)}</h3><span class="faint mono" style="font-size:12px">operator ${OPERATOR[host]}</span></div><div class="v ${v === 'healthy' ? '' : tone(v as any)}">${live ? v : '<span class="skel">healthy</span>'}</div></div>
      <div class="stats"><div>answer time<b>${live ? live.ms + ' ms' : '–'}</b></div><div>objects ok<b>${r && expected ? `${r.perNode.find((n) => n.host === host)!.objectsOk}/${r.file.objects.length}` : '–'}</b></div><div>round<b>live</b></div></div>
      <div class="leds">${ledsFor(bits, !!(r && expected))}</div></article>`;
  }).join('');
  return `<div class="section"><div class="section-head"><h2>This round, from your browser</h2><span class="faint" style="font-size:12.5px">${r ? `with ${esc(r.file.name ?? 'your file')}` : 'check a link to test the stored bytes too'}</span></div><div class="cards">${cards}</div></div>`;
}

// ---------- alerts ----------

function viewAlerts() {
  const cut = S.live.filter((n) => n.standing?.cutoff.open);
  const list = [
    ...cut.map((n) => ({ level: 'bad' as const, text: `A forced cutoff was proposed on ${short(n.host)}. The arbiter can execute it from ${day(n.standing!.cutoff.executableAt)}. Files there need other copies before then.`, at: n.standing!.cutoff.proposedAt * 1000 })),
    ...S.live.filter((n) => !n.ok).map((n) => ({ level: 'warn' as const, text: `${short(n.host)} is not answering from your browser.`, at: S.liveAt })),
    ...S.alerts,
  ];
  const calm = `<div class="alert"><i></i><div><b>No cutoff proposed on any node.</b><div class="muted" style="font-size:13.5px">Gris reads the TapeRelay registry. A proposal gives 3 days of warning before a node can be pushed out.</div></div><time>${S.liveAt ? new Date(S.liveAt).toISOString().slice(11, 16) + ' UTC' : ''}</time></div>`;
  return `<p class="kicker">Alerts and repair</p><h1>Know before a copy disappears.</h1>
  <p class="lede">The deletion rules keep running whether anyone watches or not. Gris watches the nodes and the registry, and tells you while there is still time to act.</p>
  <section class="section"><div class="section-head"><h2>Now</h2></div><div class="alerts">${list.length ? list.map((a) => `<div class="alert ${a.level}"><i></i><div>${esc(a.text)}</div><time>${new Date(a.at).toISOString().slice(0, 16).replace('T', ' ')}</time></div>`).join('') : ''}${cut.length ? '' : calm}</div></section>
  <section class="section two">
    <div class="panel pad"><h2>Get alerts</h2><ol class="flow"><li>Sign once as the app's owner.</li><li>Gris sends alerts as gas-free TapeRelay messages to your app, and to Telegram if you add a bot.</li><li>You hear about a missing copy, a cutoff or a deadline days ahead.</li></ol>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><button class="btn primary" disabled>Subscribe with my signature</button><span class="lock">Turns on with signed checks.</span></div></div>
    <div class="panel pad"><h2>Repair a copy</h2><ol class="flow"><li>Gris finds the node that lost a copy and one that still has it.</li><li>You sign in this page. Your key never leaves it.</li><li>The node re-records or receives the bytes. The proof is its answer, shown here.</li></ol>
      <div style="display:flex;gap:14px;align-items:center;flex-wrap:wrap"><button class="btn" data-act="repair" disabled>Repair with my signature</button><span class="lock">Turns on with signed checks.</span></div></div>
  </section>`;
}

// ---------- states gallery ----------

function viewStates() {
  const st: Array<[CellState, string]> = [['ok', 'Every block present, right size, right bytes.'], ['missing', 'The node answers 404 for this block.'], ['taken-down', 'The operator took it down for legal reasons (HTTP 451).'], ['unreachable', 'The node did not answer, or answered 429 or 5xx.'], ['size-mismatch', 'The length differs from the known size.'], ['hash-mismatch', 'The bytes do not hash to the block\'s name.'], ['unreadable', 'The node says it has it, but the bytes cannot be read.'], ['recorded-unreadable', 'The owner\'s listing says it is recorded there, but it cannot be read.'], ['unrecorded', 'The bytes are there but no longer recorded, so they will be deleted.']];
  const verdicts = [0, 1, 2].map((v) => `<article class="card ${verdictTone(v)}"><div class="top"><h3>relay${v + 1}</h3><div class="v ${verdictTone(v)}">${VERDICT[v]}</div></div><div class="strip">${Array.from({ length: 24 }, (_, i) => `<i class="${i === 9 ? 'gap' : v && i > 21 - v * 2 ? 'd' + Math.min(v, i > 21 ? v : 1) : ''}"></i>`).join('')}</div><div class="leds">${ledsFor(v === 0 ? 31 : v === 1 ? 29 : 28, true)}</div></article>`).join('');
  return `<span class="example">Example data</span><p class="kicker">Every state, designed</p><h1>What each square means.</h1>
  <p class="lede">These are examples, not live data. Live screens use the same parts.</p>
  <section class="section"><div class="section-head"><h2>Cells</h2></div><div class="gallery">${st.map(([s, t]) => `<div class="panel pad" style="display:grid;grid-template-columns:auto 1fr;gap:14px;align-items:start">${cell(s)}<div><b class="${tone(s)}-t">${esc(stateText(s))}</b><div class="muted" style="font-size:13.5px">${esc(t)}</div></div></div>`).join('')}</div></section>
  <section class="section"><div class="section-head"><h2>Grades</h2></div><div class="cards">${verdicts}</div></section>
  <section class="section"><div class="section-head"><h2>Page states</h2></div><div class="two">
    <div class="empty">${MARK}<p style="margin:0">Empty: nothing checked yet.</p></div>
    <div class="panel pad"><ol class="steps" style="margin:0">${STEPS.slice(0, 4).map((s, i) => `<li class="${i < 2 ? 'done' : i === 2 ? 'now' : ''}"><i></i>${s}</li>`).join('')}</ol></div>
    <div class="error"><b>Could not check this link.</b><p style="margin:6px 0 0">No node could serve the envelope. The file may be deleted, or every node is down.</p></div>
    <div class="alert bad" style="align-self:start"><i></i><div>A forced cutoff was proposed on relay3. The arbiter can execute it in 3 days.</div><time>example</time></div>
  </div></section>`;
}

// ---------- routing and loading ----------

const ROUTES: Record<string, () => string> = { '': viewNetwork, check: viewCheck, nodes: viewNodes, alerts: viewAlerts, states: viewStates };
function route() { return location.hash.replace(/^#\/?/, '').split('?')[0]; }
function render() {
  const r = route();
  const v = ROUTES[r] ?? viewNetwork;
  $('#view').innerHTML = v();
  document.querySelectorAll('.nav a, .tabs-m a').forEach((a) => { if ((a as HTMLAnchorElement).hash.replace(/^#\/?/, '') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const ok = S.live.filter((n) => n.ok).length, cut = S.live.some((n) => n.standing?.cutoff.open);
  $('#pulse').innerHTML = S.live.length ? `<span class="dot ${cut ? 'bad' : ok < S.cfg.nodes.length ? 'warn' : ''}"></span><span>${ok} of ${S.cfg.nodes.length} nodes answering</span><span class="long faint">· ${cut ? 'cutoff proposed' : 'no cutoff'}</span>` : '<span class="dot"></span><span>Reading the nodes…</span>';
}

async function loadLive() {
  const rows = await Promise.all(S.cfg.nodes.map(async (host): Promise<NodeLive> => {
    const i = await nodeInfoBrowser(host);
    const op = i.operatorId ?? OPERATOR[host] ?? null;
    const standing = op ? await standingOf(S.rpc, op).catch(() => null) : null;
    return { host, ok: i.ok, ms: i.ms, operatorId: op, standing };
  }));
  S.live = rows; S.liveAt = Date.now(); render();
}

async function loadScore() {
  if (!S.cfg.scorecard) return;
  const rpc = S.cfg.scorecardRpc ? browserRpc([S.cfg.scorecardRpc]) : S.rpc;
  try {
    const info = await scorecardInfo(rpc, S.cfg.scorecard);
    const history: Record<string, ScoreRecord[]> = {};
    for (const host of S.cfg.nodes) history[host] = info.lastEpoch ? await historyOf(rpc, S.cfg.scorecard, OPERATOR[host], info.lastEpoch, 36) : [];
    S.score = { info, history };
  } catch (e) { S.score = { error: String((e as Error)?.message ?? e) }; }
  if (route() === 'nodes') render();
}

async function runCheck(raw: string) {
  const c = S.check;
  c.input = raw.trim(); c.state = 'loading'; c.step = 0; c.error = ''; c.paid = {}; render();
  const step = (n: number) => { c.step = n; if (route() === 'check') render(); };
  try {
    const readers = browserReaders(S.rpc);
    const m = /^(?:0x)?([0-9a-fA-F]{64})@(.+)$/.exec(c.input);
    let file;
    if (m) { step(1); const nodes = await readers.nodesOf(m[2]); step(2); file = await manifestFile(m[1].toLowerCase(), nodes, m[2], readers); }
    else {
      const p = parseInput(c.input);
      if (p.kind !== 'share-link') throw new Error(p.kind === 'invalid' ? p.reason : 'Paste a share link. A circuit name shows its nodes on the Network page; a manifest hash needs its circuit, like hash@1.2.0.');
      step(1); const nodes = await readers.nodesOf(parseLinkCircuit(c.input)); step(2);
      file = await shareLinkFile(c.input, readers, nodes);
    }
    step(3);
    const report = await checkFile(file, { extraHosts: S.cfg.nodes, sampleSize: 4, concurrency: 6 });
    step(4);
    for (const n of report.perNode.filter((x) => x.expected)) c.paid[n.host] = file.circuit ? await paidOf(S.rpc, OPERATOR[n.host], file.circuit).catch(() => null) : null;
    c.report = report; c.state = 'done';
    const label = file.name ?? 'Your file';
    if (report.healthyCopies < report.expectedCopies) S.alerts.unshift({ level: report.healthyCopies < 2 ? 'bad' : 'warn', text: `${label}: ${report.summary}`, at: Date.now() });
  } catch (e) {
    c.state = 'error'; c.error = String((e as Error)?.message ?? e);
  }
  render();
}
const parseLinkCircuit = (link: string) => decodeURIComponent(new URL(link).pathname.split('/')[2] ?? '');

async function recount() {
  const btn = document.querySelector('[data-act=recount]') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Counting every circuit on chain…'; }
  try {
    const m = await networkMap(S.rpc);
    S.map = { at: m.at, processors: m.processors, circuits: m.circuits, taperelay: m.taperelay.map((c) => ({ circuit: c.circuit, nodes: c.nodes })) };
  } catch (e) { if (btn) btn.textContent = `Could not recount: ${String((e as Error)?.message ?? e).slice(0, 60)}`; return; }
  render();
}

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const w = t.closest('[data-whatif]') as HTMLElement | null;
  if (w) { S.whatIf = w.dataset.whatif!; render(); return; }
  const a = (t.closest('[data-act]') as HTMLElement | null)?.dataset.act;
  if (a === 'example') { location.hash = '#/check'; void runCheck(S.cfg.example); }
  if (a === 'recount') void recount();
  if (a === 'repair') void repairMissing().catch(() => {});
});
document.addEventListener('submit', (e) => {
  const f = e.target as HTMLFormElement;
  if (f.dataset.form === 'check') { e.preventDefault(); void runCheck(String(new FormData(f).get('link') ?? '')); }
});
window.addEventListener('hashchange', () => { render(); ($('#view') as HTMLElement).focus({ preventScroll: true }); window.scrollTo(0, 0); });
$('#theme').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = cur === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('gris-theme', document.documentElement.dataset.theme); } catch { /* private mode */ }
});

(async function boot() {
  try { const t = localStorage.getItem('gris-theme'); if (t) document.documentElement.dataset.theme = t; } catch { /* private mode */ }
  if (params.get('theme')) document.documentElement.dataset.theme = params.get('theme')!;
  S.cfg = await (await fetch('config.json')).json();
  if (params.get('scorecard')) S.cfg.scorecard = params.get('scorecard');
  if (params.get('scorecardRpc')) S.cfg.scorecardRpc = params.get('scorecardRpc');
  S.rpc = browserRpc(S.cfg.rpc);
  render();
  S.map = await (await fetch('network.json')).json().catch(() => null);
  render();
  void loadLive();
  void loadScore();
  const auto = params.get('check');
  if (auto) void runCheck(auto === 'example' ? S.cfg.example : auto);
  void worst; void hostOf;
})();
