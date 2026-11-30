// The Gris dashboard. One small module, no framework: every screen is a function that returns HTML for #view.
// All checks run in this page, keyless, against the TapeRelay nodes and the X Layer RPC.
import { checkFile, fileVerdict, stateText, worst } from '../engine/checks.ts';
import { shareLinkFile, parseInput, manifestFile } from '../engine/inputs.ts';
import { packageExpiry, daysLeft, RECYCLE_BIN_DAYS } from '../engine/countdown.ts';
import { hostOf } from '../engine/http.ts';
import type { CellState, FileReport } from '../engine/types.ts';
import { browserReaders, browserRpc, historyOf, nodeInfoBrowser, paidOf, scorecardInfo, standingOf, type ScoreRecord, type Standing } from './readers.ts';
import { networkMap } from '../engine/network.ts';
import { SIGNED_FEATURES } from '../signed/flag.ts';
import { listenForWallets } from './wallets.ts';
import { BOT_USERNAME } from '../signed/telegram-code.ts';
import { explainPayment, priceText, PLANS, ASK_ABOVE, type PlanId } from '../signed/payment.ts';
import { proveAll } from './proof.ts';
import { loadNode, viewNode, type NodeState } from './nodepage.ts';
import { builtInNetlist, loadNetlist, newCircuitState, rerunLatest, viewCircuit } from './circuit.ts';

type Cfg = { rpc: string[]; scorecard: string | null; scorecardRpc: string | null; nodes: string[]; example: string; grisCircuit?: string | null; canonical?: string | null; mirror?: string | null; payTo?: string | null; guideFile?: string | null };
type MapData = { at: string; processors: number; circuits: number; taperelay: Array<{ circuit: string; nodes: string[]; title?: string | null }> };
type NodeLive = { host: string; ok: boolean; ms: number; operatorId: string | null; standing: Standing | null; inboxDays: number | null };

