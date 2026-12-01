// The Gris dashboard. One small module, no framework: every screen is a function that returns HTML for #view.
// All checks run in this page, keyless, against the TapeRelay nodes and the X Layer RPC.
import { checkFile, fileVerdict, worst } from '../engine/checks.ts';
import { shareLinkFile, parseInput, manifestFile } from '../engine/inputs.ts';
import { packageExpiry, daysLeft, RECYCLE_BIN_DAYS } from '../engine/countdown.ts';
import { hostOf } from '../engine/http.ts';
import type { CellState, FileReport } from '../engine/types.ts';
import { browserReaders, browserRpc, historyOf, nodeInfoBrowser, paidOf, scorecardInfo, standingOf, type ScoreRecord, type Standing } from './readers.ts';
import { networkMap } from '../engine/network.ts';
import { SIGNED_FEATURES } from '../signed/flag.ts';
import { listenForWallets } from './wallets.ts';
import { BOT_USERNAME } from '../signed/telegram-code.ts';
import { PLANS, ASK_ABOVE, type PlanId } from '../signed/payment.ts';
import { T, LANG, LANG_KEY, detectLang, list, setLang, type Lang } from '../i18n/site.ts';
import { proveAll } from './proof.ts';
import { loadNode, viewNode, type NodeState } from './nodepage.ts';
import { builtInNetlist, loadNetlist, newCircuitState, rerunLatest, viewCircuit } from './circuit.ts';

type Cfg = { rpc: string[]; scorecard: string | null; scorecardRpc: string | null; nodes: string[]; example: string; grisCircuit?: string | null; canonical?: string | null; mirror?: string | null; payTo?: string | null; guideFile?: string | null };
type MapData = { at: string; processors: number; circuits: number; taperelay: Array<{ circuit: string; nodes: string[]; title?: string | null }> };
type NodeLive = { host: string; ok: boolean; ms: number; operatorId: string | null; standing: Standing | null; inboxDays: number | null };

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const short = (h: string) => h.replace('.taperelay.com', '');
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
  circuit: newCircuitState(),
  node: null as NodeState | null,
  circuitLoading: false,
  deepLink: '',
  score: null as null | { info: Awaited<ReturnType<typeof scorecardInfo>>; history: Record<string, ScoreRecord[]> } | { error: string; tries: number } | { loading: true; attempt: number; of: number },
};

// ---------- shared parts ----------

const logo = () => document.querySelector('.brand .logo')?.outerHTML ?? '';
const name = (a: { circuit: string; title?: string | null }) => a.title ?? a.circuit;
const tone = (s: CellState | 'healthy' | 'degraded' | 'down') => (['ok', 'healthy'].includes(s) ? '' : ['missing', 'hash-mismatch', 'recorded-unreadable', 'taken-down', 'down'].includes(s) ? 'bad' : 'warn');
const verdictTone = (v: number) => (v === 0 ? '' : v === 1 ? 'warn' : 'bad');
const VERDICT = () => list(T.verdicts);
const stateText = (s: CellState) => T.states[s];
/** Names, hosts and other data that are never translated: marked for the browser's own translator too. */
const nt = (html: string) => `<span translate="no">${html}</span>`;

function cell(state: CellState | 'absent' | 'unchecked', sampled = false, title = '') {
  return `<span class="c ${state}${sampled ? ' s' : ''}" title="${esc(title || (state === 'absent' ? T.cellAbsent : state === 'unchecked' ? T.cellUnchecked : stateText(state as CellState)))}"></span>`;
}

function legendItems() {
  const L: Array<[string, string]> = [['ok', T.lgOk], ['missing', T.lgMissing], ['taken-down', T.lgTaken], ['unreachable', T.lgUnreachable], ['size-mismatch', T.lgSize], ['hash-mismatch', T.lgHash], ['absent', T.lgAbsent]];
  return `${L.map(([c, t]) => `<span>${cell(c as CellState)}${esc(t)}</span>`).join('')}<span><span class="c s"></span>${T.lgHashed}</span><span class="faint">${T.lgLetters}</span>`;
}
const legend = () => `<div class="legend">${legendItems()}</div><details class="key"><summary>${T.lgSummary}</summary><div class="legend">${legendItems()}</div></details>`;

/** Apps sorted by how many nodes they use, fewest first. */
const appsByRisk = () => [...(S.map?.taperelay ?? [])].sort((a, b) => a.nodes.length - b.nodes.length || name(a).localeCompare(name(b)));

/** The signature grid: one row per node, one column per app, a square where the app keeps its files. */
function matrix() {
  const apps = appsByRisk();
  return `<div class="mx" style="--n:${apps.length}" role="img" aria-label="${T.matrixAria(apps.length, S.cfg.nodes.length)}">${S.cfg.nodes.map((n) => `<div class="r"><span>${short(n)}</span>${apps.map((a) => `<i class="q ${a.nodes.includes(n) ? (a.nodes.length === 1 ? 'hi' : 'on') : ''}"></i>`).join('')}</div>`).join('')}</div>`;
}

// ---------- home ----------

function viewHome() {
  const m = S.map;
  const sole = m ? m.taperelay.filter((a) => a.nodes.length === 1) : [];
  const node = sole[0] ? short(sole[0].nodes[0]) : '';
  const finding = !m ? `<span class="skel">${T.findingLoading}</span>`
    : sole.length ? T.findingSole(sole.length, m.taperelay.length, esc(node))
    : T.findingAll(m.taperelay.length);
  return `<section class="hero"><div>
    <p class="kicker">${T.heroKicker}</p>
    <h1>Gris.<br><span>${T.heroSpan}</span></h1>
    <p class="lede">${T.heroLede}</p>
    <p class="claim">${T.heroClaim}</p>
    <p class="finding"><span class="dot" style="margin-top:7px"></span><span>${finding}</span></p>
    <div class="actions"><a class="btn primary" href="#/check">${T.btnCheck}</a><a class="btn" href="#/network">${T.btnNetwork}</a></div>
  </div>
  <figure class="art" style="margin:0">${m ? matrix() : '<div class="skel" style="height:110px"></div>'}
    <figcaption class="cap"><span>${T.figCap}${sole.length ? T.figCapHi(sole.length) : ''}</span><span class="num">${m ? T.nApps(m.taperelay.length) : ''}</span></figcaption></figure></section>
  <section class="steps3">
    <div><span class="n">01</span><b>${T.step1T}</b><p>${T.step1}</p></div>
    <div><span class="n">02</span><b>${T.step2T}</b><p>${T.step2}</p></div>
    <div><span class="n">03</span><b>${T.step3T}</b><p>${T.step3}</p></div>
  </section>
  <section class="bench" id="bench" aria-labelledby="bench-h">
    <p class="kicker">${T.benchKicker}</p>
    <h2 id="bench-h">${T.benchH}</h2>
    <p class="muted">${T.benchSub}</p>
    <div class="bt" role="table" aria-label="${T.benchAria}">
      <div class="br bh" role="row"><span role="columnheader"></span><span role="columnheader">${T.benchColKeyless}</span><span role="columnheader">${T.benchColGris}</span></div>
      <div class="br" role="row"><span role="rowheader">${T.benchBefore}</span><span class="mono" role="cell">200 200 200</span><span role="cell">${T.benchAll3}</span></div>
      <div class="br hit" role="row"><span role="rowheader">${T.benchAfter}</span><span role="cell"><span class="mono">200 200 200</span><br><small>${T.benchLooks}</small></span><span role="cell">${T.benchThin}<br><small>${T.benchSent}</small></span></div>
      <div class="br" role="row"><span role="rowheader">${T.benchOneSig}</span><span role="cell">${T.benchServed}</span><span role="cell">${T.benchAlive}<br><small>${T.benchClear}</small></span></div>
    </div>
    <p class="foot">${T.benchFoot}</p>
  </section>
  ${startHere(true)}
  ${faq()}`;
}

