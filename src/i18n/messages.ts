// What the watcher and the bot send to owners and their chats, in English and Simplified Chinese (zh-CN). An owner's
// language comes from the "lang" field of their signed subscription (missing means English, so older subscriptions
// are unchanged). Operator alerts (failed or missed epochs, low gas, the daily summary, mismatches) stay English.
// The English text is the watcher's original text. No em or en dashes in either language (test/i18n.test.ts).
import { ASK_ABOVE, PLANS, type PlanId } from '../signed/payment.ts';
import type { MsgLang } from '../signed/messages.ts';

export type { MsgLang };
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const zhd = (t: number) => { const d = new Date(t * 1000); return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`; };
const isoT = (t: number) => new Date(t * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
const zhT = (t: number) => `${zhd(t)} ${new Date(t * 1000).toISOString().slice(11, 16)} UTC`;
const n0 = (n: number) => n.toLocaleString('en');
const usd = (n: number) => `${n} USD₮0`;
const PLAN_ZH: Record<string, string> = { Personal: '个人版', App: '应用版', 'App Plus': '应用增强版' };
/** A plan's name in the owner's language. */
export const planName = (id: PlanId, lang: MsgLang) => (lang === 'zh-CN' ? PLAN_ZH[PLANS[id].name] : PLANS[id].name);
const VZH: Record<string, string> = { healthy: '健康', degraded: '降级', down: '宕机' };
const ASK_EN = `Above ${n0(ASK_ABOVE)} files, ask @tryGris on X.`;
const ASK_ZH = `超过 ${n0(ASK_ABOVE)} 个文件，请在 X 上联系 @tryGris。`;
const PRICE_EN = `${PLANS.personal.usd} USD₮0 for 30 days`;
const PRICE_ZH = `${PLANS.personal.usd} USD₮0（30 天）`;
const OFF_ZH: Record<string, string> = { 'not set up on this watcher': '此监测服务未开通付款', 'the token check failed': '代币检查未通过' };
const offZh = (off: string) => OFF_ZH[off] ?? off;

const f = <A extends unknown[]>(en: (...a: A) => string, zh: (...a: A) => string) => ({ en, zh });

export const M = {
  // ---------- file and node alerts ----------
  copiesLost: f((label: string, c: number, before: number) => `${label} lost a copy: ${c} healthy ${c === 1 ? 'copy' : 'copies'} left (was ${before}).`,
    (label, c, before) => `${label} 丢失了一个副本：还剩 ${c} 个健康副本（原为 ${before} 个）。`),
  copiesLow: f((label: string, c: number) => `${label} has ${c === 0 ? 'no healthy copy' : 'only 1 healthy copy'}.`, (label, c) => `${label} ${c === 0 ? '已没有健康副本' : '只剩 1 个健康副本'}。`),
  verdictNow: f((host: string, v: string, before: string) => `${host} is now ${v} (was ${before}).`, (host, v, before) => `${host} 的评级变为${VZH[v] ?? v}（之前为${VZH[before] ?? before}）。`),
  copiesBack: f((label: string, c: number, of: number) => `${label} is back to ${c} of ${of} healthy copies.`, (label, c, of) => `${label} 已恢复到 ${of} 个副本中 ${c} 个健康。`),
  nodeUnstable: f((host: string, n: number, hours: number) => `${host} is unstable: its grade changed ${n} times in the last ${hours} hours. Gris will not send each change. You will hear again only if it goes down or a file drops below 2 healthy copies; the rest is in the daily summary.`,
    (host, n, hours) => `${host} 状态不稳定：过去 ${hours} 小时内评级变化了 ${n} 次。Gris 不会逐次通知。只有在它宕机，或某个文件的健康副本少于 2 个时，才会再次提醒你；其余情况见每日汇总。`),
  verdictIs: f((host: string, v: string) => `${host} is ${v}.`, (host, v) => `${host} 的评级为${VZH[v] ?? v}。`),
  recordDropped: f((label: string, node: string, n: number, total: number, link: string) => `${label}: ${node} no longer records ${n} of its ${total} blocks. That copy will be deleted about 30 days after the release unless it is repaired. Repair with one signature${link ? `: ${link}` : ''}.`,
    (label, node, n, total, link) => `${label}：${node} 已不再记录其 ${total} 块中的 ${n} 块。除非修复，该副本将在释放后约 30 天被删除。签名一次即可修复${link ? `：${link}` : ''}。`),
  recordBack: f((label: string, node: string, total: number) => `${label}: ${node} records all ${total} blocks again. The deletion countdown on ${node} is gone.`,
    (label, node, total) => `${label}：${node} 已重新记录全部 ${total} 块。${node} 上的删除倒计时已解除。`),
  cutoffWho: f((id: string, host: string) => (id ? `operator ${id}${host ? ` (${host})` : ''}` : 'an operator'), (id, host) => (id ? `运营方 ${id}${host ? `（${host}）` : ''}` : '某个运营方')),
  /** `at` is when it can be executed (Unix seconds), or 0 when unknown. */
  cutoffProposed: f((who: string, at: number, tx: string) => `A forced cutoff was proposed on ${who}. The TapeRelay arbiter can execute it from ${at ? isoT(at) : '3 days after the proposal'}. Files on that node need other copies before then. Tx ${tx}`,
    (who, at, tx) => `${who} 已被提议强制截止。TapeRelay 仲裁方可在 ${at ? zhT(at) : '提议后 3 天'}起执行。在此之前，该节点上的文件需要在其他节点上有副本。交易 ${tx}`),
  cutoffExecuted: f((who: string, tx: string) => `The forced cutoff on ${who} was executed: the node is leaving TapeRelay now. Check your files on its other nodes. Tx ${tx}`,
    (who, tx) => `针对 ${who} 的强制截止已执行：该节点正在退出 TapeRelay。请检查你的文件在其他节点上的情况。交易 ${tx}`),
  cutoffCancelled: f((who: string, tx: string) => `The forced cutoff on ${who} was cancelled. Tx ${tx}`, (who, tx) => `针对 ${who} 的强制截止已取消。交易 ${tx}`),

  // ---------- billing (to one owner) ----------
  planPayOff: f((off: string) => `The plan was not bought: payments are off${off ? ` (${off})` : ''}. Nothing was charged. Your free file is still watched.`,
    (off) => `方案未购买：付款功能未开通${off ? `（${offZh(off)}）` : ''}。没有收取任何费用。你的免费文件仍在监测中。`),
  planRefused: f((reason: string) => `Payment for a plan was not taken: ${reason}.`, (reason) => `方案付款未被收取：${reasonZh(reason)}。`),
  planPaid: f((amount: number, plan: PlanId, app: string, until: number, tx: string) => `Paid: ${usd(amount)} for the ${PLANS[plan].name} plan of ${app}. Gris watches up to ${n0(PLANS[plan].cap)} files of this app until ${iso(until)}. Renew by signing again; there are no automatic charges. Transaction on X Layer: ${tx}`,
    (amount, plan, app, until, tx) => `已付款：${usd(amount)}，用于 ${app} 的${planName(plan, 'zh-CN')}方案。Gris 将监测此应用最多 ${n0(PLANS[plan].cap)} 个文件，直到 ${zhd(until)}。再签名一次即可续费；不会自动扣款。X Layer 上的交易：${tx}`),
  filePayOff: f((label: string, off: string) => `${label} was not added: payments are off${off ? ` (${off})` : ''}. Your free file is still watched.`,
    (label, off) => `${label} 未添加：付款功能未开通${off ? `（${offZh(off)}）` : ''}。你的免费文件仍在监测中。`),
  extraFile: f((label: string, free: string) => `${label} is an extra file: watching it costs ${PRICE_EN}, or choose the App plan (${PLANS.app.usd} USD₮0 for up to ${PLANS.app.cap} files). Your free file is ${free || 'already in use'}. Subscribe again from the Gris dashboard with the payment, one signature in your wallet.`,
    (label, free) => `${label} 是额外文件：监测它需要 ${PRICE_ZH}，或选择应用版方案（${PLANS.app.usd} USD₮0，最多 ${PLANS.app.cap} 个文件）。${free ? `你的免费文件是 ${free}` : '你的免费名额已被使用'}。请在 Gris 面板带上付款重新订阅，只需在钱包中签名一次。`),
  fileRefused: f((label: string, reason: string) => `Payment for ${label} was not taken, so it is not watched: ${reason}. Nothing was charged unless a tx hash is shown.`,
    (label, reason) => `${label} 的付款未被收取，因此没有监测它：${reasonZh(reason)}。除非显示了交易哈希，否则没有收取任何费用。`),
  filePaid: f((amount: number, label: string, until: number, tx: string) => `Paid: ${usd(amount)} for ${label}. Gris watches it until ${iso(until)}. Transaction on X Layer: ${tx}`,
    (amount, label, until, tx) => `已付款：${usd(amount)}，用于 ${label}。Gris 将监测它直到 ${zhd(until)}。X Layer 上的交易：${tx}`),
  capacityFull: f((label: string, max: number) => `${label} was not added: Gris is at capacity (${n0(max)} watched files). ${ASK_EN}`, (label, max) => `${label} 未添加：Gris 已达容量上限（${n0(max)} 个监测文件）。${ASK_ZH}`),
  freeWatching: f((label: string) => `Watching ${label}. This is your free file. Extra files cost ${PRICE_EN} each, or ${PLANS.app.usd} USD₮0 for up to ${PLANS.app.cap} files of this app.`,
    (label) => `正在监测 ${label}。这是你的免费文件。额外文件每个 ${PRICE_ZH}，或支付 ${PLANS.app.usd} USD₮0 监测此应用最多 ${PLANS.app.cap} 个文件。`),
  atCap: f((label: string, app: string, plan: 'app' | 'plus') => `${label} was not added: ${app} is at the cap of its ${PLANS[plan].name} plan (${n0(PLANS[plan].cap)} files). Nothing was charged. ${plan === 'app' ? `App Plus covers up to ${n0(PLANS.plus.cap)} files for ${PLANS.plus.usd} USD₮0.` : ASK_EN}`,
    (label, app, plan) => `${label} 未添加：${app} 已达到${planName(plan, 'zh-CN')}方案的上限（${n0(PLANS[plan].cap)} 个文件）。没有收取任何费用。${plan === 'app' ? `应用增强版支付 ${PLANS.plus.usd} USD₮0 可监测最多 ${n0(PLANS.plus.cap)} 个文件。` : ASK_ZH}`),
  underPlan: f((label: string, plan: 'app' | 'plus', inUse: number, until: number, unusedPersonal: boolean) => `Watching ${label} under the ${PLANS[plan].name} plan (${inUse} of ${n0(PLANS[plan].cap)} files, until ${iso(until)}).${unusedPersonal ? ' Your 2 USD₮0 payment was not used, so nothing was charged.' : ''}`,
    (label, plan, inUse, until, unusedPersonal) => `正在按${planName(plan, 'zh-CN')}方案监测 ${label}（已用 ${inUse}/${n0(PLANS[plan].cap)} 个文件，有效期至 ${zhd(until)}）。${unusedPersonal ? '你的 2 USD₮0 付款没有被使用，因此没有收取任何费用。' : ''}`),
  planEnded: f((plan: 'app' | 'plus', app: string, until: number, keep: string[], stopped: string[]) => `The ${PLANS[plan].name} plan of ${app} ended on ${iso(until)}. Gris still watches: ${keep.join(', ') || 'none'}. Stopped (${stopped.length}): ${stopped.join(', ') || 'none'}. Nothing was deleted. Pay again on the Gris dashboard to resume them.`,
    (plan, app, until, keep, stopped) => `${app} 的${planName(plan, 'zh-CN')}方案已于 ${zhd(until)} 到期。Gris 仍在监测：${keep.join('、') || '无'}。已停止监测（${stopped.length} 个）：${stopped.join('、') || '无'}。没有删除任何内容。在 Gris 面板再次付款即可恢复监测。`),
  planWarn: f((plan: 'app' | 'plus', app: string, until: number, inUse: number) => `The ${PLANS[plan].name} plan of ${app} ends on ${iso(until)} (${inUse} files watched). To keep them, sign again on the Gris dashboard before then. If not, Gris keeps your free file and any file paid on its own, and stops the rest; nothing is deleted.`,
    (plan, app, until, inUse) => `${app} 的${planName(plan, 'zh-CN')}方案将于 ${zhd(until)} 到期（当前监测 ${inUse} 个文件）。如需继续，请在此之前到 Gris 面板再次签名。否则，Gris 会继续监测你的免费文件和每个单独付费的文件，其余停止监测；不会删除任何内容。`),
  fileLapsed: f((label: string, until: number) => `Gris stopped watching ${label}: its 30 days ended on ${iso(until)}. Nothing was deleted. Pay ${PRICE_EN} on the Gris dashboard to watch it again.`,
    (label, until) => `Gris 已停止监测 ${label}：它的 30 天已于 ${zhd(until)} 结束。没有删除任何内容。在 Gris 面板支付 ${PRICE_ZH} 即可重新监测。`),
  fileWarn: f((label: string, until: number) => `${label}: paid watching ends on ${iso(until)}. To keep it, pay ${PRICE_EN} on the Gris dashboard before then. If not, Gris stops watching it; nothing is deleted.`,
    (label, until) => `${label}：付费监测将于 ${zhd(until)} 结束。如需继续，请在此之前到 Gris 面板支付 ${PRICE_ZH}。否则 Gris 将停止监测它；不会删除任何内容。`),

  // ---------- account, Telegram and test messages ----------
  unlinkReply: f((n: number) => `Unlinked ${n} Telegram chat(s). Watching continues.`, (n) => `已解除 ${n} 个 Telegram 聊天的绑定。监测照常继续。`),
  unlinkedByOwner: f((owner: string) => `This chat was unlinked by the owner of ${owner.replace(/\.tape$/, '')}.`, (owner) => `此聊天已被 ${owner.replace(/\.tape$/, '')} 的所有者解除绑定。`),
  tgPrefix: f((text: string) => `Gris: ${text}`, (text) => `Gris：${text}`),
  relayTest: f((names: string[]) => `Test from Gris: your subscription is active for ${names.join(', ')}. Real alerts arrive like this one when a watched file loses a copy or a node it uses is in trouble.`,
    (names) => `来自 Gris 的测试：你对 ${names.join('、')} 的订阅已生效。当被监测的文件丢失副本，或其使用的节点出现问题时，真实提醒会像这样发送。`),
  tgTest: f((files: string[]) => `Gris: test alert. This chat is linked for ${files.join(', ')}. Real alerts arrive like this one when a watched file loses a copy or a record, or a node it uses is in trouble.`,
    (files) => `Gris：测试提醒。此聊天已绑定 ${files.join('、')}。当被监测的文件丢失副本或记录，或其使用的节点出现问题时，真实提醒会像这样发送到这里。`),
};

/** The bot's replies. English unless Telegram's language_code for the sender starts with "zh". */
export const REPLIES_BY_LANG = {
  en: {
    linked: (files: string[]) => `Linked. You'll get Gris alerts for ${files.join(', ')} here. Send /stop to unlink.`,
    help: 'To link this chat, subscribe on the Gris dashboard with "Also alert me on Telegram" ticked, then tap Open in Telegram.',
    unknown: 'This link was not found in a signed Gris subscription. If you just subscribed, wait a minute and tap the link again.',
    expired: 'This link has expired (links last 30 minutes). Subscribe again on the Gris dashboard to get a new one.',
    used: 'This link was already used. Subscribe again on the Gris dashboard to get a new one.',
    stopped: 'Unlinked. This chat will get no more Gris alerts. Your TapeRelay inbox alerts are not changed.',
    notLinked: 'This chat is not linked to any Gris subscription.',
    status: (links: Array<{ owner: string; files: Array<{ label: string }> }>) => `This chat gets Gris alerts for:\n${links.map((l) => `${l.files.map((f) => f.label).join(', ')} (${l.owner.replace(/\.tape$/, '')})`).join('\n')}\nSend /stop to unlink.`,
  },
  'zh-CN': {
    linked: (files: string[]) => `已绑定。你将在这里收到 ${files.join('、')} 的 Gris 提醒。发送 /stop 可解除绑定。`,
    help: '要绑定此聊天，请在 Gris 面板订阅时勾选“同时通过 Telegram 提醒我”，然后点击“在 Telegram 中打开”。',
    unknown: '在已签名的 Gris 订阅中找不到这条链接。如果你刚刚订阅，请等一分钟后再点一次链接。',
    expired: '这条链接已过期（链接有效期 30 分钟）。请在 Gris 面板重新订阅以获取新链接。',
    used: '这条链接已被使用。请在 Gris 面板重新订阅以获取新链接。',
    stopped: '已解除绑定。此聊天将不再收到 Gris 提醒。你的 TapeRelay 收件箱提醒不受影响。',
    notLinked: '此聊天没有绑定任何 Gris 订阅。',
    status: (links: Array<{ owner: string; files: Array<{ label: string }> }>) => `此聊天会收到以下文件的 Gris 提醒：\n${links.map((l) => `${l.files.map((f) => f.label).join('、')}（${l.owner.replace(/\.tape$/, '')}）`).join('\n')}\n发送 /stop 可解除绑定。`,
  },
} as const;
export const replyLangOf = (languageCode: unknown): MsgLang => (String(languageCode ?? '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en');

/** Both languages of one message, for a sink to pick per owner. */
export type Both = { en: string; zh: string };
export function both<K extends keyof typeof M>(k: K, ...args: Parameters<(typeof M)[K]['en']>): Both {
  const m = M[k] as unknown as { en: (...a: unknown[]) => string; zh: (...a: unknown[]) => string };
  return { en: m.en(...args), zh: m.zh(...args) };
}
/** The text for one owner: Chinese only when their subscription said zh-CN and a Chinese text exists. */
export const textFor = (a: { text: string; zh?: string }, lang: MsgLang | undefined) => (lang === 'zh-CN' && a.zh ? a.zh : a.text);

// ---------- payment refusal reasons (src/watcher/payments.ts and the ledger's own guards) ----------

const REASONS: Array<[RegExp, (...m: string[]) => string]> = [
  [/^the amount is not a Gris plan \(2, 20 or 50 USD₮0\)$/, () => '该金额不对应任何 Gris 方案（2、20 或 50 USD₮0）'],
  [/^no EIP-3009 authorization in the payment$/, () => '付款中没有 EIP-3009 授权'],
  [/^not an x402 v2 payment$/, () => '不是 x402 v2 付款'],
  [/^wrong scheme or network \(needs exact on (.+)\)$/, (_, n) => `付款方式或网络错误（需要 ${n} 上的 exact 方式）`],
  [/^wrong token \(needs USD₮0 on X Layer\)$/, () => '代币错误（需要 X Layer 上的 USD₮0）'],
  [/^wrong recipient$/, () => '收款方错误'],
  [/^wrong amount \(needs (.+) USD₮0\)$/, (_, a) => `金额错误（需要 ${a} USD₮0）`],
  [/^bad validity window$/, () => '有效期无效'],
  [/^not valid yet$/, () => '尚未生效'],
  [/^expired \(the payment is valid for one hour after signing; sign again\)$/, () => '已过期（付款在签名后一小时内有效；请重新签名）'],
  [/^validity window longer than Gris accepts$/, () => '有效期超出 Gris 接受的范围'],
  [/^bad nonce$/, () => 'nonce 无效'],
  [/^the payment signature does not match its payer$/, () => '付款签名与付款人不符'],
  [/^this payment was already used \(same nonce\)$/, () => '这笔付款已被使用过（nonce 相同）'],
  [/^verify failed \((.*)\)$/s, (_, x) => `验证失败（${x}）`],
  [/^verify refused: (.*)$/s, (_, x) => `验证被拒绝：${x}`],
  [/^settle failed \((.*)\)$/s, (_, x) => `结算失败（${x}）`],
  [/^settle refused: (.*)$/s, (_, x) => `结算被拒绝：${x}`],
  [/^that settle transaction was already credited$/, () => '该结算交易已经入账'],
  [/^the settle transaction has no receipt on X Layer yet \(tx (\S+)\)$/, (_, t) => `该结算交易在 X Layer 上还没有回执（交易 ${t}）`],
  [/^the settle transaction failed on chain \(tx (\S+)\)$/, (_, t) => `该结算交易在链上执行失败（交易 ${t}）`],
  [/^no USD₮0 Transfer of the exact amount from the payer to Gris in that transaction \(tx (\S+)\)$/, (_, t) => `该交易中没有从付款人转给 Gris 的确切金额 USD₮0（交易 ${t}）`],
  [/^you already have (App Plus|App) until (\S+); (App Plus|App) would lower your cap, so it was not bought\. Nothing was charged$/,
    (_, a, d, b) => `你已有${PLAN_ZH[a]}方案，有效期至 ${d}；${PLAN_ZH[b]}会降低你的上限，因此没有购买。没有收取任何费用`],
  [/^Gris is at capacity \(([\d,]+) watched files across all apps\), so (.+) could not be served and was not (bought|paid for)\. Nothing was charged\. Above ([\d,]+) files, ask @tryGris on X\.$/s,
    (_, max, what, how) => `Gris 已达容量上限（所有应用共 ${max} 个监测文件），因此无法提供${PLAN_ZH[what] ? `${PLAN_ZH[what]}方案` : ` ${what} 的监测`}，${how === 'bought' ? '没有购买' : '没有收款'}。没有收取任何费用。${ASK_ZH}`],
];
/** A refusal reason in Chinese. An unknown reason (for example the facilitator's own code) is kept as it is. */
export function reasonZh(reason: string): string {
  for (const [re, fn] of REASONS) { const m = re.exec(reason); if (m) return fn(...(m as unknown as string[])); }
  return reason;
}
export { REASONS };