const $ = (s: string) => document.querySelector(s) as HTMLElement;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const short = (h: string) => h.replace('.taperelay.com', '');
const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const kib = (n: number | null) => (n === null ? '?' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MiB` : n >= 1024 ? `${Math.round(n / 1024)} KiB` : `${n} bytes`);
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
const VERDICT = ['healthy', 'degraded', 'down'];
const WORDS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const word = (n: number) => WORDS[n] ?? String(n);

function cell(state: CellState | 'absent' | 'unchecked', sampled = false, title = '') {
  return `<span class="c ${state}${sampled ? ' s' : ''}" title="${esc(title || (state === 'absent' ? 'not stored here' : state === 'unchecked' ? 'not checked' : stateText(state as CellState)))}"></span>`;
}

function legendItems() {
  const L: Array<[string, string]> = [['ok', 'healthy'], ['missing', 'missing'], ['taken-down', 'taken down (451)'], ['unreachable', 'node unreachable'], ['size-mismatch', 'wrong size or unreadable'], ['hash-mismatch', 'corrupted, or recorded but unreadable'], ['absent', 'not one of its nodes']];
  return `${L.map(([c, t]) => `<span>${cell(c as CellState)}${esc(t)}</span>`).join('')}<span><span class="c s"></span>bytes hashed this round</span><span class="faint">I index · B block · E envelope</span>`;
}
const legend = () => `<div class="legend">${legendItems()}</div><details class="key"><summary>What the squares mean</summary><div class="legend">${legendItems()}</div></details>`;

/** Apps sorted by how many nodes they use, fewest first. */
const appsByRisk = () => [...(S.map?.taperelay ?? [])].sort((a, b) => a.nodes.length - b.nodes.length || name(a).localeCompare(name(b)));

/** The signature grid: one row per node, one column per app, a square where the app keeps its files. */
function matrix() {
  const apps = appsByRisk();
  return `<div class="mx" style="--n:${apps.length}" role="img" aria-label="${apps.length} apps across ${S.cfg.nodes.length} nodes">${S.cfg.nodes.map((n) => `<div class="r"><span>${short(n)}</span>${apps.map((a) => `<i class="q ${a.nodes.includes(n) ? (a.nodes.length === 1 ? 'hi' : 'on') : ''}"></i>`).join('')}</div>`).join('')}</div>`;
}

// ---------- home ----------

function viewHome() {
  const m = S.map;
  const sole = m ? m.taperelay.filter((a) => a.nodes.length === 1) : [];
  const node = sole[0] ? short(sole[0].nodes[0]) : '';
  const finding = !m ? '<span class="skel">Reading the network on X Layer</span>'
    : sole.length ? `Live finding: <b>${sole.length} of ${m.taperelay.length} apps</b> keep every copy of their files on one node, ${esc(node)}. A second node would let their files survive an outage. <a href="#/network">See which</a>`
    : `Live finding: every one of the <b>${m.taperelay.length} apps</b> keeps its files on at least two nodes.`;
  return `<section class="hero"><div>
    <p class="kicker">Built on TapeOut · graded on X Layer by circuit 1.2.449</p>
    <h1>Gris.<br><span>The availability layer for decentralized storage.</span></h1>
    <p class="lede">Independent proof that storage nodes keep their promise.</p>
    <p class="claim"><b>Why nothing else can catch it.</b> When a node drops a file's record, it keeps serving the bytes for 30 days, then deletes them. Every keyless check says healthy until the file is gone. Only the owner's signed listing sees the gap, and Gris turns it into an alert and a one-signature repair. <a href="#/" data-act="bench">See it caught on mainnet</a></p>
    <p class="finding"><span class="dot" style="margin-top:7px"></span><span>${finding}</span></p>
    <div class="actions"><a class="btn primary" href="#/check">Check a link</a><a class="btn" href="#/network">See the network</a></div>
  </div>
  <figure class="art" style="margin:0">${m ? matrix() : '<div class="skel" style="height:110px"></div>'}
    <figcaption class="cap"><span>Each column is an app, each square a node that holds its files.${sole.length ? ` The ${sole.length} highlighted ${sole.length === 1 ? 'column has' : 'columns have'} one square.` : ''}</span><span class="num">${m ? m.taperelay.length + ' apps' : ''}</span></figcaption></figure></section>
  <section class="steps3">
    <div><span class="n">01</span><b>Check</b><p>Paste a share link. Gris lists every block of the file and asks each node for it, without a wallet or a key.</p></div>
    <div><span class="n">02</span><b>Grade</b><p>Each round, every node is graded by a TapeOut circuit on X Layer. Anyone can rerun the same rule and get the same grade. <a href="#/circuit">See the circuit and rerun it</a></p></div>
    <div><span class="n">03</span><b>Warn</b><p>When a copy goes missing, Gris tells the owner while the 30-day deletion clock still has time on it, and repair takes one signature.</p></div>
  </section>
  <section class="bench" id="bench" aria-labelledby="bench-h">
    <p class="kicker">Mainnet, Nov 27 · same file, same node</p>
    <h2 id="bench-h">A keyless check vs Gris.</h2>
    <p class="muted">relay2 really released its record of <span class="mono">gris-test.txt</span>. Times are Lagos time, UTC+1.</p>
    <div class="bt" role="table" aria-label="A keyless check compared with Gris on Nov 27">
      <div class="br bh" role="row"><span role="columnheader"></span><span role="columnheader">Keyless check, HEAD on relay2</span><span role="columnheader">Gris, owner's signed check</span></div>
      <div class="br" role="row"><span role="rowheader">Before</span><span class="mono" role="cell">200 200 200</span><span role="cell">all 3 blocks recorded</span></div>
      <div class="br hit" role="row"><span role="rowheader">After the release, 14:24</span><span role="cell"><span class="mono">200 200 200</span><br><small>looks healthy</small></span><span role="cell"><b class="warn-t">Thin.</b> 3 of 3 blocks no longer recorded<br><small>alert sent at 15:01</small></span></div>
      <div class="br" role="row"><span role="rowheader">After one signature</span><span role="cell">still served</span><span role="cell"><b>Alive.</b> 3 claimed back<br><small>all-clear at 16:01</small></span></div>
    </div>
    <p class="foot">A keyless monitor would have called this file healthy for 30 days, right up to the deletion. The hourly watcher graded relay2 healthy too, because it checks without the owner's key; that is why the signed check exists.</p>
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
    { n: '1', title: 'Check a link', body: safe ? 'Gris asks every node for every block of a public test file, with no wallet. About 15 seconds.' : 'Paste any TapeRelay share link, or press "Try the TapeRelay whitepaper" on that page. No wallet, about 15 seconds.', href: safe ? `#/check?link=${encodeURIComponent(safe)}` : '#/check', cta: safe ? 'Check the test file' : 'Open the checker' },
    { n: '2', title: 'See the nodes', body: 'The five TapeRelay nodes, graded every hour on X Layer, read from the scorecard contract.', href: '#/nodes', cta: 'Node scorecards' },
    { n: '3', title: 'Prove the circuit', body: 'Run all 128 cases of the grading circuit through X Layer and compare each one. One click.', href: '#/circuit?prove=1', cta: 'Prove every case' },
    { n: '4', title: 'Read a node page', body: 'One node: its grade, latency, the last 7 days and the transaction of its latest write.', href: '#/node/relay2.taperelay.com', cta: 'relay2' },
    { n: '5', title: 'What owners get', body: 'Alerts in their TapeRelay inbox and on Telegram, repair with one signature, and plans from free to App Plus.', href: '#/alerts', cta: 'Alerts and plans' },
  ];
}
function startHere(compact: boolean) {
  const steps = guideSteps();
  return `<section class="section start${compact ? ' compact' : ''}"><div class="head"><h2>Start here</h2><span class="faint">no wallet needed${compact ? ' · <a href="#/guide">the guide</a>' : ''}</span></div>
    <ol class="steps5">${steps.map((s) => `<li><span class="n">${s.n}</span><div><b>${s.title}</b>${compact ? '' : `<p>${s.body}</p>`}</div><a class="btn" href="${s.href}">${s.cta}</a></li>`).join('')}</ol></section>`;
}
function viewGuide() {
  return `<p class="kicker">Start here</p><h1>Five minutes, no wallet.</h1>
  <p class="lede">Everything below runs in this page and reads X Layer directly. Owners sign only for their own files; you don't need to.</p>
  ${startHere(false)}`;
}

/** Short answers, kept exact (video/NOTES.md "Claims to keep exact"). */
const FAQ: Array<[string, string]> = [
  ['What does Gris check?', 'Every object of a file (its index and its blocks) on every node its app names: is it there, is it the right size, and for a sample of blocks, do the bytes hash to their names. With the owner\'s signature it also checks whether each node still records them.'],
  ['Why can\'t a normal check see a dropped record?', 'A node keeps serving bytes for 30 days after it stops recording them, so a download still works. Only the owner\'s signed listing shows the missing record. I verified this on mainnet.'],
  ['Who grades the nodes, and can I verify it?', 'Every hour the watcher sends five yes-or-no checks per node to the scorecard contract on X Layer. The contract asks the TapeOut circuit 1.2.449 for the grade. You can rerun the circuit on the <a href="#/circuit">Circuit page</a>, with no wallet.'],
  ['Is my file key sent anywhere?', 'No. The key after #k= in a share link stays in your browser: browsers never send the part after # to a server, and this page only uses it to open the file index locally. The nodes are asked for blocks by their hashes.'],
  ['What does it cost?', 'Checking a link is free, always. Watching: 1 file per app is free; then Personal is 2 USD₮0 per extra file per 30 days, App is 20 USD₮0 per 30 days for up to 100 files, and App Plus is 50 USD₮0 per 30 days for up to 1,000 files (above that, ask @tryGris). You pay with one signature in your wallet (x402 through OKX\'s facilitator on X Layer; no gas), and renew by signing again: there are no automatic charges. Three days before a plan or a paid file runs out Gris warns you; then it keeps your free file and any file paid on its own, and stops the rest. Nothing is ever deleted.'],
  ['Can I get alerts on Telegram?', 'Yes. When you subscribe, tick "Also alert me on Telegram", sign once, then tap Open in Telegram and Start in @tryGrisbot. The link works once, for 30 minutes, and only for a subscription your own circuit signed. Don\'t share it: whoever opens it first gets your alerts. If a link reached someone else, press Unlink all Telegram chats on the Alerts page: one signature removes every chat linked to your app, and watching continues. In a chat, /status shows what that chat gets and /stop unlinks it. Gris stores the chat id and your file hashes, never a share-link key.'],
  ['Do I need a wallet?', 'Not to check a link, see the network or read the grades. Only the owner\'s own actions (the signed record check, repair and alerts) ask the owner\'s wallet to sign, and Gris never holds a key.'],
  ['What can agents do?', 'Ask questions through a read-only MCP server with four tools: check_link, node_scorecards, network_coverage and cutoff_status. An agent cannot sign, repair, subscribe or hold a key through it.'],
  ['What happens if a node is down?', 'Its row turns red, and the check says how many healthy copies are left. On the scorecard, one failed round is degraded and three in a row is down. Nodes do not copy to each other, so an app whose files are only on that node cannot reach them until it is back.'],
  ['Is the site centralised?', 'The canonical site is served from chain on DeWEB, at 1-2-449.tapekit.org. tryGris (trygris.vercel.app) is a fast mirror with byte-identical files, checked by sha256 against the copy on chain. The only always-on part is the watcher, and it holds no user keys.'],
  ['Who built it?', 'One developer, UEddy, alone, for the X Layer TapeOut Accelerate hackathon. Updates on X: <a href="https://x.com/tryGris" target="_blank" rel="noopener">@tryGris</a>.'],
];
const faq = () => `<section class="section faq" id="faq"><div class="head"><h2>Questions</h2></div>${FAQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</section>`;