/**
 * Start here: five things a judge can do with no wallet. Step 1 uses config.json's guideFile, a public hash@app (never
 * a share link with a key); without one, it opens the checker empty.
 */
function guideSteps() {
  const f = S.cfg.guideFile ?? null;
  const safe = f && /^(?:0x)?[0-9a-fA-F]{64}@[0-9.]+(?:\.tape)?$/.test(f) ? f : null;
  return [
    { n: '1', title: T.g1T, body: safe ? T.g1Safe : T.g1Plain, href: safe ? `#/check?link=${encodeURIComponent(safe)}` : '#/check', cta: safe ? T.g1CtaSafe : T.g1CtaPlain },
    { n: '2', title: T.g2T, body: T.g2, href: '#/nodes', cta: T.g2Cta },
    { n: '3', title: T.g3T, body: T.g3, href: '#/circuit?prove=1', cta: T.g3Cta },
    { n: '4', title: T.g4T, body: T.g4, href: '#/node/relay2.taperelay.com', cta: nt('relay2') },
    { n: '5', title: T.g5T, body: T.g5, href: '#/alerts', cta: T.g5Cta },
  ];
}
function startHere(compact: boolean) {
  const steps = guideSteps();
  return `<section class="section start${compact ? ' compact' : ''}"><div class="head"><h2>${T.startH}</h2><span class="faint">${T.noWallet}${compact ? ` · <a href="#/guide">${T.theGuide}</a>` : ''}</span></div>
    <ol class="steps5">${steps.map((s) => `<li><span class="n">${s.n}</span><div><b>${s.title}</b>${compact ? '' : `<p>${s.body}</p>`}</div><a class="btn" href="${s.href}">${s.cta}</a></li>`).join('')}</ol></section>`;
}
function viewGuide() {
  return `<p class="kicker">${T.startH}</p><h1>${T.guideH}</h1>
  <p class="lede">${T.guideLede}</p>
  ${startHere(false)}`;
}

/** Short answers, kept exact (video/NOTES.md "Claims to keep exact"). */
const FAQ = (): Array<[string, string]> => [
  [T.faq1Q, T.faq1A], [T.faq2Q, T.faq2A], [T.faq3Q, T.faq3A], [T.faq4Q, T.faq4A], [T.faq5Q, T.faq5A], [T.faq6Q, T.faq6A],
  [T.faq7Q, T.faq7A], [T.faq8Q, T.faq8A], [T.faq9Q, T.faq9A], [T.faq10Q, T.faq10A], [T.faq11Q, T.faq11A],
];
const faq = () => `<section class="section faq" id="faq"><div class="head"><h2>${T.faqH}</h2></div>${FAQ().map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</section>`;

// ---------- network ----------

function viewNetwork() {
  const m = S.map;
  if (!m) return `<p class="kicker">${T.netKicker}</p><h1 class="skel">${T.netLoading}</h1>`;
  const sole = m.taperelay.filter((a) => a.nodes.length === 1);
  const soleNodes = [...new Set(sole.map((a) => a.nodes[0]))];
  const h1 = sole.length ? T.netH1Sole(sole.length, soleNodes.map(short).join(T.and)) : T.netH1All;
  const insight = sole.length ? `<div class="insight">${sole.map((a) => `<div><span class="nm" translate="no">${esc(name(a))}</span><small>${a.title ? nt(esc(a.circuit)) + ' · ' : ''}${T.netOnly(nt(esc(a.nodes.map(short).join(', '))))}</small><span class="muted" style="font-size:14px">${T.netAddOne}</span></div>`).join('')}</div>` : '';
  return `<p class="kicker">${T.netKicker}</p><h1>${esc(h1)}</h1>
  <p class="lede">${T.netLede(m.taperelay.length)}${sole.length ? T.netLedeSole(sole.length) : ''}</p>
  <div class="section" style="margin-top:28px">${insight}</div>
  ${sole.length ? beforeAfter(sole, soleNodes) : ''}
  <section class="section whatif"><div class="side">${whatIfSide()}</div><div>${dependencyRows()}</div></section>
  <section class="section"><div class="head"><h2>${T.netNodesH}</h2><span class="faint">${T.netNodesSub}</span></div>${nodeTable()}</section>
  <p class="foot">${T.netFoot(m.circuits.toLocaleString('en'), m.processors, esc(m.at.slice(0, 16).replace('T', ' ')))}<button class="link" data-act="recount">${T.netRecount}</button></p>`;
}

/** For the single-node apps: today against one more node, from the same what-if counts. */
function beforeAfter(sole: Array<{ circuit: string; nodes: string[]; title?: string | null }>, soleNodes: string[]) {
  const down = soleNodes[0];
  const now = whatIfCounts(down);
  const after = now.apps.map((a) => (sole.includes(a) ? { ...a, nodes: [...a.nodes, S.cfg.nodes.find((n) => !a.nodes.includes(n))!] } : a));
  const lostAfter = after.filter((a) => a.nodes.includes(down) && a.nodes.length === 1).length;
  const h = esc(short(down));
  return `<section class="section ba"><div class="head"><h2>${T.baH(sole.length)}</h2><span class="faint">${T.baSub}</span></div>
    <div class="ba-grid">
      <div class="ba-c"><span class="kick">${T.baToday}</span><b>${T.baOneNode(h)}</b><p>${T.baDark(h, now.lost.length)}</p></div>
      <div class="ba-c good"><span class="kick">${T.baWith}</span><b>${T.baTwo}</b><p>${lostAfter === 0 ? T.baAfterOk(h, sole.length) : T.baAfterLost(h, lostAfter)}</p></div>
    </div>
    <p class="faint" style="margin:10px 0 0;font-size:13px">${T.baFoot}<button class="link" data-whatif="${down}">${T.baShow(h)}</button></p></section>`;
}

function whatIfCounts(down: string) {
  const apps = S.map?.taperelay ?? [];
  const touched = apps.filter((a) => a.nodes.includes(down));
  const lost = touched.filter((a) => a.nodes.length === 1);
  const thin = touched.filter((a) => a.nodes.length === 2);
  return { apps, touched, lost, thin, fine: apps.length - lost.length - thin.length };
}

function whatIfSide() {
  const down = S.whatIf;
  const { touched, lost, thin, fine } = whatIfCounts(down);
  const say = !touched.length ? T.wiNone(short(down)) : T.wiSay(short(down), lost.length, thin.length);
  return `<h2>${T.wiH}</h2>
    <div class="seg" role="group" aria-label="${T.wiPick}">${S.cfg.nodes.map((n) => `<button data-whatif="${n}" aria-pressed="${n === down}" translate="no">${short(n).replace('relay', 'relay ')}</button>`).join('')}</div>
    <p class="big-say">${say}</p>
    <div class="tally"><div class="${lost.length ? 'w' : ''}"><b>${lost.length}</b>${T.wiLose}</div><div><b>${thin.length}</b>${T.wiOne}</div><div><b>${fine}</b>${T.wiTwo}</div></div>
    <p class="faint" style="margin:0;font-size:13px">${T.wiNote}</p>`;
}

function dependencyRows() {
  const down = S.whatIf;
  const order = appsByRisk().sort((a, b) => {
    const r = (x: typeof a) => (x.nodes.includes(down) ? (x.nodes.length === 1 ? 0 : x.nodes.length === 2 ? 1 : 2) : 3);
    return r(a) - r(b);
  });
  return `<div class="colk"><span>${T.depApp}</span><span class="cells">${S.cfg.nodes.map((n) => `<span>${short(n).replace('relay', 'r')}</span>`).join('')}</span><span style="text-align:right">${T.depIf(short(down))}</span></div>
  <div class="deps" role="list">${order.map((a) => {
    const hit = a.nodes.includes(down);
    const left = a.nodes.filter((n) => n !== down).length;
    const cls = hit && left === 0 ? 'lost' : hit && left === 1 ? 'thin' : '';
    const say = !hit ? T.depNot : left === 0 ? T.depLoses : left === 1 ? T.depOne : T.depLeft(left);
    return `<div class="dep ${cls}" role="listitem"><span class="nm" translate="no"><b${a.title ? '' : ' class="mono" style="font-weight:500"'}>${esc(name(a))}</b>${a.title ? `<small>${esc(a.circuit)}</small>` : ''}</span><span class="cells">${S.cfg.nodes.map((n) => `<i class="q ${a.nodes.includes(n) ? (n === down ? (left === 0 ? 'lost' : 'gone') : 'hi') : ''}" title="${short(n)}"></i>`).join('')}</span><span class="say">${say}</span></div>`;
  }).join('')}</div>`;
}

function nodeTable() {
  const total = S.map?.taperelay.length ?? 0;
  return `<div class="tbl"><div class="tr th"><span>${T.ntNode}</span><span>${T.ntNow}</span><span class="reg">${T.ntReg}</span><span>${T.ntApps}</span></div>${S.cfg.nodes.map((host) => {
    const live = S.live.find((n) => n.host === host);
    const st = live?.standing;
    const count = S.map ? S.map.taperelay.filter((c) => c.nodes.includes(host)).length : 0;
    const now = !live ? `<span class="skel">${T.ntChecking}</span>` : live.ok ? `<span class="dot"></span>${T.ntAnswering} · <span class="num">${live.ms} ms</span>` : `<span class="dot warn"></span><span class="warn-t">${T.ntNotAnswering}</span>`;
    const reg = !st ? '<span class="faint">…</span>' : st.cutoff.open ? `<span class="bad-t">${T.ntCutoff(T.day(st.cutoff.executableAt))}</span>` : st.inGoodStanding ? T.ntGood : `<span class="bad-t" translate="no">${esc(st.status)}</span>`;
    return `<div class="tr"><span><b>${short(host)}</b> <span class="faint mono" style="font-size:12px">${T.ntOp(OPERATOR[host])}</span></span><span class="st">${now}</span><span class="reg muted">${reg}</span><span class="bar2"><span class="meter"><i style="width:${total ? (count / total) * 100 : 0}%"></i></span><span class="num" style="text-align:right">${count}/${total}</span></span></div>`;
  }).join('')}</div>`;
}

// ---------- check a link ----------

const STEPS = () => list(T.stepsLoad);

function viewCheck() {
  const c = S.check;
  const ask = `<p class="kicker">${T.ckKicker}</p><h1>${T.ckH1}</h1>
    <p class="lede">${T.ckLede}</p>
    <form class="ask" data-form="check"><label class="field"><span class="sr">${T.ckLabel}</span><input name="link" autocomplete="off" spellcheck="false" placeholder="https://www.taperelay.com/f/…#k=…" value="${esc(c.input)}"></label><button class="btn primary" ${c.state === 'loading' ? 'disabled' : ''}>${T.ckBtn}</button></form>
    <div class="hint"><button class="link" data-act="example">${T.ckExample}</button><span>${T.ckHashHint}</span></div>`;
  if (c.state === 'empty') return ask + `<div class="section empty">${logo()}<p style="margin:0">${T.ckEmpty}</p></div>`;
  if (c.state === 'loading') return ask + `<ol class="load" aria-live="polite">${STEPS().map((s, i) => `<li class="${i < c.step ? 'done' : i === c.step ? 'now' : ''}"><i></i>${s}${i === c.step ? '…' : ''}</li>`).join('')}</ol>`;
  if (c.state === 'error') return ask + `<div class="section error" role="alert"><b>${T.ckFail}</b><p style="margin:6px 0 0" class="muted">${esc(T.err(c.error))}</p></div>`;
  return ask + result(c.report!);
}

function result(r: FileReport) {
  const exp = r.perNode.filter((n) => n.expected);
  const verdict = fileVerdict(r);
  const w = [T.fileVerdict[verdict], verdict === 'Alive' ? '' : verdict === 'Thin' ? 'warn' : 'bad'];
  const problems = exp.filter((n) => n.state !== 'ok');
  const sentence = r.healthyCopies === r.expectedCopies
    ? T.ckAllOk(r.expectedCopies, r.sampled.length > 0)
    : T.ckPartial(r.healthyCopies, r.expectedCopies, problems.map((p) => T.ckProblem(short(p.host), stateText(p.state))).join(T.semi));
  const objs = r.file.objects;
  const rowFor = (host: string, expected: boolean) => objs.map((o) => {
    const c = r.cells.find((x) => x.host === host && x.object === o.hash);
    if (!c) return cell('unchecked');
    if (!expected && c.state === 'missing') return cell('absent');
    return cell(c.state, r.sampled.includes(o.hash) && c.sample !== null, T.ckCellTitle(T.roles[o.role as keyof typeof T.roles] ?? o.role, o.hash.slice(0, 12), short(host), stateText(c.state)));
  }).join('');
  const head = `<span></span><div class="colhead" aria-hidden="true">${objs.map((o) => `<span>${T.roleLetter[o.role as keyof typeof T.roleLetter] ?? T.roleLetter.chunk}</span>`).join('')}</div><span></span>`;
  const grid = `<div class="grid">${head}${r.perNode.map((n) => `<div class="lbl${n.expected ? '' : ' dim'}"><b>${short(n.host)}</b><small>${n.expected ? T.ckIsNode : T.ckNotNode}</small></div><div class="cells${n.expected ? '' : ' dim'}">${rowFor(n.host, n.expected)}</div><div class="state ${n.expected ? tone(n.state) + '-t' : 'faint'}">${n.expected ? stateText(n.state) : T.cellAbsent}</div>`).join('')}</div>`;
  const size = r.file.size === null ? '?' : r.file.size >= 1048576 ? `${(r.file.size / 1048576).toFixed(1)} MiB` : r.file.size >= 1024 ? `${Math.round(r.file.size / 1024)} KiB` : T.bytes(r.file.size);
  return `<div class="verdict"><div class="w ${w[1]}">${w[0]}</div><p>${esc(sentence)}</p></div>
  <div class="facts"><span>${T.ckFile}<b translate="no">${esc(r.file.name ?? r.file.id.slice(0, 16))}</b></span><span>${T.ckSize}<b class="num">${size}</b></span><span>${T.ckObjects}<b class="num">${T.ckNObjects(objs.length)}</b></span><span>${T.ckApp}<b class="mono">${esc((r.file.circuit ?? '').replace(/\.tape$/, ''))}</b></span><span>${T.ckKind}<b>${r.file.kind === 'encrypted' ? T.ckEncrypted : T.ckPublic}</b></span></div>
  <section class="section"><div class="head"><h2>${T.ckMapH}</h2><span class="faint">${T.ckHashed(r.sampled.length, new Set(objs.map((o) => o.hash)).size)}</span></div>
    <div class="cmap">${grid}</div>${legend()}</section>
  ${countdowns(r)}
  ${problems.length ? repairBlock(r) : ''}
  ${SIGNED_FEATURES && r.file.circuit ? ownerBlock(r, !problems.length) : ''}`;
}