// ---------- network ----------

function viewNetwork() {
  const m = S.map;
  if (!m) return `<p class="kicker">Network resilience</p><h1 class="skel">Reading the network…</h1>`;
  const sole = m.taperelay.filter((a) => a.nodes.length === 1);
  const soleNodes = [...new Set(sole.map((a) => a.nodes[0]))];
  const h1 = sole.length ? `${word(sole.length)} ${sole.length === 1 ? 'app keeps' : 'apps keep'} every copy on ${soleNodes.map(short).join(' and ')}.` : 'Every app keeps at least two copies.';
  const insight = sole.length ? `<div class="insight">${sole.map((a) => `<div><span class="nm">${esc(name(a))}</span><small>${a.title ? esc(a.circuit) + ' · ' : ''}files on ${esc(a.nodes.map(short).join(', '))} only</small><span class="muted" style="font-size:14px">Adding one more node to its discovery file gives it a copy that survives an outage.</span></div>`).join('')}</div>` : '';
  return `<p class="kicker">Network resilience</p><h1>${esc(h1)}</h1>
  <p class="lede">Most of the ${m.taperelay.length} TapeRelay apps spread their files over two or three nodes, so a node going down costs them one copy, not their files. ${sole.length ? `These ${sole.length === 1 ? 'one depends' : word(sole.length).toLowerCase() + ' depend'} on a single node.` : ''}</p>
  <div class="section" style="margin-top:28px">${insight}</div>
  ${sole.length ? beforeAfter(sole, soleNodes) : ''}
  <section class="section whatif"><div class="side">${whatIfSide()}</div><div>${dependencyRows()}</div></section>
  <section class="section"><div class="head"><h2>Nodes</h2><span class="faint">live from each node and the TapeRelay registry</span></div>${nodeTable()}</section>
  <p class="foot">Read from the discovery file of every TapeOut circuit on X Layer (${m.circuits.toLocaleString('en')} circuits on ${m.processors} processors) at ${esc(m.at.slice(0, 16).replace('T', ' '))} UTC. Names are each app's on-chain site title. <button class="link" data-act="recount">Recount from chain now</button></p>`;
}

/** For the single-node apps: today against one more node, from the same what-if counts. */
function beforeAfter(sole: Array<{ circuit: string; nodes: string[]; title?: string | null }>, soleNodes: string[]) {
  const down = soleNodes[0];
  const now = whatIfCounts(down);
  const after = now.apps.map((a) => (sole.includes(a) ? { ...a, nodes: [...a.nodes, S.cfg.nodes.find((n) => !a.nodes.includes(n))!] } : a));
  const lostAfter = after.filter((a) => a.nodes.includes(down) && a.nodes.length === 1).length;
  return `<section class="section ba"><div class="head"><h2>Before and after, for these ${word(sole.length).toLowerCase()}</h2><span class="faint">live data, and one change</span></div>
    <div class="ba-grid">
      <div class="ba-c"><span class="kick">Today</span><b>1 node: ${esc(short(down))}</b><p>If ${esc(short(down))} goes down, <span class="warn-t">${plural(now.lost.length, 'app goes', 'apps go')} dark</span>: no node has a copy of their files.</p></div>
      <div class="ba-c good"><span class="kick">With one more node</span><b>2 nodes</b><p>If ${esc(short(down))} goes down, ${lostAfter === 0 ? `<span class="ok-t">${sole.length === 2 ? 'both survive' : sole.length === 1 ? 'it survives' : `all ${sole.length} survive`}</span> on the other node` : `${plural(lostAfter, 'app')} still go dark`}. And Gris alerts the owner before a copy is deleted.</p></div>
    </div>
    <p class="faint" style="margin:10px 0 0;font-size:13px">The change is one line in each app's discovery file, made by its owner. <button class="link" data-whatif="${down}">Show ${esc(short(down))} in the what-if below</button></p></section>`;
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
  const say = !touched.length ? `If <b>${short(down)}</b> goes down, no app is affected.`
    : `If <b>${short(down)}</b> goes down, ${lost.length ? `<span class="warn-t">${plural(lost.length, 'app')} lose${lost.length === 1 ? 's' : ''} every copy</span>` : 'no app loses its files'}${thin.length ? `, ${plural(thin.length, 'app')} keep${thin.length === 1 ? 's' : ''} a single copy` : ''}, and the rest keep two or more.`;
  return `<h2>What if a node goes down?</h2>
    <div class="seg" role="group" aria-label="Pick a node">${S.cfg.nodes.map((n) => `<button data-whatif="${n}" aria-pressed="${n === down}">${short(n).replace('relay', 'relay ')}</button>`).join('')}</div>
    <p class="big-say">${say}</p>
    <div class="tally"><div class="${lost.length ? 'w' : ''}"><b>${lost.length}</b>lose every copy</div><div><b>${thin.length}</b>keep one copy</div><div><b>${fine}</b>keep two or more</div></div>
    <p class="faint" style="margin:0;font-size:13px">Nodes do not copy to each other: a file is only on the nodes its app named, so this is the whole picture.</p>`;
}

function dependencyRows() {
  const down = S.whatIf;
  const order = appsByRisk().sort((a, b) => {
    const r = (x: typeof a) => (x.nodes.includes(down) ? (x.nodes.length === 1 ? 0 : x.nodes.length === 2 ? 1 : 2) : 3);
    return r(a) - r(b);
  });
  return `<div class="colk"><span>app</span><span class="cells">${S.cfg.nodes.map((n) => `<span>${short(n).replace('relay', 'r')}</span>`).join('')}</span><span style="text-align:right">if ${short(down)} goes down</span></div>
  <div class="deps" role="list">${order.map((a) => {
    const hit = a.nodes.includes(down);
    const left = a.nodes.filter((n) => n !== down).length;
    const cls = hit && left === 0 ? 'lost' : hit && left === 1 ? 'thin' : '';
    const say = !hit ? 'not affected' : left === 0 ? 'loses every copy' : left === 1 ? 'one copy left' : `${left} copies left`;
    return `<div class="dep ${cls}" role="listitem"><span class="nm"><b${a.title ? '' : ' class="mono" style="font-weight:500"'}>${esc(name(a))}</b>${a.title ? `<small>${esc(a.circuit)}</small>` : ''}</span><span class="cells">${S.cfg.nodes.map((n) => `<i class="q ${a.nodes.includes(n) ? (n === down ? (left === 0 ? 'lost' : 'gone') : 'hi') : ''}" title="${short(n)}"></i>`).join('')}</span><span class="say">${say}</span></div>`;
  }).join('')}</div>`;
}

function nodeTable() {
  const total = S.map?.taperelay.length ?? 0;
  return `<div class="tbl"><div class="tr th"><span>Node</span><span>Now</span><span class="reg">Registry</span><span>Apps that name it</span></div>${S.cfg.nodes.map((host) => {
    const live = S.live.find((n) => n.host === host);
    const st = live?.standing;
    const count = S.map ? S.map.taperelay.filter((c) => c.nodes.includes(host)).length : 0;
    const now = !live ? '<span class="skel">checking</span>' : live.ok ? `<span class="dot"></span>answering · <span class="num">${live.ms} ms</span>` : '<span class="dot warn"></span><span class="warn-t">not answering</span>';
    const reg = !st ? '<span class="faint">…</span>' : st.cutoff.open ? `<span class="bad-t">cutoff proposed, executable ${day(st.cutoff.executableAt)}</span>` : st.inGoodStanding ? 'in good standing' : `<span class="bad-t">${esc(st.status)}</span>`;
    return `<div class="tr"><span><b>${short(host)}</b> <span class="faint mono" style="font-size:12px">op ${OPERATOR[host]}</span></span><span class="st">${now}</span><span class="reg muted">${reg}</span><span class="bar2"><span class="meter"><i style="width:${total ? (count / total) * 100 : 0}%"></i></span><span class="num" style="text-align:right">${count}/${total}</span></span></div>`;
  }).join('')}</div>`;
}

// ---------- check a link ----------

const STEPS = ['Reading the link', 'Finding its nodes on X Layer', 'Opening the file index', 'Checking every block on every node', 'Reading package dates from the payment contract'];

function viewCheck() {
  const c = S.check;
  const ask = `<p class="kicker">Share-link checker</p><h1>Is this link still alive?</h1>
    <p class="lede">Paste a TapeRelay share link. Gris lists every block of the file and asks each node for it. <b>No wallet.</b> The key in your link stays in this page.</p>
    <form class="ask" data-form="check"><label class="field"><span class="sr">Share link</span><input name="link" autocomplete="off" spellcheck="false" placeholder="https://www.taperelay.com/f/…#k=…" value="${esc(c.input)}"></label><button class="btn primary" ${c.state === 'loading' ? 'disabled' : ''}>Check the link</button></form>
    <div class="hint"><button class="link" data-act="example">Try the TapeRelay whitepaper</button><span>A public manifest hash works too, with its app: <span class="mono">hash@1.2.0</span></span></div>`;
  if (c.state === 'empty') return ask + `<div class="section empty">${logo()}<p style="margin:0">Nothing checked yet. The result shows one row per node and one square per block.</p></div>`;
  if (c.state === 'loading') return ask + `<ol class="load" aria-live="polite">${STEPS.map((s, i) => `<li class="${i < c.step ? 'done' : i === c.step ? 'now' : ''}"><i></i>${s}${i === c.step ? '…' : ''}</li>`).join('')}</ol>`;
  if (c.state === 'error') return ask + `<div class="section error" role="alert"><b>Could not check this link.</b><p style="margin:6px 0 0" class="muted">${esc(c.error)}</p></div>`;
  return ask + result(c.report!);
}