function countdowns(r: FileReport) {
  const now = Math.floor(Date.now() / 1000);
  const rows = r.perNode.filter((n) => n.expected).map((n) => {
    const p = S.check.paid[n.host];
    const c = p ? packageExpiry(p.nextExpiry, now) : null;
    const d = c ? daysLeft(c.at, now) : null;
    const t = d === null ? '' : d <= 7 ? 'bad' : d <= 30 ? 'warn' : '';
    const text = c ? (c.at <= now ? T.cdExpired(T.day(c.at)) : T.cdExpires(T.day(c.at), d!)) : p ? T.cdFree : T.cdUnknown;
    return `<div class="row"><b>${short(n.host)}</b><span class="what muted">${esc(text)}</span><span class="days ${t}">${d !== null && d > 0 ? T.cdDays(d) : `<span class="faint" style="font-size:14px;font-family:var(--sans)">${T.cdNoDate}</span>`}</span></div>`;
  }).join('');
  return `<section class="section"><div class="head"><h2>${T.cdH}</h2><span class="faint">${T.cdSub}</span></div>
  <div class="rows">${rows}
    <div class="row locked"><b>${T.cdQuota}</b><span class="what">${T.cdQuotaW}</span><span class="why">${T.ownerOnly}</span></div>
    <div class="row locked"><b>${T.cdUnrec}</b><span class="what">${T.cdUnrecW(RECYCLE_BIN_DAYS)}</span><span class="why">${T.ownerOnly}</span></div>
  </div></section>`;
}

function repairBlock(r: FileReport) {
  const bad = r.perNode.filter((n) => n.expected && n.state !== 'ok');
  const src = r.perNode.find((n) => n.expected && n.state === 'ok');
  const badList = bad.map((b) => short(b.host)).join(T.and);
  return `<section class="section"><div class="head"><h2>${T.rpH}</h2></div>
    <p style="margin:0 0 6px;font-size:17px">${src ? T.rpFrom(badList, short(src.host)) : T.rpWait(badList)}</p>
    <p class="muted" style="margin:0">${T.rpHow}</p>
    ${SIGNED_FEATURES ? '' : `<div class="actions"><button class="btn primary" data-act="repair" disabled>${T.rpBtn}</button><span class="why" style="align-self:center">${T.rpOff}</span></div>`}</section>`;
}

/** The owner's own check: released bytes stay readable, so only a signed listing shows a dropped record. */
function ownerBlock(r: FileReport, looksHealthy: boolean) {
  return `<section class="section"><div class="head"><h2>${T.recH}</h2><span class="faint">${T.ownerOnly}</span></div>
    <p class="muted" style="margin:0 0 6px">${looksHealthy ? T.recServes : ''}${T.recWhy(esc(r.file.circuit!.replace(/\.tape$/, '')))}</p>
    <div class="actions"><button class="btn" data-act="records">${T.recBtn}</button><button class="btn primary" data-act="repair">${T.rpBtn}</button><span class="why" style="align-self:center">${T.recKey}</span></div>
    <div class="signed-out" data-out="records"></div><div class="signed-out" data-out="repair"></div></section>`;
}

// ---------- nodes (scorecard) ----------

type Row = { host: string; verdict: number; avail: number | null; latency: number | null; objects: string | null; strip: Array<{ epoch: number; verdict: number }>; tested: boolean };

function scoreRows(): { rows: Row[]; source: 'chain' | 'live'; epochs: number; gaps: number } {
  const sc = S.score;
  if (S.cfg.scorecard && sc && 'info' in sc) {
    // Every node's history covers the same window of epochs, ending at the last epoch written.
    const len = Math.max(0, ...S.cfg.nodes.map((h) => (sc.history[h] ?? []).length));
    const from = sc.info.lastEpoch - len + 1;
    const start = Math.min(...S.cfg.nodes.map((h) => (sc.history[h] ?? []).find((x) => x.epoch)?.epoch ?? Infinity)); // the watcher's first write
    const span = (h: string) => (sc.history[h] ?? []).filter((_, i) => from + i >= start);
    const rows = S.cfg.nodes.map((host) => {
      const h = span(host);
      const rec = h.filter((x) => x.epoch);
      const last = rec.at(-1);
      return { host, verdict: last ? last.verdict : -1, avail: rec.length ? Math.round((rec.filter((x) => x.verdict === 0).length / rec.length) * 100) : null,
        latency: rec.length ? rec.map((x) => x.latencyMs).sort((a, b) => a - b)[Math.floor(rec.length / 2)] : null,
        objects: last && last.objectsChecked ? `${last.objectsOk}/${last.objectsChecked}` : null, strip: h.map((x) => ({ epoch: x.epoch, verdict: x.verdict })), tested: !!last?.objectsChecked };
    });
    const spanLen = Number.isFinite(start) ? sc.info.lastEpoch - start + 1 : 0;
    const written = sc.info.batches;
    return { rows, source: 'chain', epochs: written, gaps: Math.max(0, spanLen - written) };
  }
  // No scorecard (yet): never grade from one browser round. Show this browser's latencies, with no grade.
  const rows = S.cfg.nodes.map((host) => {
    const live = S.live.find((n) => n.host === host);
    return { host, verdict: -1, avail: null, latency: live?.ms ?? null, objects: null, strip: [], tested: true };
  });
  return { rows, source: 'live', epochs: 0, gaps: 0 };
}

/** Inbox retention from each node's /v1/info. Only the nodes that keep unread messages for less than the longest are marked. */
const inboxOf = (host: string) => S.live.find((n) => n.host === host)?.inboxDays ?? null;
function shortInbox(host: string): number | null {
  const d = inboxOf(host), max = Math.max(0, ...S.live.map((n) => n.inboxDays ?? 0));
  return d !== null && d < max ? d : null;
}
function inboxNote(): string {
  const short = S.cfg.nodes.filter((h) => shortInbox(h) !== null);
  if (!short.length) return '';
  const max = Math.max(...S.live.map((n) => n.inboxDays ?? 0));
  return `${short.map((h) => T.ndInboxItem(esc(h.split('.')[0]), shortInbox(h)!)).join(T.semi)}${T.ndInboxRest(max, short.length === 1)}`;
}