function result(r: FileReport) {
  const exp = r.perNode.filter((n) => n.expected);
  const word = fileVerdict(r);
  const w = [word, word === 'Alive' ? '' : word === 'Thin' ? 'warn' : 'bad'];
  const problems = exp.filter((n) => n.state !== 'ok');
  const sentence = r.healthyCopies === r.expectedCopies
    ? `Every block is on all ${r.expectedCopies} of its nodes, at the right size${r.sampled.length ? ', and the bytes checked this round hash to their names' : ''}.`
    : `${plural(r.healthyCopies, 'healthy copy', 'healthy copies')} of ${r.expectedCopies}. ${problems.map((p) => `${short(p.host)}: ${stateText(p.state)}`).join('; ')}.`;
  const objs = r.file.objects;
  const rowFor = (host: string, expected: boolean) => objs.map((o) => {
    const c = r.cells.find((x) => x.host === host && x.object === o.hash);
    if (!c) return cell('unchecked');
    if (!expected && c.state === 'missing') return cell('absent');
    return cell(c.state, r.sampled.includes(o.hash) && c.sample !== null, `${o.role} ${o.hash.slice(0, 12)}… on ${short(host)}: ${stateText(c.state)}`);
  }).join('');
  const head = `<span></span><div class="colhead" aria-hidden="true">${objs.map((o) => `<span>${o.role === 'envelope' ? 'E' : o.role === 'manifest' ? 'M' : o.role === 'index' ? 'I' : 'B'}</span>`).join('')}</div><span></span>`;
  const grid = `<div class="grid">${head}${r.perNode.map((n) => `<div class="lbl${n.expected ? '' : ' dim'}"><b>${short(n.host)}</b><small>${n.expected ? 'one of its nodes' : 'not one of its nodes'}</small></div><div class="cells${n.expected ? '' : ' dim'}">${rowFor(n.host, n.expected)}</div><div class="state ${n.expected ? tone(n.state) + '-t' : 'faint'}">${n.expected ? stateText(n.state) : 'not stored here'}</div>`).join('')}</div>`;
  return `<div class="verdict"><div class="w ${w[1]}">${w[0]}</div><p>${esc(sentence)}</p></div>
  <div class="facts"><span>File<b>${esc(r.file.name ?? r.file.id.slice(0, 16))}</b></span><span>Size<b class="num">${kib(r.file.size)}</b></span><span>Blocks and index<b class="num">${objs.length} objects</b></span><span>App<b class="mono">${esc((r.file.circuit ?? '').replace(/\.tape$/, ''))}</b></span><span>Kind<b>${r.file.kind === 'encrypted' ? 'encrypted' : 'public'}</b></span></div>
  <section class="section"><div class="head"><h2>Coverage map</h2><span class="faint">${r.sampled.length} of ${new Set(objs.map((o) => o.hash)).size} objects fully hashed this round</span></div>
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
    return `<div class="row"><b>${short(n.host)}</b><span class="what muted">${c ? esc(c.text) : p ? 'Free 5 GiB only, which does not expire.' : 'Package date could not be read.'}</span><span class="days ${t}">${d !== null && d > 0 ? `${d}d` : '<span class="faint" style="font-size:14px;font-family:var(--sans)">no date</span>'}</span></div>`;
  }).join('');
  return `<section class="section"><div class="head"><h2>Risk countdowns</h2><span class="faint">deletion rules from the developer guide</span></div>
  <div class="rows">${rows}
    <div class="row locked"><b>Over quota</b><span class="what">90 days after an app goes over its space, the newest records are removed. Usage needs the owner's signature.</span><span class="why">owner only</span></div>
    <div class="row locked"><b>Unrecorded copy</b><span class="what">Bytes no longer recorded are deleted after 30 days (${RECYCLE_BIN_DAYS} more in the recycle bin after a key delete). Needs the owner's listing.</span><span class="why">owner only</span></div>
  </div></section>`;
}

function repairBlock(r: FileReport) {
  const bad = r.perNode.filter((n) => n.expected && n.state !== 'ok');
  const src = r.perNode.find((n) => n.expected && n.state === 'ok');
  return `<section class="section"><div class="head"><h2>Repair</h2></div>
    <p style="margin:0 0 6px;font-size:17px">Restore ${bad.map((b) => short(b.host)).join(' and ')} ${src ? `from ${short(src.host)}, which still has every block` : 'once a node with every block is found'}.</p>
    <p class="muted" style="margin:0">Repair asks the node to re-record bytes it still holds, then copies what is missing. No fee and no transaction: the proof is the nodes' own answers.</p>
    ${SIGNED_FEATURES ? '' : `<div class="actions"><button class="btn primary" data-act="repair" disabled>Repair with my signature</button><span class="why" style="align-self:center">Turns on with signed checks. Only the app's owner can sign.</span></div>`}</section>`;
}

/** The owner's own check: released bytes stay readable, so only a signed listing shows a dropped record. */
function ownerBlock(r: FileReport, looksHealthy: boolean) {
  return `<section class="section"><div class="head"><h2>Records</h2><span class="faint">owner only</span></div>
    <p class="muted" style="margin:0 0 6px">${looksHealthy ? 'Every node serves the bytes. ' : ''}A node keeps serving bytes for 30 days after it stops recording them, so only the app's owner can see a dropped record: sign once to list what ${esc(r.file.circuit!.replace(/\.tape$/, ''))}'s nodes still record.</p>
    <div class="actions"><button class="btn" data-act="records">Check records with my signature</button><button class="btn primary" data-act="repair">Repair with my signature</button><span class="why" style="align-self:center">Only the app's owner can sign. Your key stays in your wallet.</span></div>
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
  return `${short.map((h) => `${esc(h.split('.')[0])} keeps unread inbox messages ${shortInbox(h)} days`).join('; ')}; the others keep them ${max}. An alert waiting on ${short.length === 1 ? 'that node' : 'those nodes'} disappears sooner if nobody reads it, so Gris sends alerts through the others first. `;
}

function viewNodes() {
  const { rows, source, epochs, gaps } = scoreRows();
  const known = rows.filter((r) => r.verdict >= 0);
  const healthy = known.filter((r) => r.verdict === 0).length;
  const worstV = Math.max(-1, ...known.map((r) => r.verdict));
  const sc = S.score && 'info' in S.score ? S.score : null;
  const loading = !!(S.score && 'loading' in S.score) || (!!S.cfg.scorecard && !S.score);
  const failed = S.score && 'error' in S.score ? S.score : null;
  const sub = source === 'chain' && sc
    ? `Graded on chain by TapeOut circuit #${sc.info.verdictCircuitId}. ${plural(epochs + gaps, 'epoch')} since the watcher started: ${epochs} written${gaps ? `, ${gaps} missed and shown empty` : ', none missed'}.`
    : loading ? `Reading the on-chain scorecard on X Layer${S.score && 'loading' in S.score && S.score.attempt > 1 ? ` (try ${S.score.attempt} of ${S.score.of})` : ''}. Grades come only from it.`
    : failed ? `The on-chain scorecard could not be read just now (${failed.tries} tries over both RPCs: ${esc(failed.error.slice(0, 120))}). Grades come only from the scorecard, never from one browser round, so none is shown. The latencies below are this browser's own, for information. <button class="link" data-act="score-retry">Try again</button>`
    : 'No scorecard is configured, so there are no grades. Grades come only from the on-chain scorecard. The latencies below are this browser\'s own.';
  const untested = rows.filter((r) => !r.tested && r.verdict >= 0).map((r) => short(r.host));
  return `<p class="kicker">Node scorecards</p>
  <div class="sum">${sc ? `<span class="big ${known.length && healthy < known.length ? verdictTone(worstV) : ''}">${known.length ? `${healthy} of ${rows.length}` : '<span class="skel">5 of 5</span>'}</span><span class="lede" style="font-size:22px;color:var(--ink)">healthy</span>` : loading ? '<span class="big skel">5 of 5</span><span class="lede" style="font-size:22px;color:var(--ink-3)">reading the scorecard…</span>' : '<span class="big" style="color:var(--ink-3)">No grade</span>'}</div>
  <p class="lede" style="margin-top:10px">${sub}</p>
  <p class="muted" style="margin:6px 0 0"><a href="#/circuit">How the grade is made: the circuit, and rerun it yourself</a></p>
  <section class="section" style="margin-top:32px"><div class="sc">
    <div class="sr2 th"><span>Node</span><span>Grade</span><span>${source === 'chain' ? 'Healthy rounds' : 'Latency, this browser'}</span><span class="hide-t">Latency</span><span>Objects</span><span>${source === 'chain' ? 'Epochs, oldest left' : ''}</span></div>
    ${rows.map((r) => `<div class="sr2"><b><a class="nlink" href="#/node/${r.host}">${short(r.host)}</a>${shortInbox(r.host) ? `<small class="inbox" title="keeps unread inbox messages ${shortInbox(r.host)} days">inbox ${shortInbox(r.host)} d</small>` : ''}</b><span class="g ${r.verdict > 0 ? verdictTone(r.verdict) : ''}"><span class="dot ${r.verdict > 0 ? verdictTone(r.verdict) : r.verdict < 0 ? 'off' : ''}"></span>${r.verdict < 0 ? (source === 'chain' ? 'no record' : loading ? 'reading…' : 'from scorecard') : VERDICT[r.verdict]}</span><span class="d">${source !== 'chain' ? (r.latency === null ? '<span class="faint">·</span>' : `${r.latency}<small>ms</small>`) : r.avail === null ? '<span class="faint">·</span>' : `${r.avail}<small>%</small>`}</span><span class="d hide-m hide-t">${r.latency === null ? '·' : `${r.latency}<small>ms</small>`}</span><span class="d hide-m">${r.objects ?? '<span class="faint">·</span>'}</span><span class="strip" aria-label="${r.strip.length} epochs">${r.strip.map((x) => `<i class="${!x.epoch ? 'gap' : x.verdict ? 'd' + x.verdict : ''}" title="${x.epoch ? `epoch ${x.epoch}: ${VERDICT[x.verdict]}` : 'no record (gap)'}"></i>`).join('')}</span></div>`).join('')}
  </div>
  <p class="note">${inboxNote()}${untested.length ? `${untested.join(' and ')} ${untested.length === 1 ? 'holds' : 'hold'} none of the files Gris watches, so ${untested.length === 1 ? 'it is' : 'they are'} graded on reachability and speed only. ` : ''}Each round checks five things: reachable, recorded, right size, right bytes, fast enough. One failed round is degraded, three in a row is down, one good round resets it.${sc ? ` Read from scorecard <span class="mono">${esc(S.cfg.scorecard!.slice(0, 10))}…</span>, written by <span class="mono">${esc(sc.info.watcher.slice(0, 10))}…</span>.` : ''}</p></section>`;
}

// ---------- alerts ----------