function viewNodes() {
  const { rows, source, epochs, gaps } = scoreRows();
  const known = rows.filter((r) => r.verdict >= 0);
  const healthy = known.filter((r) => r.verdict === 0).length;
  const worstV = Math.max(-1, ...known.map((r) => r.verdict));
  const sc = S.score && 'info' in S.score ? S.score : null;
  const loading = !!(S.score && 'loading' in S.score) || (!!S.cfg.scorecard && !S.score);
  const failed = S.score && 'error' in S.score ? S.score : null;
  const V = VERDICT();
  const sub = source === 'chain' && sc
    ? T.ndChainSub(sc.info.verdictCircuitId, epochs + gaps, epochs, gaps)
    : loading ? T.ndLoadingSub(S.score && 'loading' in S.score ? S.score.attempt : 1, S.score && 'loading' in S.score ? S.score.of : 1)
    : failed ? `${T.ndFailedSub(failed.tries, nt(esc(T.err(failed.error).slice(0, 120))))}<button class="link" data-act="score-retry">${T.ndRetry}</button>`
    : T.ndNoScore;
  const untested = rows.filter((r) => !r.tested && r.verdict >= 0).map((r) => short(r.host));
  return `<p class="kicker">${T.ndKicker}</p>
  <div class="sum">${sc ? `<span class="big ${known.length && healthy < known.length ? verdictTone(worstV) : ''}">${known.length ? T.ndOf(healthy, rows.length) : `<span class="skel">${T.ndOf(5, 5)}</span>`}</span><span class="lede" style="font-size:22px;color:var(--ink)">${T.ndHealthy}</span>` : loading ? `<span class="big skel">${T.ndOf(5, 5)}</span><span class="lede" style="font-size:22px;color:var(--ink-3)">${T.ndReading}</span>` : `<span class="big" style="color:var(--ink-3)">${T.ndNoGrade}</span>`}</div>
  <p class="lede" style="margin-top:10px">${sub}</p>
  <p class="muted" style="margin:6px 0 0"><a href="#/circuit">${T.ndHow}</a></p>
  <section class="section" style="margin-top:32px"><div class="sc">
    <div class="sr2 th"><span>${T.ndColNode}</span><span>${T.ndColGrade}</span><span>${source === 'chain' ? T.ndColRounds : T.ndColLatBrowser}</span><span class="hide-t">${T.ndColLat}</span><span>${T.ndColObjects}</span><span>${source === 'chain' ? T.ndColEpochs : ''}</span></div>
    ${rows.map((r) => `<div class="sr2"><b><a class="nlink" href="#/node/${r.host}">${short(r.host)}</a>${shortInbox(r.host) ? `<small class="inbox" title="${T.ndInboxTitle(shortInbox(r.host)!)}">${T.ndInbox(shortInbox(r.host)!)}</small>` : ''}</b><span class="g ${r.verdict > 0 ? verdictTone(r.verdict) : ''}"><span class="dot ${r.verdict > 0 ? verdictTone(r.verdict) : r.verdict < 0 ? 'off' : ''}"></span>${r.verdict < 0 ? (source === 'chain' ? T.ndNoRecord : loading ? T.ndReadingCell : T.ndFromScore) : V[r.verdict]}</span><span class="d">${source !== 'chain' ? (r.latency === null ? '<span class="faint">·</span>' : `${r.latency}<small>ms</small>`) : r.avail === null ? '<span class="faint">·</span>' : `${r.avail}<small>%</small>`}</span><span class="d hide-m hide-t">${r.latency === null ? '·' : `${r.latency}<small>ms</small>`}</span><span class="d hide-m">${r.objects ?? '<span class="faint">·</span>'}</span><span class="strip" aria-label="${T.ndEpochs(r.strip.length)}">${r.strip.map((x) => `<i class="${!x.epoch ? 'gap' : x.verdict ? 'd' + x.verdict : ''}" title="${x.epoch ? T.ndEpochTitle(x.epoch, V[x.verdict]) : T.ndGap}"></i>`).join('')}</span></div>`).join('')}
  </div>
  <p class="note">${inboxNote()}${untested.length ? T.ndUntested(untested.join(T.and), untested.length === 1) : ''}${T.ndRule}${sc ? T.ndSource(esc(S.cfg.scorecard!.slice(0, 10)), esc(sc.info.watcher.slice(0, 10))) : ''}</p></section>`;
}

// ---------- alerts ----------

function viewAlerts() {
  const now = Date.now();
  const at = (minutes: number) => new Date(now - minutes * 60000).toISOString().slice(11, 16) + ' UTC';
  const delDay = T.day(Math.floor((now + 30 * 86400000) / 1000));
  const cut = S.live.filter((n) => n.standing?.cutoff.open);
  const liveLine = cut.length
    ? cut.map((n) => `<div class="now"><span class="dot bad"></span><span>${T.alCut(short(n.host), T.day(n.standing!.cutoff.executableAt))}</span></div>`).join('')
    : `<div class="now"><span class="dot"></span><span>${T.alNoCut}</span><span class="faint" style="margin-left:auto;font-size:12px">${S.liveAt ? new Date(S.liveAt).toISOString().slice(11, 16) + ' UTC' : ''}</span></div>`;
  return `<p class="kicker">${T.alKicker}</p><h1>${T.alH1}</h1>
  <p class="lede">${T.alLede}</p>
  <div style="margin-top:22px"><span class="example">${T.alExample}</span></div>
  <div class="stage"><ol class="tl">
    <li class="bad"><i></i><div><time>${at(4)}</time><p>${T.alT1}</p></div></li>
    <li class="bad"><i></i><div><time>${at(4)}${T.alSent}</time>
      <div class="hero-alert"><p class="t">${T.alHero}</p>
        <div class="kv3"><span>${T.alMissingOn}<b>relay2</b></span><span>${T.alStillOn}<b>relay1, relay5</b></span><span>${T.alDeletedFrom}<b class="num">${delDay}</b></span></div>
        <div class="actions" style="margin-top:4px"><button class="btn primary" disabled>${T.alRepairNow}</button><span class="why" style="align-self:center">${T.alSentVia}</span></div></div></div></li>
    <li class="ok"><i></i><div><time>${at(2)}${T.alRepaired}</time>
      <div class="resp"><div><span>relay2</span><span class="ok" translate="no">POST /v1/objects/claim</span><span>${T.alClaimed}</span></div>
      <div><span>relay2</span><span class="ok"><span translate="no">GET /v1/objects</span> ${T.alListing}</span><span>${T.alRecorded}</span></div>
      <div><span>relay1, 5</span><span class="ok">${T.alHeadEach}</span><span>200 · 200 · 200</span></div></div>
      <p class="done-line" style="margin-top:12px"><span class="dot"></span>${T.alDone}</p></div></li>
    <li class="ok"><i></i><div><time>${T.alNext}</time><p>${T.alNextBody}</p></div></li>
  </ol>
  <div class="phone" aria-label="${T.alPhoneAria}"><div class="scr"><div class="app-h">${logo()}<span>${T.alMessages}</span><span style="margin-left:auto">${T.alNow}</span></div>
    <div class="msg"><span class="from">${T.alFrom}</span><b>${T.alMsgB}</b><span class="muted">${T.alMsgM}</span><span class="cta" aria-disabled="true">${T.alRepairNow} <small>${T.alPreview}</small></span></div>
    <div class="msg2">${T.alAlso}</div></div></div>
  </div>
  <section class="section"><div class="head"><h2>${T.alLiveH}</h2><span class="faint">${T.alLiveSub}</span></div>${liveLine}
    <label class="tgopt"><input type="checkbox" data-tg ${SIGNED_FEATURES && S.cfg.grisCircuit ? '' : 'disabled'}><span>${T.alTg(esc(BOT_USERNAME))}</span></label>
    <p class="tgwarn" data-tgwarn>${T.alTgWarn}</p>
    ${payOption()}
    <div class="actions"><button class="btn primary" data-act="subscribe" ${SIGNED_FEATURES && S.cfg.grisCircuit ? '' : 'disabled'}>${T.alSubBtn}</button>${SIGNED_FEATURES && !S.check.report ? `<span class="need" data-need="subscribe">${T.alNeed}<a href="#/check">${T.navCheck}</a></span>` : ''}<span class="why" style="align-self:center">${SIGNED_FEATURES ? T.alSubWhy : T.alSubOff}</span></div>
    <div class="signed-out" data-out="subscribe"></div></section>
  ${ownerSection()}`;
}