function viewAlerts() {
  const now = Date.now();
  const at = (minutes: number) => new Date(now - minutes * 60000).toISOString().slice(11, 16) + ' UTC';
  const delDay = new Date(now + 30 * 86400000).toISOString().slice(0, 10);
  const cut = S.live.filter((n) => n.standing?.cutoff.open);
  const liveLine = cut.length
    ? cut.map((n) => `<div class="now"><span class="dot bad"></span><span>A forced cutoff was proposed on ${short(n.host)}. It can be executed from ${day(n.standing!.cutoff.executableAt)}.</span></div>`).join('')
    : `<div class="now"><span class="dot"></span><span>No cutoff proposed on any node. A proposal gives 3 days of warning before a node can be pushed out.</span><span class="faint" style="margin-left:auto;font-size:12px">${S.liveAt ? new Date(S.liveAt).toISOString().slice(11, 16) + ' UTC' : ''}</span></div>`;
  return `<p class="kicker">Alerts and repair</p><h1>Know thirty days before a copy disappears.</h1>
  <p class="lede">TapeRelay's deletion rules keep running whether anyone watches or not. Gris watches, and gives the owner one signature to fix it.</p>
  <div style="margin-top:22px"><span class="example">Example data · an illustration of one alert</span></div>
  <div class="stage"><ol class="tl">
    <li class="bad"><i></i><div><time>${at(4)}</time><p>Round check of <b>file.pdf</b> on its three nodes. relay2 answers that block 2 of 3 is no longer recorded under the app.</p></div></li>
    <li class="bad"><i></i><div><time>${at(4)} · alert sent</time>
      <div class="hero-alert"><p class="t">relay2 will delete its copy of <em>file.pdf</em> in 30 days. Repair now.</p>
        <div class="kv3"><span>Missing on<b>relay2</b></span><span>Still on<b>relay1, relay5</b></span><span>Deleted from<b class="num">${delDay}</b></span></div>
        <div class="actions" style="margin-top:4px"><button class="btn primary" disabled>Repair now</button><span class="why" style="align-self:center">Sent as a TapeRelay message and on Telegram.</span></div></div></div></li>
    <li class="ok"><i></i><div><time>${at(2)} · repaired with one signature</time>
      <div class="resp"><div><span>relay2</span><span class="ok">POST /v1/objects/claim</span><span>200 · claimed 3, missing 0</span></div>
      <div><span>relay2</span><span class="ok">GET /v1/objects (listing)</span><span>200 · 3 of 3 recorded</span></div>
      <div><span>relay1, 5</span><span class="ok">HEAD each object</span><span>200 · 200 · 200</span></div></div>
      <p class="done-line" style="margin-top:12px"><span class="dot"></span>Repaired. file.pdf has 3 healthy copies again. No fee and no transaction: the proof is the nodes' answers above.</p></div></li>
    <li class="ok"><i></i><div><time>next round</time><p>Healthy on all three nodes. The deletion clock on relay2 is gone.</p></div></li>
  </ol>
  <div class="phone" aria-label="The alert as a TapeRelay message"><div class="scr"><div class="app-h">${logo()}<span>TapeRelay messages</span><span style="margin-left:auto">now</span></div>
    <div class="msg"><span class="from">from gris · circuit message</span><b>relay2 will delete its copy of file.pdf in 30 days.</b><span class="muted">Block 2 of 3 is no longer recorded there. relay1 and relay5 still have it.</span><span class="cta" aria-disabled="true">Repair now <small>preview</small></span></div>
    <div class="msg2">Also sent to Telegram. Gas-free, encrypted to your app.</div></div></div>
  </div>
  <section class="section"><div class="head"><h2>Live right now</h2><span class="faint">TapeRelay registry, read without a key</span></div>${liveLine}
    <label class="tgopt"><input type="checkbox" data-tg ${SIGNED_FEATURES && S.cfg.grisCircuit ? '' : 'disabled'}><span>Also alert me on Telegram <span class="faint">(through @${esc(BOT_USERNAME)}: one signature, then one tap)</span></span></label>
    <p class="tgwarn" data-tgwarn>This link works once, for 30 minutes. Don't share it: whoever opens it first gets your alerts.</p>
    ${payOption()}
    <div class="actions"><button class="btn primary" data-act="subscribe" ${SIGNED_FEATURES && S.cfg.grisCircuit ? '' : 'disabled'}>Subscribe with my signature</button>${SIGNED_FEATURES && !S.check.report ? `<span class="need" data-need="subscribe">Check a share link first: <a href="#/check">Check a link</a></span>` : ''}<span class="why" style="align-self:center">${SIGNED_FEATURES ? 'Check a link first, then subscribe: one signature, sent as a sealed message from your app. Your first watched file is free; each extra file is ' + priceText + '.' : 'Alerts to your app and to Telegram turn on with signed checks.'}</span></div>
    <div class="signed-out" data-out="subscribe"></div></section>
  ${ownerSection()}`;
}

/**
 * The owner's own controls, after subscribing: each is one signature from the circuit's holder, a sealed message
 * to Gris like the subscription. What each does is said here, before any wallet opens.
 */
function ownerSection() {
  const on = SIGNED_FEATURES && !!S.cfg.grisCircuit;
  const need = (a: string) => (on && !S.check.report ? `<span class="need" data-need="${a}">Check a share link of your app first: <a href="#/check">Check a link</a></span>` : '');
  return `<section class="section owner-ctl"><div class="head"><h2>Your subscription</h2><span class="faint">for the app of the file you checked</span></div>
    <div class="ctl"><div><b>Unlink all Telegram chats</b><p>One signature. Every Telegram chat linked to your app stops getting Gris alerts, including one that opened a link you shared by mistake. Each gets one last message saying so. Watching continues, in your TapeRelay inbox.</p></div>
      <div class="actions"><button class="btn" data-act="tg-unlink" ${on ? '' : 'disabled'}>Unlink all Telegram chats</button>${need('tg-unlink')}</div><div class="signed-out" data-out="tg-unlink"></div></div>
    <div class="ctl"><div><b>Unsubscribe</b><p>One signature. Gris stops watching all your files and removes your Telegram chats. A paid plan stays valid until its date if you subscribe again.</p></div>
      <div class="actions"><button class="btn" data-act="unsubscribe" ${on ? '' : 'disabled'}>Unsubscribe</button>${need('unsubscribe')}</div><div class="signed-out" data-out="unsubscribe"></div></div>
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
  return `<fieldset class="plans"><legend>Plan for this app</legend>
    ${opt('free', 'Free', '(your first watched file)')}
    ${opt('personal', `Personal: ${PLANS.personal.usd} USD₮0`, '(this extra file, 30 days)')}
    ${opt('app', `App: ${PLANS.app.usd} USD₮0`, `(up to ${PLANS.app.cap} files of this app, 30 days)`)}
    ${opt('plus', `App Plus: ${PLANS.plus.usd} USD₮0`, `(up to ${PLANS.plus.cap.toLocaleString('en')} files of this app, 30 days)`)}
    <p class="faint" style="margin:6px 0 0;font-size:13px">More than ${ASK_ABOVE.toLocaleString('en')} files? <a href="https://x.com/tryGris" target="_blank" rel="noopener">Ask @tryGris</a>; there is no payment for that here.</p>
  </fieldset>
  <p class="faint" data-explain style="margin:4px 0 0;font-size:13px">${planExplain(pre, payTo)}</p>`;
}
/** Amount, token, recipient, cap and renewal, in plain words, for the plan picked. Gris decides from the amount paid. */
function planExplain(plan: string, payTo: string | null) {
  if (!payTo) return 'Paid watching is not set up on this site yet. Your free file still works.';
  if (plan === 'free') return 'No payment: Gris watches your first file for free. If this app already has its free file, Gris will say so and nothing is charged.';
  const base = esc(explainPayment(payTo, plan as PlanId));
  return plan === 'plus' ? base + ' Upgrading from App to App Plus starts a new 30 days at the higher cap; it is not prorated.' : base;
}

// ---------- states gallery ----------

function viewStates() {
  const st: Array<[CellState, string]> = [['ok', 'Present, right size, right bytes.'], ['missing', 'The node answers 404 for this block.'], ['taken-down', 'Taken down for legal reasons (HTTP 451).'], ['unreachable', 'No answer, or 429 or 5xx.'], ['size-mismatch', 'The length differs from the known size.'], ['hash-mismatch', 'The bytes do not hash to the block\'s name.'], ['unreadable', 'Listed, but the bytes cannot be read.'], ['recorded-unreadable', 'Recorded there, but it cannot be read.'], ['unrecorded', 'There, but no longer recorded: it will be deleted.']];
  return `<span class="example">Example data</span><p class="kicker" style="margin-top:18px">Every state, designed</p><h1>What each square means.</h1>
  <p class="lede">Examples, not live data. Live screens use the same parts.</p>
  <section class="section"><div class="gal">${st.map(([s, t]) => `<div>${cell(s)}<div><b class="${tone(s)}-t">${esc(stateText(s))}</b><span class="muted">${esc(t)}</span></div></div>`).join('')}</div></section>
  <section class="section"><div class="head"><h2>Grades</h2></div><div class="sc">${[0, 1, 2].map((v) => `<div class="sr2"><b>relay${v + 1}</b><span class="g ${verdictTone(v)}"><span class="dot ${verdictTone(v)}"></span>${VERDICT[v]}</span><span class="d">${[100, 92, 61][v]}<small>%</small></span><span class="d hide-m hide-t">${[240, 880, 3400][v]}<small>ms</small></span><span class="d hide-m">${['6/6', '5/6', '0/6'][v]}</span><span class="strip">${Array.from({ length: 24 }, (_, i) => `<i class="${i === 9 ? 'gap' : v && i > 21 - v * 2 ? 'd' + v : v === 2 && i === 20 ? 'd1' : ''}"></i>`).join('')}</span></div>`).join('')}</div></section>
  <section class="section two">
    <div class="empty" style="padding:36px 0">${logo()}<p style="margin:0">Empty: nothing checked yet.</p></div>
    <ol class="load" style="margin:0">${STEPS.slice(0, 4).map((s, i) => `<li class="${i < 2 ? 'done' : i === 2 ? 'now' : ''}"><i></i>${s}</li>`).join('')}</ol>
    <div class="error"><b>Could not check this link.</b><p style="margin:6px 0 0" class="muted">No node could serve the envelope. The file may be deleted, or every node is down.</p></div>
    <div class="now"><span class="dot bad"></span><span>A forced cutoff was proposed on relay3. It can be executed in 3 days.</span></div>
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
  if (where() === 'mirror' && canon) return `<div class="mirror-note" role="note">This is a fast mirror of Gris. The canonical site is served from chain on DeWEB: <a href="${esc(canon)}">${esc(canon.replace(/^https?:\/\/|\/$/g, ''))}</a>. Both serve the same files, checked by sha256 against the copy on X Layer.</div>`;
  return '';
}
/** The site footer: what Gris is, where to go, and where this copy is served from. */
function footer(): string {
  const canon = S.cfg.canonical, mirror = S.cfg.mirror;
  const host = (u: string) => u.replace(/^https?:\/\/|\/$/g, '');
  const onMirror = where() === 'mirror';
  const copy = onMirror
    ? (canon ? `<a href="${esc(canon)}">Canonical site on DeWEB</a>` : '')
    : (mirror ? `<a href="${esc(mirror)}${location.hash}">Fast mirror</a>` : '');
  const served = onMirror ? 'Fast mirror on Vercel' : 'Served from chain on DeWEB';
  const col = (title: string, links: string[]) => `<div><h3>${title}</h3><ul>${links.filter(Boolean).map((l) => `<li>${l}</li>`).join('')}</ul></div>`;
  return `<footer class="site-foot">
    <div class="sf-brand">${logo()}<span class="word">gris</span></div>
    <p class="sf-tag">The availability layer for decentralized storage.</p>
    <nav class="sf-cols" aria-label="Footer">
      ${col('Product', ['<a href="#/check">Check a link</a>', '<a href="#/network">Network</a>', '<a href="#/nodes">Node scorecards</a>', '<a href="#/circuit">The circuit</a>', '<a href="#/alerts">Alerts and plans</a>'])}
      ${col('Resources', ['<a href="https://github.com/UEddy/Gris#readme" target="_blank" rel="noopener">Docs</a>', '<a href="#/" data-goto="faq">FAQ</a>', '<a href="https://x.com/tryGris" target="_blank" rel="noopener">@tryGris on X</a>', `<a href="https://t.me/${esc(BOT_USERNAME)}" target="_blank" rel="noopener">Alerts on Telegram</a>`, copy])}
    </nav>
    <div class="sf-bottom"><span>${served}${canon && !onMirror ? ` · ${esc(host(canon))}` : ''}</span><span>Graded on X Layer · chainId 196 · circuit 1.2.449</span></div>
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
  if (!S.cfg.nodes.includes(host)) { S.node = { host, state: 'error', data: null, error: 'not one of the five official nodes' }; return; }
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
    .catch((e) => { S.circuit.netlist = builtInNetlist(); S.circuit.netlistError = `The tapeout transaction could not be read just now (${String((e as Error)?.message ?? e).slice(0, 80)}), so this is the copy built into the site.`; })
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
  $('#pulse').innerHTML = S.live.length ? `<span class="dot ${cut ? 'bad' : ok < S.cfg.nodes.length ? 'warn' : ''}"></span><span>${ok} of ${S.cfg.nodes.length} nodes answering</span><span class="long faint">· ${cut ? 'cutoff proposed' : 'no cutoff proposed'}</span>` : '<span class="dot"></span><span>Reading the nodes…</span>';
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
    S.map = { at: m.at, processors: m.processors, circuits: m.circuits, taperelay: m.taperelay.map((c) => ({ circuit: c.circuit, nodes: c.nodes, title: c.title })) };
  } catch (e) { if (btn) btn.textContent = `Could not recount: ${String((e as Error)?.message ?? e).slice(0, 60)}`; return; }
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