/**
 * The owner's own controls, after subscribing: each is one signature from the circuit's holder, a sealed message
 * to Gris like the subscription. What each does is said here, before any wallet opens.
 */
function ownerSection() {
  const on = SIGNED_FEATURES && !!S.cfg.grisCircuit;
  const need = (a: string) => (on && !S.check.report ? `<span class="need" data-need="${a}">${T.alNeedApp}<a href="#/check">${T.navCheck}</a></span>` : '');
  return `<section class="section owner-ctl"><div class="head"><h2>${T.ocH}</h2><span class="faint">${T.ocSub}</span></div>
    <div class="ctl"><div><b>${T.ocUnlinkT}</b><p>${T.ocUnlink}</p></div>
      <div class="actions"><button class="btn" data-act="tg-unlink" ${on ? '' : 'disabled'}>${T.ocUnlinkT}</button>${need('tg-unlink')}</div><div class="signed-out" data-out="tg-unlink"></div></div>
    <div class="ctl"><div><b>${T.ocUnsubT}</b><p>${T.ocUnsub}</p></div>
      <div class="actions"><button class="btn" data-act="unsubscribe" ${on ? '' : 'disabled'}>${T.ocUnsubT}</button>${need('unsubscribe')}</div><div class="signed-out" data-out="unsubscribe"></div></div>
  </section>`;
}

/**
 * Paid watching: the first watched file of each owner is free; an extra file is 2 USD₮0 for 30 days. Gris decides
 * which is which from its own records; this browser only suggests "extra" when it already subscribed another file
 * of the same app. The amount, token and recipient are said here, before any wallet opens.
 */
function payOption() {
  if (!SIGNED_FEATURES) return '';
  const owner = S.check.report?.file.circuit ?? null, root = S.check.report?.file.id ?? null;
  let seen: string[] = [], plan: string | null = null;
  try {
    seen = owner ? (JSON.parse(localStorage.getItem('gris-watched') ?? '{}')[owner] ?? []) : [];
    plan = owner ? (JSON.parse(localStorage.getItem('gris-plan') ?? '{}')[owner] ?? null) : null;
  } catch { /* private mode */ }
  const payTo = S.cfg.payTo ?? null;
  // What this browser knows: a plan it bought for this app before (to renew), or another watched file (extra file).
  const pre: string = !payTo ? 'free' : plan === 'app' || plan === 'plus' ? plan : !!root && seen.some((r) => r !== root) ? 'personal' : 'free';
  const opt = (id: string, title: string, sub: string) => `<label class="tgopt plan"><input type="radio" name="gris-plan" value="${id}" data-plan ${pre === id ? 'checked' : ''} ${id !== 'free' && !payTo ? 'disabled' : ''}><span>${title} <span class="faint">${sub}</span></span></label>`;
  return `<fieldset class="plans"><legend>${T.plLegend}</legend>
    ${opt('free', T.plFree, T.plFreeSub)}
    ${opt('personal', T.plPersonal(PLANS.personal.usd), T.plPersonalSub)}
    ${opt('app', T.plApp(PLANS.app.usd), T.plCapSub(String(PLANS.app.cap)))}
    ${opt('plus', T.plPlus(PLANS.plus.usd), T.plCapSub(PLANS.plus.cap.toLocaleString('en')))}
    <p class="faint" style="margin:6px 0 0;font-size:13px">${T.plAsk(ASK_ABOVE.toLocaleString('en'))}</p>
  </fieldset>
  <p class="faint" data-explain style="margin:4px 0 0;font-size:13px">${planExplain(pre, payTo)}</p>`;
}
/** Amount, token, recipient, cap and renewal, in plain words, for the plan picked. Gris decides from the amount paid. */
function planExplain(plan: string, payTo: string | null) {
  if (!payTo) return T.plOff;
  if (plan === 'free') return T.plFreeExplain;
  const p = PLANS[plan as PlanId];
  const base = esc(T.plExplain(payTo, plan as PlanId, p.usd, p.cap.toLocaleString('en')));
  return plan === 'plus' ? base + T.plUpgrade : base;
}

// ---------- states gallery ----------

function viewStates() {
  const st: Array<[CellState, string]> = [['ok', T.stOk], ['missing', T.stMissing], ['taken-down', T.stTaken], ['unreachable', T.stUnreach], ['size-mismatch', T.stSize], ['hash-mismatch', T.stHash], ['unreadable', T.stUnread], ['recorded-unreadable', T.stRecUnread], ['unrecorded', T.stUnrec]];
  const V = VERDICT();
  return `<span class="example">${T.stExample}</span><p class="kicker" style="margin-top:18px">${T.stKicker}</p><h1>${T.stH1}</h1>
  <p class="lede">${T.stLede}</p>
  <section class="section"><div class="gal">${st.map(([s, t]) => `<div>${cell(s)}<div><b class="${tone(s)}-t">${esc(stateText(s))}</b><span class="muted">${esc(t)}</span></div></div>`).join('')}</div></section>
  <section class="section"><div class="head"><h2>${T.stGrades}</h2></div><div class="sc">${[0, 1, 2].map((v) => `<div class="sr2"><b>relay${v + 1}</b><span class="g ${verdictTone(v)}"><span class="dot ${verdictTone(v)}"></span>${V[v]}</span><span class="d">${[100, 92, 61][v]}<small>%</small></span><span class="d hide-m hide-t">${[240, 880, 3400][v]}<small>ms</small></span><span class="d hide-m">${['6/6', '5/6', '0/6'][v]}</span><span class="strip">${Array.from({ length: 24 }, (_, i) => `<i class="${i === 9 ? 'gap' : v && i > 21 - v * 2 ? 'd' + v : v === 2 && i === 20 ? 'd1' : ''}"></i>`).join('')}</span></div>`).join('')}</div></section>
  <section class="section two">
    <div class="empty" style="padding:36px 0">${logo()}<p style="margin:0">${T.stEmpty}</p></div>
    <ol class="load" style="margin:0">${STEPS().slice(0, 4).map((s, i) => `<li class="${i < 2 ? 'done' : i === 2 ? 'now' : ''}"><i></i>${s}</li>`).join('')}</ol>
    <div class="error"><b>${T.ckFail}</b><p style="margin:6px 0 0" class="muted">${T.stErr}</p></div>
    <div class="now"><span class="dot bad"></span><span>${T.stCut}</span></div>
  </section>`;
}

// ---------- routing and loading ----------

const ROUTES: Record<string, () => string> = { '': viewHome, network: viewNetwork, check: viewCheck, nodes: viewNodes, alerts: viewAlerts, states: viewStates, guide: viewGuide, circuit: () => viewCircuit(S.circuit, { esc, scorecard: S.cfg.scorecard, short }) };
function route() { return location.hash.replace(/^#\/?/, '').split('?')[0]; }
/**
 * The same files are served from chain on DeWEB (canonical) and from a fast mirror on Vercel. Nothing here is
 * Vercel-specific: the page compares its own address with the two in config.json. On the mirror it says so at the
 * top and links the canonical site; anywhere else it offers the mirror as a faster copy.
 */
function where(): 'mirror' | 'canonical' {
  const host = (u?: string | null) => { try { return u ? new URL(u).host : null; } catch { return null; } };
  return params.get('mirror') === '1' || (host(S.cfg.mirror) && location.host === host(S.cfg.mirror)) ? 'mirror' : 'canonical';
}
function mirrorNote(): string {
  const canon = S.cfg.canonical;
  if (where() === 'mirror' && canon) return `<div class="mirror-note" role="note">${T.mirrorNote(`<a href="${esc(canon)}" translate="no">${esc(canon.replace(/^https?:\/\/|\/$/g, ''))}</a>`)}</div>`;
  return '';
}
/** The site footer: what Gris is, where to go, and where this copy is served from. */
function footer(): string {
  const canon = S.cfg.canonical, mirror = S.cfg.mirror;
  const host = (u: string) => u.replace(/^https?:\/\/|\/$/g, '');
  const onMirror = where() === 'mirror';
  const copy = onMirror
    ? (canon ? `<a href="${esc(canon)}">${T.ftCanonical}</a>` : '')
    : (mirror ? `<a href="${esc(mirror)}${location.hash}">${T.ftMirror}</a>` : '');
  const served = onMirror ? T.ftOnMirror : T.ftOnChain;
  const col = (title: string, links: string[]) => `<div><h3>${title}</h3><ul>${links.filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</ul></div>`;
  return `<footer class="site-foot">
    <div class="sf-brand">${logo()}<span class="word">gris</span></div>
    <p class="sf-tag">${T.ftTag}</p>
    <nav class="sf-cols" aria-label="${T.ftAria}">
      ${col(T.ftProduct, [`<a href="#/check">${T.navCheck}</a>`, `<a href="#/network">${T.navNetwork}</a>`, `<a href="#/nodes">${T.ftNodes}</a>`, `<a href="#/circuit">${T.ftCircuit}</a>`, `<a href="#/alerts">${T.ftAlerts}</a>`])}
      ${col(T.ftResources, [`<a href="https://github.com/UEddy/Gris#readme" target="_blank" rel="noopener">${T.ftDocs}</a>`, `<a href="#/" data-goto="faq">${T.ftFaq}</a>`, `<a href="https://x.com/tryGris" target="_blank" rel="noopener">${T.ftX}</a>`, `<a href="https://t.me/${esc(BOT_USERNAME)}" target="_blank" rel="noopener">${T.ftTg}</a>`, copy])}
    </nav>
    <div class="sf-bottom"><span>${served}${canon && !onMirror ? ` · <span translate="no">${esc(host(canon))}</span>` : ''}</span><span>${T.ftGraded}</span></div>
  </footer>`;
}

/** #/check?link=<url-encoded share link or hash@app> runs the check on load. The link (and its #k key) stays in this page. */
function deepLink() {
  if (route() !== 'check') return;
  const link = new URLSearchParams(location.hash.split('?')[1] ?? '').get('link');
  if (!link || link === S.deepLink) return;
  S.deepLink = link;
  void runCheck(link);
}
/** #/node/<host>: one of the configured nodes, read from the scorecard on chain when the page opens. */
function ensureNode() {
  const r = route();
  if (!r.startsWith('node/') || !S.rpc) return;
  const host = decodeURIComponent(r.slice(5));
  if (S.node && S.node.host === host && S.node.state !== 'error') return;
  if (!S.cfg.nodes.includes(host)) { S.node = { host, state: 'error', data: null, error: T.notOfficial }; return; }
  S.node = { host, state: 'loading', data: null, error: '' };
  loadNode(S.rpc, host, OPERATOR[host])
    .then((data) => { if (S.node?.host === host) S.node = { host, state: 'done', data, error: '' }; })
    .catch((e) => { if (S.node?.host === host) S.node = { host, state: 'error', data: null, error: String((e as Error)?.message ?? e).slice(0, 120) }; })
    .finally(() => { if (route() === `node/${host}`) render(); });
}
function autoProve() {
  if (route() !== 'circuit') return;
  if (new URLSearchParams(location.hash.split('?')[1] ?? '').get('prove') === '1' && S.circuit.proof.state === 'idle') void prove();
}
function ensureCircuit() {
  if (route() !== 'circuit' || S.circuit.netlist || S.circuitLoading || !S.rpc) return;
  S.circuitLoading = true;
  loadNetlist(S.rpc).then((n) => { S.circuit.netlist = n; })
    .catch((e) => { S.circuit.netlist = builtInNetlist(); S.circuit.netlistError = T.netlistFallback(T.err(String((e as Error)?.message ?? e)).slice(0, 80)); })
    .finally(() => { S.circuitLoading = false; if (route() === 'circuit') render(); });
}
async function prove() {
  const p = S.circuit.proof;
  p.state = 'running'; p.error = ''; render();
  try {
    const els = (S.circuit.netlist ?? builtInNetlist()).els;
    p.result = await proveAll({ rpcs: S.cfg.rpc, circuits: '0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb', circuitId: 1, els });
    p.state = 'done';
  } catch (e) { p.state = 'error'; p.error = String((e as Error)?.message ?? e).slice(0, 120); }
  if (route() === 'circuit') render();
}
async function rerun() {
  if (!S.cfg.scorecard) return;
  const r = S.circuit.rerun;
  r.state = 'running'; r.error = ''; render();
  try {
    const got = await rerunLatest(S.rpc, S.cfg.scorecard, S.cfg.nodes.map((h) => [h, OPERATOR[h]] as [string, string]));
    r.epoch = got.epoch; r.rows = got.rows; r.state = 'done';
  } catch (e) { r.state = 'error'; r.error = String((e as Error)?.message ?? e).slice(0, 120); }
  if (route() === 'circuit') render();
}

function render() {
  const r = route();
  const v = r.startsWith('node/') ? () => viewNode(S.node, { esc, short }) : ROUTES[r] ?? viewHome;
  $('#view').innerHTML = mirrorNote() + v() + footer();
  document.querySelectorAll('.nav a, .tabs-m a').forEach((a) => { if ((a as HTMLAnchorElement).hash.replace(/^#\/?/, '') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const ok = S.live.filter((n) => n.ok).length, cut = S.live.some((n) => n.standing?.cutoff.open);
  $('#pulse').innerHTML = S.live.length ? `<span class="dot ${cut ? 'bad' : ok < S.cfg.nodes.length ? 'warn' : ''}"></span><span>${T.pulse(ok, S.cfg.nodes.length)}</span><span class="long faint">· ${cut ? T.pulseCut : T.pulseNoCut}</span>` : `<span class="dot"></span><span>${T.pulseReading}</span>`;
}

async function loadLive() {
  const rows = await Promise.all(S.cfg.nodes.map(async (host): Promise<NodeLive> => {
    const i = await nodeInfoBrowser(host);
    const op = i.operatorId ?? OPERATOR[host] ?? null;
    const standing = op ? await standingOf(S.rpc, op).catch(() => null) : null;
    const inbox = Number(i.retention?.inboxDays);
    return { host, ok: i.ok, ms: i.ms, operatorId: op, standing, inboxDays: Number.isFinite(inbox) ? inbox : null };
  }));
  S.live = rows; S.liveAt = Date.now(); render();
}

/**
 * The scorecard is the only source of grades. Read it through each configured RPC in turn, up to 4 tries of 15 s,
 * with a visible "Reading the on-chain scorecard" state. If every try fails, the page shows no grade at all.
 */
const SCORE_TRIES = 4, SCORE_TRY_MS = 15_000;
async function loadScore() {
  if (!S.cfg.scorecard) return;
  const urls = S.cfg.scorecardRpc ? [S.cfg.scorecardRpc] : S.cfg.rpc;
  let last = '';
  for (let i = 0; i < SCORE_TRIES; i++) {
    S.score = { loading: true, attempt: i + 1, of: SCORE_TRIES };
    if (route() === 'nodes') render();
    const rpc = browserRpc([urls[i % urls.length]]);
    try {
      const read = (async () => {
        const info = await scorecardInfo(rpc, S.cfg.scorecard!);
        const history: Record<string, ScoreRecord[]> = {};
        for (const host of S.cfg.nodes) history[host] = info.lastEpoch ? await historyOf(rpc, S.cfg.scorecard!, OPERATOR[host], info.lastEpoch, 36) : [];
        return { info, history };
      })();
      S.score = await Promise.race([read, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('the RPC took longer than 15 s')), SCORE_TRY_MS))]);
      if (route() === 'nodes') render();
      return;
    } catch (e) { last = String((e as Error)?.message ?? e); }
    await new Promise((r) => setTimeout(r, 1500));
  }
  S.score = { error: last, tries: SCORE_TRIES };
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
      if (p.kind !== 'share-link') throw new Error(p.kind === 'invalid' ? p.reason : T.ckNotLink);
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
  if (btn) { btn.disabled = true; btn.textContent = T.netCounting; }
  try {
    const m = await networkMap(S.rpc);
    S.map = { at: m.at, processors: m.processors, circuits: m.circuits, taperelay: m.taperelay.map((c) => ({ circuit: c.circuit, nodes: c.nodes, title: c.title })) };
  } catch (e) { if (btn) btn.textContent = T.netRecountFail(T.err(String((e as Error)?.message ?? e)).slice(0, 60)); return; }
  render();
}

document.addEventListener('change', (e) => {
  const t = e.target as HTMLInputElement;
  if (t?.dataset && 'plan' in t.dataset) { const p = document.querySelector('[data-explain]'); if (p) p.innerHTML = planExplain(t.value, S.cfg.payTo ?? null); }
});
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  const w = t.closest('[data-whatif]') as HTMLElement | null;
  if (w) { S.whatIf = w.dataset.whatif!; render(); return; }
  const a = (t.closest('[data-act]') as HTMLElement | null)?.dataset.act;
  if (a === 'bench') { e.preventDefault(); document.getElementById('bench')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if (a === 'example') { location.hash = '#/check'; void runCheck(S.cfg.example); }
  if (a === 'recount') void recount();
  const go = (t.closest('[data-goto]') as HTMLElement | null)?.dataset.goto;
  if (go === 'faq') { e.preventDefault(); const scroll = () => document.querySelector('.faq')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (route() === '') scroll(); else { location.hash = '#/'; setTimeout(scroll, 60); } }
  if (a === 'rerun') void rerun();
  if (a === 'prove') void prove();
  if (a === 'score-retry') void loadScore();
  if ((a === 'subscribe' || a === 'tg-unlink' || a === 'unsubscribe') && !S.check.report) {
    // Said right next to the button, not only in the page text.
    const n = document.querySelector(`[data-need="${a}"]`) as HTMLElement | null;
    if (n) { n.classList.remove('flash'); void n.offsetWidth; n.classList.add('flash'); }
    return;
  }
  if (SIGNED_FEATURES && (a === 'repair' || a === 'subscribe' || a === 'records' || a === 'tg-unlink' || a === 'unsubscribe')) void import('./owner.ts').then((m: any) => m.signedAction?.(a, { report: S.check.report, rpc: S.rpc, rpcUrls: S.cfg.rpc, gris: S.cfg.grisCircuit, payTo: S.cfg.payTo ?? null, short, esc, setReport: (rep: FileReport) => { S.check.report = rep; render(); } }));
});
/** The page shell from index.html, in the current language: title, description, header, tabs, aria labels. */
function applyShell() {
  document.documentElement.lang = LANG;
  document.title = T.title;
  document.querySelector('meta[name=description]')?.setAttribute('content', T.metaDescription);
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((el) => { const v = T[el.dataset.t as keyof typeof T]; if (typeof v === 'string') el.textContent = v; });
  document.querySelectorAll<HTMLElement>('[data-t-aria]').forEach((el) => { const v = T[el.dataset.tAria as keyof typeof T]; if (typeof v === 'string') el.setAttribute('aria-label', v); });
  const b = document.getElementById('lang');
  if (b) { b.setAttribute('aria-label', T.langAria); // The current language in bold; on a narrow phone only the language it switches to is shown.
    b.innerHTML = LANG === 'zh-CN' ? '<b class="cur">中文</b><span class="sep"> / </span><span translate="no">EN</span>' : '<span>中文</span><span class="sep"> / </span><b class="cur" translate="no">EN</b>'; }
}
/** Chooses the language: a saved choice first, then the browser's languages. */
function initLang() {
  let saved: string | null = null;
  try { saved = localStorage.getItem(LANG_KEY); } catch { /* private mode */ }
  const forced = params.get('lang');
  setLang(detectLang(navigator.languages ?? [navigator.language], forced === 'en' || forced === 'zh-CN' ? forced : saved));
  applyShell();
}
function switchLang() {
  const next: Lang = LANG === 'zh-CN' ? 'en' : 'zh-CN';
  setLang(next);
  try { localStorage.setItem(LANG_KEY, next); } catch { /* private mode */ }
  applyShell();
  if (S.cfg) render();
}
document.getElementById('lang')?.addEventListener('click', switchLang);

document.addEventListener('submit', (e) => {
  const f = e.target as HTMLFormElement;
  if (f.dataset.form === 'check') { e.preventDefault(); void runCheck(String(new FormData(f).get('link') ?? '')); }
});
window.addEventListener('hashchange', () => { deepLink(); ensureCircuit(); ensureNode(); autoProve(); render(); ($('#view') as HTMLElement).focus({ preventScroll: true }); window.scrollTo(0, 0); });
$('#theme').addEventListener('click', () => {
  const cur = document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
  document.documentElement.dataset.theme = cur === 'light' ? 'dark' : 'light';
  try { localStorage.setItem('gris-theme', document.documentElement.dataset.theme); } catch { /* private mode */ }
});

(async function boot() {
  initLang();
  // EIP-6963: listen for wallet announcements from the start, for the life of the page.
  if (SIGNED_FEATURES) listenForWallets(window as unknown as Parameters<typeof listenForWallets>[0]);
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
  deepLink(); ensureCircuit(); ensureNode(); autoProve();
  const auto = params.get('check');
  if (auto) void runCheck(auto === 'example' ? S.cfg.example : auto);
  void worst; void hostOf;
})();
