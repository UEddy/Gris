# Chinese (zh-CN) review: every string, back-translated

Made by `npx tsx scripts/i18n-review.ts` from `src/i18n/site.ts`, `src/i18n/messages.ts` and
`docs/i18n/back-translations.json`. Terms follow `docs/i18n-glossary.md`. `test/i18n.test.ts` fails if a string has
no back-translation here.

## Still unsure (please read these first)

1. **"after a key delete"** (Risk countdowns, Unrecorded copy). The English is loose. The Chinese says what the TapeRelay
   rules say (whitepaper: a release signed with a developer key goes to the recycle bin for 7 days; a wallet-signed
   release is immediate): 用开发者密钥释放的，还会在回收站多留 7 天. It is more precise than the English, not different.
2. **Plan names.** Personal, App and App Plus are not on the never-translate list, so they are 个人版, 应用版 and
   应用增强版 everywhere in Chinese (site, receipts, refusals). If you want them kept as English brand names, it is a
   three-line change in each dictionary.
3. **"down"** is 宕机 (a node or grade that is down), the usual word in Chinese ops and crypto products. 离线 (offline)
   would be softer and would blur "down" with "not answering" (无响应).
4. **File verdicts.** Alive 完好, Thin 副本偏少, At risk 有风险, Down 不可用. Thin is a description, not a single
   word, because 单薄 or 偏少 alone would be unclear on the big verdict label.
5. **"dashboard"** in watcher and bot messages is 面板 (panel). Not 控制台, which is the word TapeRelay's whitepaper uses for its own
   console: "Gris 控制台" could be read as TapeRelay's console.
6. **Kept in Latin letters on purpose:** ms, KiB, MiB, GiB, UTC, ID, RPC, HTTP, HEAD, GET, POST, JSON, MCP, sha256,
   gas, nonce, the HTTP paths and code names (step(), circuitInfo(1), eth_call, history(), latest()), and the letters
   H, D, X in the proof grid (explained in its legend). These are written this way in Chinese technical products.
7. **Messages Gris does not write**: an unknown error from a node, an RPC or the payment facilitator (for example
   `insufficient_balance`) is shown as it came, after a Chinese lead-in. On-chain data (app titles, registry status)
   is shown as it is.
8. **Telegram's Start button.** Chinese Telegram clients label it 开始; the Chinese says 点“开始”. A client in English
   still shows START, which the instruction still matches in meaning.

Every amount, date, hash, address, plan cap and time limit was checked against the English in the back-translations
below; none differ. Safety-critical strings (payment terms, signing, unsubscribe, deletion countdowns, the "don't share
this link" warning) are also pinned by `test/i18n.test.ts`.

## Fixed in the second (review) pass

| Key | Before | After | Why |
|---|---|---|---|
| heroLede, metaDescription | 独立证明存储节点兑现了承诺 | 为存储节点是否兑现承诺，提供独立证明 | read as a claim that the nodes did keep it; the English offers proof of whether they do |
| findingSole | 就能扛过一次宕机 | 就能在节点宕机时保住 | "扛过" is too colloquial for a finding |
| netAddOne | 就多了一个能扛过宕机的副本 | 就能多一个在宕机时仍可用的副本 | same, and clearer |
| alH1 | 副本消失前 30 天就知道 | 副本消失前 30 天，你就会知道 | reads as a sentence, not a fragment |
| ocSub | 针对你所检查文件的应用 | 适用于你所检查文件所属的应用 | ambiguous about which app |
| wiH | 假如某个节点宕机？ | 如果某个节点宕机会怎样？ | a complete question |
| g4 | 最近 7 天 | 最近 7 天的记录 | "the last 7 days" needs a noun in Chinese |
| benchFoot | 给 relay2 评为健康 | 把 relay2 评为健康 | grammar |
| ftX | @tryGris（X） | 在 X 上关注 @tryGris | a link label, not a bracket |

## The site (src/i18n/site.ts)

| Key | English | 中文 | Back-translation | Same meaning |
|---|---|---|---|---|
| day | (template) | NaN年NaN月NaN日 | {date} as year/month/day in Chinese numerals (2026年11月27日) | ✓ |
| when | (template) | (template) | {date} {HH:MM} UTC, Chinese date order | ✓ |
| and |  and  |  和  | " and " | ✓ |
| listSep | ,  | 、 | enumeration comma 、 | ✓ |
| semi | ;  | ； | full-width semicolon ； | ✓ |
| bytes | {0} bytes | {0} 字节 | {0} bytes | ✓ |
| verdicts | healthy\|degraded\|down | 健康\|降级\|宕机 | healthy \| downgraded \| down (crashed) | ✓ |
| states | ok: healthy; missing: missing; taken-down: taken down for legal reasons (451); unreachable: node unreachable; size-mismatch: wrong size; hash-mismatch: corrupted (hash does not match); unreadable: listed but unreadable; recorded-unreadable: recorded but unreadable; unrecorded: present but not recorded (will be deleted) | ok: 健康; missing: 缺失; taken-down: 因法律原因下架（451）; unreachable: 节点无法连接; size-mismatch: 大小不符; hash-mismatch: 已损坏（哈希不符）; unreadable: 已列出但无法读取; recorded-unreadable: 有记录但无法读取; unrecorded: 仍在但未记录（将被删除） | healthy; missing; taken down for legal reasons (451); node cannot be connected; size does not match; damaged (hash does not match); listed but cannot be read; has a record but cannot be read; still there but not recorded (will be deleted) | ✓ |
| fileVerdict | Alive: Alive; Thin: Thin; At risk: At risk; Down: Down | Alive: 完好; Thin: 副本偏少; At risk: 有风险; Down: 不可用 | Alive: intact; Thin: copies on the low side; At risk: at risk; Down: unavailable | ✓ |
| checks5 | reachable\|recorded\|right size\|right bytes\|fast enough | 可达\|有记录\|大小正确\|字节正确\|速度达标 | reachable \| has a record \| size correct \| bytes correct \| speed up to standard | ✓ |
| roles | chunk: chunk; index: index; envelope: envelope; manifest: manifest | chunk: 块; index: 索引; envelope: 信封; manifest: 清单 | chunk: block; index: index; envelope: envelope; manifest: manifest | ✓ |
| roleLetter | chunk: B; index: I; envelope: E; manifest: M | chunk: 块; index: 索; envelope: 封; manifest: 单 | one-character column heads: block, index (索), envelope (封), manifest (单) | ✓ |
| title | Gris · the availability layer for decentralized storage | Gris · 去中心化存储的可用性层 | Gris · the availability layer of decentralized storage | ✓ |
| metaDescription | Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise. | Gris：去中心化存储的可用性层。为存储节点是否兑现承诺，提供独立证明。 | Gris: the availability layer of decentralized storage. Provides independent proof of whether storage nodes keep their promise. | ✓ |
| homeAria | Gris, home | Gris 首页 | Gris home page | ✓ |
| tagline | The availability layer for decentralized storage | 去中心化存储的可用性层 | The availability layer of decentralized storage | ✓ |
| navAria | Main | 主导航 | Main navigation | ✓ |
| navNetwork | Network | 网络 | Network | ✓ |
| navCheck | Check a link | 检查链接 | Check link | ✓ |
| navCheckShort | Check | 检查 | Check | ✓ |
| navNodes | Nodes | 节点 | Nodes | ✓ |
| navAlerts | Alerts | 提醒 | Alerts (reminders) | ✓ |
| themeAria | Switch light or dark | 切换浅色或深色 | Switch light or dark | ✓ |
| langAria | Switch to Chinese (中文) | 切换为英文（EN） | Switch to English (EN) | ✓ |
| pulseReading | Reading the nodes… | 正在读取节点… | Reading the nodes… | ✓ |
| pulse | {0} of {1} nodes answering | {1} 个节点中 {0} 个在线 | Of {1} nodes, {0} online | ✓ |
| pulseCut | cutoff proposed | 已提议强制截止 | Forced cutoff already proposed | ✓ |
| pulseNoCut | no cutoff proposed | 无强制截止提议 | No forced-cutoff proposal | ✓ |
| cellAbsent | not stored here | 不在此节点 | Not on this node | ✓ |
| cellUnchecked | not checked | 未检查 | Not checked | ✓ |
| lgOk | healthy | 健康 | healthy | ✓ |
| lgMissing | missing | 缺失 | missing | ✓ |
| lgTaken | taken down (451) | 已下架（451） | taken down (451) | ✓ |
| lgUnreachable | node unreachable | 节点无法连接 | node cannot be connected | ✓ |
| lgSize | wrong size or unreadable | 大小不符或无法读取 | size does not match or cannot be read | ✓ |
| lgHash | corrupted, or recorded but unreadable | 已损坏，或有记录但无法读取 | damaged, or has a record but cannot be read | ✓ |
| lgAbsent | not one of its nodes | 不是其节点 | not its node | ✓ |
| lgHashed | bytes hashed this round | 本轮已做哈希校验 | hash-checked this round | ✓ |
| lgLetters | I index · B block · E envelope | 索 索引 · 块 数据块 · 封 信封 | 索 index · 块 data block · 封 envelope | ✓ |
| lgSummary | What the squares mean | 方块含义 | Meaning of the squares | ✓ |
| matrixAria | {0} apps across {1} nodes | {0} 个应用分布在 {1} 个节点上 | {0} apps spread over {1} nodes | ✓ |
| findingLoading | Reading the network on X Layer | 正在读取 X Layer 上的网络 | Reading the network on X Layer | ✓ |
| findingSole | Live finding: {0} of {1} apps keep every copy of their files on one node, {2}. A second node would let their files survive an outage. See which | 实时发现：{1} 个应用中有 {0} 个把文件的全部副本放在同一个节点 {2} 上。再加一个节点，它们的文件就能在节点宕机时保住。查看是哪些 | Live finding: {0} of {1} apps put all copies of their files on the same node {2}. Add one more node and their files can be kept when a node goes down. See which ones | ✓ |
| findingAll | Live finding: every one of the {0} apps keeps its files on at least two nodes. | 实时发现：全部 {0} 个应用都把文件放在至少两个节点上。 | Live finding: all {0} apps put their files on at least two nodes. | ✓ |
| heroKicker | Built on TapeOut · graded on X Layer by circuit 1.2.449 | 基于 TapeOut 构建 · 由电路 1.2.449 在 X Layer 上评级 | Built on TapeOut · graded on X Layer by circuit 1.2.449 | ✓ |
| heroSpan | The availability layer for decentralized storage. | 去中心化存储的可用性层。 | The availability layer of decentralized storage. | ✓ |
| heroLede | Independent proof that storage nodes keep their promise. | 为存储节点是否兑现承诺，提供独立证明。 | Provides independent proof of whether storage nodes keep their promise. | ✓ |
| heroClaim | Why nothing else can catch it. When a node drops a file's record, it keeps serving the bytes for 30 days, then deletes them. Every keyless check says healthy until the file is gone. Only the owner's signed listing sees the gap, and Gris turns it into an alert and a one-signature repair. See it caught on mainnet | 为什么别的方法发现不了。节点一旦不再记录某个文件，仍会继续提供其字节 30 天，之后才删除。在文件消失之前，所有无密钥检查都显示健康。只有所有者签名查询的记录清单能看到这个缺口，Gris 会把它变成一条提醒，签名一次即可修复。看主网上的真实案例 | Why other methods cannot find it. Once a node no longer records a file, it still keeps serving its bytes for 30 days, and only then deletes them. Before the file disappears, all keyless checks show healthy. Only the record list the owner queries with a signature can see this gap; Gris turns it into an alert, and signing once repairs it. See the real case on mainnet | ✓ |
| btnCheck | Check a link | 检查链接 | Check link | ✓ |
| btnNetwork | See the network | 查看网络 | View network | ✓ |
| figCap | Each column is an app, each square a node that holds its files. | 每一列是一个应用，每个方块是存有其文件的一个节点。 | Each column is an app; each square is one node that stores its files. | ✓ |
| figCapHi |  The {0} highlighted columns have one square. | 高亮的 {0} 列只有一个方块。 | The {0} highlighted columns have only one square. | ✓ |
| nApps | {0} apps | {0} 个应用 | {0} apps | ✓ |
| step1T | Check | 检查 | Check | ✓ |
| step1 | Paste a share link. Gris lists every block of the file and asks each node for it, without a wallet or a key. | 粘贴一条分享链接。Gris 列出文件的每一块，并逐一向每个节点询问，无需钱包，也无需密钥。 | Paste a share link. Gris lists every block of the file and asks each node one by one, no wallet needed and no key needed. | ✓ |
| step2T | Grade | 评级 | Grade | ✓ |
| step2 | Each round, every node is graded by a TapeOut circuit on X Layer. Anyone can rerun the same rule and get the same grade. See the circuit and rerun it | 每一轮，每个节点都由 X Layer 上的一个 TapeOut 电路评级。任何人都能用同一规则重算，得到同样的评级。查看电路并亲自重算 | Every round, every node is graded by a TapeOut circuit on X Layer. Anyone can recompute with the same rule and get the same grade. View the circuit and recompute it yourself | ✓ |
| step3T | Warn | 提醒 | Alert | ✓ |
| step3 | When a copy goes missing, Gris tells the owner while the 30-day deletion clock still has time on it, and repair takes one signature. | 某个副本缺失时，Gris 会在 30 天删除倒计时结束前通知所有者，修复只需签名一次。 | When a copy is missing, Gris notifies the owner before the 30-day deletion countdown ends; repair needs only one signature. | ✓ |
| benchKicker | Mainnet, Nov 27 · same file, same node | 主网，11月27日 · 同一文件，同一节点 | Mainnet, November 27 · same file, same node | ✓ |
| benchH | A keyless check vs Gris. | 无密钥检查与 Gris 的对比。 | Comparison of a keyless check and Gris. | ✓ |
| benchSub | relay2 really released its record of gris-test.txt. Times are Lagos time, UTC+1. | relay2 确实释放了 gris-test.txt 的记录。时间为拉各斯时间（UTC+1）。 | relay2 really released the record of gris-test.txt. Times are Lagos time (UTC+1). | ✓ |
| benchAria | A keyless check compared with Gris on Nov 27 | 11月27日无密钥检查与 Gris 的对比 | Comparison of a keyless check and Gris on November 27 | ✓ |
| benchColKeyless | Keyless check, HEAD on relay2 | 无密钥检查（向 relay2 发 HEAD 请求） | Keyless check (sending HEAD requests to relay2) | ✓ |
| benchColGris | Gris, owner's signed check | Gris（所有者签名检查） | Gris (owner signed check) | ✓ |
| benchBefore | Before | 之前 | Before | ✓ |
| benchAll3 | all 3 blocks recorded | 3 块全部有记录 | all 3 blocks have records | ✓ |
| benchAfter | After the release, 14:24 | 释放之后，14:24 | After the release, 14:24 | ✓ |
| benchLooks | looks healthy | 看起来健康 | looks healthy | ✓ |
| benchThin | Thin. 3 of 3 blocks no longer recorded | 副本偏少。3 块中 3 块已不再记录 | Copies on the low side. 3 of 3 blocks no longer recorded | ✓ |
| benchSent | alert sent at 15:01 | 15:01 发出提醒 | alert sent at 15:01 | ✓ |
| benchOneSig | After one signature | 签名一次之后 | After signing once | ✓ |
| benchServed | still served | 仍可访问 | still accessible | ✓ |
| benchAlive | Alive. 3 claimed back | 完好。已认领回 3 块 | Intact. 3 blocks claimed back | ✓ |
| benchClear | all-clear at 16:01 | 16:01 解除提醒 | alert cleared at 16:01 | ✓ |
| benchFoot | A keyless monitor would have called this file healthy for 30 days, right up to the deletion. The hourly watcher graded relay2 healthy too, because it checks without the owner's key; that is why the signed check exists. | 无密钥监控会在这 30 天里一直认为文件健康，直到它被删除。每小时运行的监测服务同样把 relay2 评为健康，因为它检查时没有所有者的密钥；这正是需要签名检查的原因。 | A keyless monitor would consider the file healthy for these whole 30 days, until it is deleted. The hourly watcher service likewise rated relay2 healthy, because it checks without the owner's key; this is exactly why a signed check is needed. | ✓ |
| g1T | Check a link | 检查链接 | Check link | ✓ |
| g1Safe | Gris asks every node for every block of a public test file, with no wallet. About 15 seconds. | Gris 向每个节点询问一个公开测试文件的每一块，无需钱包，约 15 秒。 | Gris asks every node for every block of a public test file, no wallet needed, about 15 seconds. | ✓ |
| g1Plain | Paste any TapeRelay share link, or press "Try the TapeRelay whitepaper" on that page. No wallet, about 15 seconds. | 粘贴任意 TapeRelay 分享链接，或在该页面点击“试试 TapeRelay 白皮书”。无需钱包，约 15 秒。 | Paste any TapeRelay share link, or click "Try the TapeRelay whitepaper" on that page. No wallet needed, about 15 seconds. | ✓ |
| g1CtaSafe | Check the test file | 检查测试文件 | Check the test file | ✓ |
| g1CtaPlain | Open the checker | 打开检查器 | Open the checker | ✓ |
| g2T | See the nodes | 查看节点 | View nodes | ✓ |
| g2 | The five TapeRelay nodes, graded every hour on X Layer, read from the scorecard contract. | 五个 TapeRelay 节点，每小时在 X Layer 上评级一次，数据读自评分合约。 | Five TapeRelay nodes, graded once every hour on X Layer, data read from the scorecard contract. | ✓ |
| g2Cta | Node scorecards | 节点评分 | Node scores | ✓ |
| g3T | Prove the circuit | 验证电路 | Verify the circuit | ✓ |
| g3 | Run all 128 cases of the grading circuit through X Layer and compare each one. One click. | 把评级电路的全部 128 种情况在 X Layer 上跑一遍，逐一比对。只需点一下。 | Run all 128 cases of the grading circuit on X Layer and compare one by one. Only one click. | ✓ |
| g3Cta | Prove every case | 验证全部情况 | Verify all cases | ✓ |
| g4T | Read a node page | 查看节点页面 | View a node page | ✓ |
| g4 | One node: its grade, latency, the last 7 days and the transaction of its latest write. | 单个节点：评级、延迟、最近 7 天的记录，以及最近一次写入的交易。 | A single node: grade, latency, the records of the last 7 days, and the transaction of the most recent write. | ✓ |
| g5T | What owners get | 所有者能得到什么 | What owners can get | ✓ |
| g5 | Alerts in their TapeRelay inbox and on Telegram, repair with one signature, and plans from free to App Plus. | 在 TapeRelay 收件箱和 Telegram 收到提醒，签名一次即可修复，方案从免费到应用增强版。 | Receive alerts in the TapeRelay inbox and on Telegram, repair with one signature, plans from free to App Plus (应用增强版). | ✓ |
| g5Cta | Alerts and plans | 提醒与方案 | Alerts and plans | ✓ |
| startH | Start here | 从这里开始 | Start here | ✓ |
| noWallet | no wallet needed | 无需钱包 | no wallet needed | ✓ |
| theGuide | the guide | 指南 | guide | ✓ |
| guideH | Five minutes, no wallet. | 五分钟，无需钱包。 | Five minutes, no wallet needed. | ✓ |
| guideLede | Everything below runs in this page and reads X Layer directly. Owners sign only for their own files; you don't need to. | 以下所有操作都在本页运行，直接读取 X Layer。只有所有者才需要为自己的文件签名，你不需要。 | All operations below run in this page and read X Layer directly. Only owners need to sign for their own files; you do not need to. | ✓ |
| faqH | Questions | 常见问题 | Frequently asked questions | ✓ |
| faq1Q | What does Gris check? | Gris 检查什么？ | What does Gris check? | ✓ |
| faq1A | Every object of a file (its index and its blocks) on every node its app names: is it there, is it the right size, and for a sample of blocks, do the bytes hash to their names. With the owner's signature it also checks whether each node still records them. | 文件的每个对象（索引和每一块），覆盖其应用指定的每个节点：对象在不在、大小对不对；对抽样的块，还核对字节的哈希是否与名称一致。有所有者签名时，还会检查每个节点是否仍记录着它们。 | Every object of the file (the index and every block), covering every node its app specifies: whether the object is there and whether the size is right; for sampled blocks it also checks whether the hash of the bytes matches the name. With the owner's signature it also checks whether every node still records them. | ✓ |
| faq2Q | Why can't a normal check see a dropped record? | 为什么普通检查看不到被删掉的记录？ | Why can't a normal check see a deleted record? | ✓ |
| faq2A | A node keeps serving bytes for 30 days after it stops recording them, so a download still works. Only the owner's signed listing shows the missing record. I verified this on mainnet. | 节点停止记录某些字节后，还会继续提供它们 30 天，所以下载照样能成功。只有所有者签名查询的记录清单才能显示缺失的记录。我已在主网上验证过这一点。 | After a node stops recording some bytes, it keeps serving them for 30 days, so downloads still succeed. Only the record list the owner queries with a signature can show the missing record. I have verified this on mainnet. | ✓ |
| faq3Q | Who grades the nodes, and can I verify it? | 谁给节点评级？我能自己验证吗？ | Who grades the nodes? Can I verify it myself? | ✓ |
| faq3A | Every hour the watcher sends five yes-or-no checks per node to the scorecard contract on X Layer. The contract asks the TapeOut circuit 1.2.449 for the grade. You can rerun the circuit on the Circuit page, with no wallet. | 监测服务每小时把每个节点的五项是非检查结果发送到 X Layer 上的评分合约。合约向 TapeOut 电路 1.2.449 请求评级。你可以在电路页面上自己重算，无需钱包。 | Every hour the watcher service sends each node's five yes/no check results to the scorecard contract on X Layer. The contract asks TapeOut circuit 1.2.449 for the grade. You can recompute it yourself on the Circuit page, no wallet needed. | ✓ |
| faq4Q | Is my file key sent anywhere? | 我的文件密钥会被发送出去吗？ | Will my file key be sent out? | ✓ |
| faq4A | No. The key after #k= in a share link stays in your browser: browsers never send the part after # to a server, and this page only uses it to open the file index locally. The nodes are asked for blocks by their hashes. | 不会。分享链接中 #k= 后面的密钥只留在你的浏览器里：浏览器从不把 # 后面的部分发给服务器，本页只用它在本地打开文件索引。向节点请求块时，用的是块的哈希。 | No. The key after #k= in a share link stays only in your browser: browsers never send the part after # to a server, and this page uses it only to open the file index locally. When requesting blocks from nodes, the block's hash is used. | ✓ |
| faq5Q | What does it cost? | 收费多少？ | How much does it cost? | ✓ |
| faq5A | Checking a link is free, always. Watching: 1 file per app is free; then Personal is 2 USD₮0 per extra file per 30 days, App is 20 USD₮0 per 30 days for up to 100 files, and App Plus is 50 USD₮0 per 30 days for up to 1,000 files (above that, ask @tryGris). You pay with one signature in your wallet (x402 through OKX's facilitator on X Layer; no gas), and renew by signing again: there are no automatic charges. Three days before a plan or a paid file runs out Gris warns you; then it keeps your free file and any file paid on its own, and stops the rest. Nothing is ever deleted. | 检查链接永远免费。监测：每个应用 1 个文件免费；之后，个人版每个额外文件每 30 天 2 USD₮0，应用版每 30 天 20 USD₮0、最多 100 个文件，应用增强版每 30 天 50 USD₮0、最多 1,000 个文件（更多请联系 @tryGris）。付款只需在钱包里签名一次（通过 OKX 在 X Layer 上的 x402 结算服务，无需 gas），续费就是再签一次：不会自动扣款。方案或单独付费的文件到期前三天，Gris 会提醒你；到期后，Gris 继续监测你的免费文件和每个单独付费的文件，其余停止监测。任何内容都不会被删除。 | Checking links is free forever. Watching: 1 file per app is free; after that, Personal is 2 USD₮0 per extra file per 30 days, App is 20 USD₮0 per 30 days for at most 100 files, App Plus is 50 USD₮0 per 30 days for at most 1,000 files (for more, contact @tryGris). Paying needs only one signature in your wallet (through OKX's x402 settlement service on X Layer, no gas needed); renewing is signing once more: there are no automatic deductions. Three days before a plan or a separately paid file expires, Gris reminds you; after expiry, Gris keeps watching your free file and each separately paid file, and stops watching the rest. No content will ever be deleted. | ✓ |
| faq6Q | Can I get alerts on Telegram? | 能在 Telegram 上收到提醒吗？ | Can I receive alerts on Telegram? | ✓ |
| faq6A | Yes. When you subscribe, tick "Also alert me on Telegram", sign once, then tap Open in Telegram and Start in @tryGrisbot. The link works once, for 30 minutes, and only for a subscription your own circuit signed. Don't share it: whoever opens it first gets your alerts. If a link reached someone else, press Unlink all Telegram chats on the Alerts page: one signature removes every chat linked to your app, and watching continues. In a chat, /status shows what that chat gets and /stop unlinks it. Gris stores the chat id and your file hashes, never a share-link key. | 可以。订阅时勾选“同时通过 Telegram 提醒我”，签名一次，然后点击“在 Telegram 中打开”，再在 @tryGrisbot 中点“开始”。该链接只能使用一次，有效期 30 分钟，且只对你自己的电路签名的订阅有效。请勿分享：谁先打开，谁就会收到你的提醒。如果链接落到了别人手里，请在提醒页面点击“解除所有 Telegram 绑定”：签名一次即可移除与你应用绑定的所有聊天，监测照常继续。在聊天中，/status 显示该聊天会收到哪些提醒，/stop 解除该聊天的绑定。Gris 只保存聊天 ID 和你的文件哈希，从不保存分享链接的密钥。 | Yes. When subscribing, tick "Also alert me through Telegram", sign once, then click "Open in Telegram", then in @tryGrisbot tap "Start". The link can be used only once, is valid for 30 minutes, and only works for a subscription signed by your own circuit. Do not share it: whoever opens it first will receive your alerts. If the link fell into someone else's hands, click "Unlink all Telegram chats" on the Alerts page: signing once removes all chats linked to your app, and watching continues as usual. In a chat, /status shows which alerts that chat will receive, /stop unlinks that chat. Gris stores only the chat ID and your file hashes, never the key of a share link. | ✓ |
| faq7Q | Do I need a wallet? | 需要钱包吗？ | Is a wallet needed? | ✓ |
| faq7A | Not to check a link, see the network or read the grades. Only the owner's own actions (the signed record check, repair and alerts) ask the owner's wallet to sign, and Gris never holds a key. | 检查链接、查看网络、阅读评级都不需要。只有所有者自己的操作（签名记录检查、修复和提醒）才会请所有者的钱包签名，Gris 从不持有任何密钥。 | Checking links, viewing the network and reading grades need none. Only the owner's own operations (signed record check, repair and alerts) ask the owner's wallet to sign, and Gris never holds any key. | ✓ |
| faq8Q | What can agents do? | 智能体能做什么？ | What can agents do? | ✓ |
| faq8A | Ask questions through a read-only MCP server with four tools: check_link, node_scorecards, network_coverage and cutoff_status. An agent cannot sign, repair, subscribe or hold a key through it. | 通过一个只读的 MCP 服务器提问，它有四个工具：check_link、node_scorecards、network_coverage 和 cutoff_status。智能体无法通过它签名、修复、订阅或持有密钥。 | Ask questions through a read-only MCP server; it has four tools: check_link, node_scorecards, network_coverage and cutoff_status. Agents cannot sign, repair, subscribe or hold keys through it. | ✓ |
| faq9Q | What happens if a node is down? | 节点宕机了会怎样？ | What happens if a node goes down? | ✓ |
| faq9A | Its row turns red, and the check says how many healthy copies are left. On the scorecard, one failed round is degraded and three in a row is down. Nodes do not copy to each other, so an app whose files are only on that node cannot reach them until it is back. | 它所在的行会变红，检查结果会显示还剩几个健康副本。在评分合约里，失败一轮为降级，连续三轮失败为宕机。节点之间不会互相复制，所以文件只存在该节点上的应用，在节点恢复前无法访问这些文件。 | Its row turns red, and the check result shows how many healthy copies remain. In the scorecard contract, one failed round is downgraded, three consecutive failed rounds is down. Nodes do not copy to each other, so an app whose files exist only on that node cannot access those files before the node recovers. | ✓ |
| faq10Q | Is the site centralised? | 这个网站是中心化的吗？ | Is this website centralized? | ✓ |
| faq10A | The canonical site is served from chain on DeWEB, at 1-2-449.tapekit.org. tryGris (trygris.vercel.app) is a fast mirror with byte-identical files, checked by sha256 against the copy on chain. The only always-on part is the watcher, and it holds no user keys. | 正式站点通过 DeWEB 从链上提供，地址是 1-2-449.tapekit.org。tryGris（trygris.vercel.app）是一个快速镜像站，文件逐字节相同，并按 sha256 与链上副本比对。唯一常驻运行的部分是监测服务，它不持有任何用户密钥。 | The official site is served from the chain through DeWEB, at 1-2-449.tapekit.org. tryGris (trygris.vercel.app) is a fast mirror site, with byte-identical files, compared by sha256 with the copy on chain. The only part that runs permanently is the watcher service, and it holds no user keys. | ✓ |
| faq11Q | Who built it? | 谁开发的？ | Who developed it? | ✓ |
| faq11A | One developer, UEddy, alone, for the X Layer TapeOut Accelerate hackathon. Updates on X: @tryGris. | 由开发者 UEddy 一人独立完成，参加 X Layer TapeOut Accelerate 黑客松。最新动态请关注 X：@tryGris。 | Completed independently by one developer, UEddy, entering the X Layer TapeOut Accelerate hackathon. For the latest news follow X: @tryGris. | ✓ |
| netKicker | Network resilience | 网络韧性 | Network resilience | ✓ |
| netLoading | Reading the network… | 正在读取网络… | Reading the network… | ✓ |
| netH1Sole | {0} apps keep every copy on {1}. | {0} 个应用把全部副本都放在 {1} 上。 | {0} apps put all copies on {1}. | ✓ |
| netH1All | Every app keeps at least two copies. | 每个应用都至少保存两个副本。 | Every app keeps at least two copies. | ✓ |
| netOnly | files on {0} only | 文件仅在 {0} 上 | files only on {0} | ✓ |
| netAddOne | Adding one more node to its discovery file gives it a copy that survives an outage. | 在它的发现文件中再加一个节点，就能多一个在宕机时仍可用的副本。 | Add one more node in its discovery file and it can have one more copy that is still available during an outage. | ✓ |
| netLede | Most of the {0} TapeRelay apps spread their files over two or three nodes, so a node going down costs them one copy, not their files.  | {0} 个 TapeRelay 应用中，大多数把文件分散在两到三个节点上，所以一个节点宕机只会让它们少一个副本，而不会丢失文件。 | Of {0} TapeRelay apps, most spread their files over two to three nodes, so one node going down only costs them one copy, and does not lose files. | ✓ |
| netLedeSole | These {0} depend on a single node. | 这 {0} 个应用只依赖单一节点。 | These {0} apps depend on a single node only. | ✓ |
| netNodesH | Nodes | 节点 | Nodes | ✓ |
| netNodesSub | live from each node and the TapeRelay registry | 实时读取自各节点和 TapeRelay 注册表 | read live from each node and the TapeRelay registry | ✓ |
| netFoot | Read from the discovery file of every TapeOut circuit on X Layer ({0} circuits on {1} processors) at {2} UTC. Names are each app's on-chain site title.  | 读取自 X Layer 上每个 TapeOut 电路的发现文件（{1} 个处理器上的 {0} 个电路），时间 {2} UTC。名称是各应用在链上的站点标题。 | Read from the discovery file of every TapeOut circuit on X Layer ({0} circuits on {1} processors), time {2} UTC. Names are each app's site title on chain. | ✓ |
| netRecount | Recount from chain now | 立即从链上重新统计 | Recount from the chain now | ✓ |
| netCounting | Counting every circuit on chain… | 正在统计链上的每个电路… | Counting every circuit on the chain… | ✓ |
| netRecountFail | Could not recount: {0} | 无法重新统计：{0} | Cannot recount: {0} | ✓ |
| baH | Before and after, for these {0} | 这 {0} 个应用：之前与之后 | These {0} apps: before and after | ✓ |
| baSub | live data, and one change | 实时数据，只改一处 | live data, change only one place | ✓ |
| baToday | Today | 现在 | Now | ✓ |
| baOneNode | 1 node: {0} | 1 个节点：{0} | 1 node: {0} | ✓ |
| baDark | If {0} goes down, {1} apps go dark: no node has a copy of their files. | 如果 {0} 宕机，{1} 个应用将无法访问：没有任何节点存有它们文件的副本。 | If {0} goes down, {1} apps will be inaccessible: no node holds a copy of their files. | ✓ |
| baWith | With one more node | 多一个节点 | One more node | ✓ |
| baTwo | 2 nodes | 2 个节点 | 2 nodes | ✓ |
| baAfterOk | If {0} goes down, all {1} survive on the other node. And Gris alerts the owner before a copy is deleted. | 如果 {0} 宕机，全部 {1} 个应用的文件都能保住，因为另一个节点上还有副本。而且 Gris 会在副本被删除前提醒所有者。 | If {0} goes down, all {1} apps' files can be kept (both apps' files / this app's file), because there is still a copy on the other node. And Gris alerts the owner before a copy is deleted. | ✓ |
| baAfterLost | If {0} goes down, {1} apps still go dark. And Gris alerts the owner before a copy is deleted. | 如果 {0} 宕机，仍有 {1} 个应用无法访问。而且 Gris 会在副本被删除前提醒所有者。 | If {0} goes down, {1} apps are still inaccessible. And Gris alerts the owner before a copy is deleted. | ✓ |
| baFoot | The change is one line in each app's discovery file, made by its owner.  | 这个改动只是每个应用发现文件里的一行，由其所有者完成。 | This change is only one line in each app's discovery file, done by its owner. | ✓ |
| baShow | Show {0} in the what-if below | 在下方的假设分析中查看 {0} | View {0} in the what-if analysis below | ✓ |
| wiNone | If {0} goes down, no app is affected. | 如果 {0} 宕机，没有应用受影响。 | If {0} goes down, no app is affected. | ✓ |
| wiSay | If {0} goes down, {1} apps lose every copy, {2} apps keep a single copy, and the rest keep two or more. | 如果 {0} 宕机，{1} 个应用失去全部副本，{2} 个应用只剩一个副本，其余应用仍有两个或更多副本。 | If {0} goes down, {1} apps lose all copies, {2} apps have only one copy left, the remaining apps still have two or more copies. | ✓ |
| wiH | What if a node goes down? | 如果某个节点宕机会怎样？ | What happens if a node goes down? | ✓ |
| wiPick | Pick a node | 选择节点 | Choose node | ✓ |
| wiLose | lose every copy | 失去全部副本 | lose all copies | ✓ |
| wiOne | keep one copy | 只剩一个副本 | only one copy left | ✓ |
| wiTwo | keep two or more | 保有两个或更多 | keep two or more | ✓ |
| wiNote | Nodes do not copy to each other: a file is only on the nodes its app named, so this is the whole picture. | 节点之间不会互相复制：文件只存在于其应用指定的节点上，所以这就是全部情况。 | Nodes do not copy to each other: files exist only on the nodes their app specifies, so this is the whole picture. | ✓ |
| depApp | app | 应用 | app | ✓ |
| depIf | if {0} goes down | 若 {0} 宕机 | if {0} goes down | ✓ |
| depNot | not affected | 不受影响 | not affected | ✓ |
| depLoses | loses every copy | 失去全部副本 | loses all copies | ✓ |
| depOne | one copy left | 剩一个副本 | one copy left | ✓ |
| depLeft | {0} copies left | 剩 {0} 个副本 | {0} copies left | ✓ |
| ntNode | Node | 节点 | Node | ✓ |
| ntNow | Now | 当前 | Current | ✓ |
| ntReg | Registry | 注册表 | Registry | ✓ |
| ntApps | Apps that name it | 指定它的应用 | Apps that specify it | ✓ |
| ntChecking | checking | 检查中 | checking | ✓ |
| ntAnswering | answering | 在线 | online | ✓ |
| ntNotAnswering | not answering | 无响应 | no response | ✓ |
| ntCutoff | cutoff proposed, executable {0} | 已提议强制截止，{0} 起可执行 | forced cutoff proposed, executable from {0} | ✓ |
| ntGood | in good standing | 状态良好 | in good status | ✓ |
| ntOp | op {0} | 运营方 {0} | operator {0} | ✓ |
| stepsLoad | Reading the link\|Finding its nodes on X Layer\|Opening the file index\|Checking every block on every node\|Reading package dates from the payment contract | 读取链接\|在 X Layer 上查找其节点\|打开文件索引\|在每个节点上检查每一块\|从付款合约读取套餐日期 | Read link \| Find its nodes on X Layer \| Open file index \| Check every block on every node \| Read package dates from the payment contract | ✓ |
| ckKicker | Share-link checker | 分享链接检查器 | Share link checker | ✓ |
| ckH1 | Is this link still alive? | 这条链接还能用吗？ | Can this link still be used? | ✓ |
| ckLede | Paste a TapeRelay share link. Gris lists every block of the file and asks each node for it. No wallet. The key in your link stays in this page. | 粘贴一条 TapeRelay 分享链接。Gris 会列出文件的每一块，并逐一向每个节点询问。无需钱包。链接中的密钥只留在本页。 | Paste a TapeRelay share link. Gris will list every block of the file and ask each node one by one. No wallet needed. The key in the link stays only in this page. | ✓ |
| ckLabel | Share link | 分享链接 | Share link | ✓ |
| ckBtn | Check the link | 检查链接 | Check link | ✓ |
| ckExample | Try the TapeRelay whitepaper | 试试 TapeRelay 白皮书 | Try the TapeRelay whitepaper | ✓ |
| ckHashHint | A public manifest hash works too, with its app: hash@1.2.0 | 也可以用公开清单哈希，并附上其应用：哈希@1.2.0 | A public manifest hash can also be used, with its app attached: hash@1.2.0 | ✓ |
| ckEmpty | Nothing checked yet. The result shows one row per node and one square per block. | 还没有检查任何链接。结果会为每个节点显示一行，为每一块显示一个方块。 | No link checked yet. The result shows one row for each node and one square for each block. | ✓ |
| ckFail | Could not check this link. | 无法检查这条链接。 | Cannot check this link. | ✓ |
| ckNotLink | Paste a share link. A circuit name shows its nodes on the Network page; a manifest hash needs its circuit, like hash@1.2.0. | 请粘贴一条分享链接。电路名称可在网络页面查看其节点；清单哈希需要附上其电路，例如 哈希@1.2.0。 | Please paste a share link. A circuit name can show its nodes on the Network page; a manifest hash needs its circuit attached, for example hash@1.2.0. | ✓ |
| ckAllOk | Every block is on all {0} of its nodes, at the right size, and the bytes checked this round hash to their names. | 每一块都在其全部 {0} 个节点上，大小正确，本轮抽查的字节与其哈希名称一致。 | Every block is on all {0} of its nodes, size correct, and the bytes spot-checked this round match their hash names. | ✓ |
| ckPartial | {0} healthy copies of {1}. {2}. | {1} 个副本中有 {0} 个健康。{2}。 | {0} of {1} copies healthy. {2}. | ✓ |
| ckProblem | {0}: {1} | {0}：{1} | {0}: {1} | ✓ |
| ckCellTitle | {0} {1}… on {2}: {3} | {0} {1}…（{2}）：{3} | {0} {1}… ({2}): {3} | ✓ |
| ckIsNode | one of its nodes | 其节点之一 | one of its nodes | ✓ |
| ckNotNode | not one of its nodes | 非其节点 | not its node | ✓ |
| ckFile | File | 文件 | File | ✓ |
| ckSize | Size | 大小 | Size | ✓ |
| ckObjects | Blocks and index | 块与索引 | Blocks and index | ✓ |
| ckNObjects | {0} objects | {0} 个对象 | {0} objects | ✓ |
| ckApp | App | 应用 | App | ✓ |
| ckKind | Kind | 类型 | Type | ✓ |
| ckEncrypted | encrypted | 加密 | encrypted | ✓ |
| ckPublic | public | 公开 | public | ✓ |
| ckMapH | Coverage map | 覆盖图 | Coverage map | ✓ |
| ckHashed | {0} of {1} objects fully hashed this round | 本轮完整哈希校验了 {1} 个对象中的 {0} 个 | this round fully hash-checked {0} of {1} objects | ✓ |
| cdExpired | package expired on {0} | 套餐已于 {0} 到期 | package expired on {0} | ✓ |
| cdExpires | package expires on {0} ({1} days) | 套餐将于 {0} 到期（还剩 {1} 天） | package will expire on {0} ({1} days left) | ✓ |
| cdFree | Free 5 GiB only, which does not expire. | 仅有免费的 5 GiB，不会到期。 | Only the free 5 GiB, which does not expire. | ✓ |
| cdUnknown | Package date could not be read. | 无法读取套餐日期。 | Cannot read the package date. | ✓ |
| cdDays | {0}d | {0}天 | {0} days | ✓ |
| cdNoDate | no date | 无日期 | no date | ✓ |
| cdH | Risk countdowns | 风险倒计时 | Risk countdowns | ✓ |
| cdSub | deletion rules from the developer guide | 删除规则出自开发者指南 | deletion rules come from the developer guide | ✓ |
| cdQuota | Over quota | 超出配额 | Over quota | ✓ |
| cdQuotaW | 90 days after an app goes over its space, the newest records are removed. Usage needs the owner's signature. | 应用超出空间 90 天后，最新的记录会被移除。查看用量需要所有者签名。 | 90 days after an app goes over its space, the newest records are removed. Viewing usage needs the owner's signature. | ✓ |
| ownerOnly | owner only | 仅限所有者 | owner only | ✓ |
| cdUnrec | Unrecorded copy | 未记录的副本 | Unrecorded copy | ✓ |
| cdUnrecW | Bytes no longer recorded are deleted after 30 days ({0} more in the recycle bin after a key delete). Needs the owner's listing. | 不再被记录的字节会在 30 天后删除（用开发者密钥释放的，还会在回收站多留 {0} 天）。需要所有者的记录清单。 | Bytes no longer recorded are deleted after 30 days (those released with a developer key stay {0} more days in the recycle bin). Needs the owner's record list. | ✓ |
| rpH | Repair | 修复 | Repair | ✓ |
| rpFrom | Restore {0} from {1}, which still has every block. | 从仍有全部块的 {1} 恢复 {0}。 | Restore {0} from {1}, which still has all blocks. | ✓ |
| rpWait | Restore {0} once a node with every block is found. | 找到一个拥有全部块的节点后，恢复 {0}。 | After a node that has all blocks is found, restore {0}. | ✓ |
| rpHow | Repair asks the node to re-record bytes it still holds, then copies what is missing. No fee and no transaction: the proof is the nodes' own answers. | 修复会请节点重新记录它仍持有的字节，再把缺失的部分复制过去。没有费用，也没有交易：证据就是节点自己的应答。 | Repair asks the node to re-record the bytes it still holds, then copies the missing part over. No fee, and no transaction: the evidence is the nodes' own answers. | ✓ |
| rpBtn | Repair with my signature | 用我的签名修复 | Repair with my signature | ✓ |
| rpOff | Turns on with signed checks. Only the app's owner can sign. | 开启签名检查后可用。只有应用的所有者才能签名。 | Available after signed checks are turned on. Only the app's owner can sign. | ✓ |
| recH | Records | 记录 | Records | ✓ |
| recServes | Every node serves the bytes.  | 每个节点都在提供这些字节。 | Every node is serving these bytes. | ✓ |
| recWhy | A node keeps serving bytes for 30 days after it stops recording them, so only the app's owner can see a dropped record: sign once to list what {0}'s nodes still record. | 节点停止记录后，仍会继续提供字节 30 天，所以只有应用的所有者才能看到被删掉的记录：签名一次，即可列出 {0} 的节点仍在记录哪些内容。 | After a node stops recording, it keeps serving bytes for 30 days, so only the app's owner can see a deleted record: sign once and you can list what {0}'s nodes are still recording. | ✓ |
| recBtn | Check records with my signature | 用我的签名检查记录 | Check records with my signature | ✓ |
| recKey | Only the app's owner can sign. Your key stays in your wallet. | 只有应用的所有者才能签名。你的密钥始终留在钱包里。 | Only the app's owner can sign. Your key always stays in the wallet. | ✓ |
| ndKicker | Node scorecards | 节点评分 | Node scores | ✓ |
| ndChainSub | Graded on chain by TapeOut circuit #{0}. {1} epochs since the watcher started: {2} written, {3} missed and shown empty. | 由 TapeOut 电路 #{0} 在链上评级。监测服务启动以来共 {1} 个周期：已写入 {2} 个，{3} 个缺失、显示为空。 | Graded on chain by TapeOut circuit #{0}. Since the watcher service started, {1} epochs in total: {2} written, {3} missing and shown empty (or: none missing). | ✓ |
| ndLoadingSub | Reading the on-chain scorecard on X Layer. Grades come only from it. | 正在读取 X Layer 上的链上评分合约。评级只来自这里。 | Reading the on-chain scorecard contract on X Layer (attempt {0}/{1}). Grades come only from here. | ✓ |
| ndFailedSub | The on-chain scorecard could not be read just now ({0} tries over both RPCs: {1}). Grades come only from the scorecard, never from one browser round, so none is shown. The latencies below are this browser's own, for information.  | 暂时无法读取链上评分合约（两个 RPC 共尝试 {0} 次：{1}）。评级只来自评分合约，绝不来自浏览器的单轮检查，所以这里不显示评级。下方延迟是本浏览器自己测得的，仅供参考。 | Temporarily cannot read the on-chain scorecard contract (two RPCs, {0} attempts in total: {1}). Grades come only from the scorecard contract, never from one browser round, so no grade is shown here. The latencies below are measured by this browser itself, for reference only. | ✓ |
| ndRetry | Try again | 重试 | Retry | ✓ |
| ndNoScore | No scorecard is configured, so there are no grades. Grades come only from the on-chain scorecard. The latencies below are this browser's own. | 未配置评分合约，因此没有评级。评级只来自链上评分合约。下方延迟是本浏览器自己测得的。 | No scorecard contract configured, so there are no grades. Grades come only from the on-chain scorecard contract. The latencies below are measured by this browser itself. | ✓ |
| ndOf | {0} of {1} | {0}/{1} | {0}/{1} | ✓ |
| ndHealthy | healthy | 健康 | healthy | ✓ |
| ndReading | reading the scorecard… | 正在读取评分合约… | reading the scorecard contract… | ✓ |
| ndNoGrade | No grade | 暂无评级 | No grade yet | ✓ |
| ndHow | How the grade is made: the circuit, and rerun it yourself | 评级如何得出：查看电路，并亲自重算 | How the grade is obtained: view the circuit, and recompute it yourself | ✓ |
| ndColNode | Node | 节点 | Node | ✓ |
| ndColGrade | Grade | 评级 | Grade | ✓ |
| ndColRounds | Healthy rounds | 健康轮次占比 | Share of healthy rounds | ✓ |
| ndColLatBrowser | Latency, this browser | 延迟（本浏览器） | Latency (this browser) | ✓ |
| ndColLat | Latency | 延迟 | Latency | ✓ |
| ndColObjects | Objects | 对象 | Objects | ✓ |
| ndColEpochs | Epochs, oldest left | 周期（最早在左） | Epochs (earliest on the left) | ✓ |
| ndInboxTitle | keeps unread inbox messages {0} days | 未读收件箱消息保留 {0} 天 | unread inbox messages kept {0} days | ✓ |
| ndInbox | inbox {0} d | 收件箱 {0} 天 | inbox {0} days | ✓ |
| ndNoRecord | no record | 无记录 | no record | ✓ |
| ndReadingCell | reading… | 读取中… | reading… | ✓ |
| ndFromScore | from scorecard | 以评分合约为准 | the scorecard contract decides | ✓ |
| ndEpochs | {0} epochs | {0} 个周期 | {0} epochs | ✓ |
| ndEpochTitle | epoch {0}: {1} | 周期 {0}：{1} | epoch {0}: {1} | ✓ |
| ndGap | no record (gap) | 无记录（空缺） | no record (gap) | ✓ |
| ndInboxItem | {0} keeps unread inbox messages {1} days | {0} 的未读收件箱消息保留 {1} 天 | {0}'s unread inbox messages are kept {1} days | ✓ |
| ndInboxRest | ; the others keep them {0}. An alert waiting on that node disappears sooner if nobody reads it, so Gris sends alerts through the others first.  | ；其他节点保留 {0} 天。停留在该节点上的提醒如果没人读，会更早消失，所以 Gris 优先通过其他节点发送提醒。 | ; other nodes keep them {0} days. Alerts staying on that node (those nodes) disappear sooner if nobody reads them, so Gris sends alerts through the other nodes first. | ✓ |
| ndUntested | {0} holds none of the files Gris watches, so it is graded on reachability and speed only.  | {0} 上没有 Gris 监测的文件，因此只按可达性和速度评级。 | {0} has no files Gris watches, so it is graded only on reachability and speed. | ✓ |
| ndRule | Each round checks five things: reachable, recorded, right size, right bytes, fast enough. One failed round is degraded, three in a row is down, one good round resets it. | 每轮检查五项：可达、有记录、大小正确、字节正确、速度达标。失败一轮为降级，连续三轮为宕机，一轮正常即恢复。 | Each round checks five items: reachable, has a record, size correct, bytes correct, speed up to standard. One failed round is downgraded, three in a row is down, one normal round restores it. | ✓ |
| ndSource |  Read from scorecard {0}…, written by {1}…. | 读取自评分合约 {0}…，由 {1}… 写入。 | Read from scorecard contract {0}…, written by {1}…. | ✓ |
| alCut | A forced cutoff was proposed on {0}. It can be executed from {1}. | {0} 已被提议强制截止，{1} 起可执行。 | {0} has been proposed for forced cutoff, executable from {1}. | ✓ |
| alNoCut | No cutoff proposed on any node. A proposal gives 3 days of warning before a node can be pushed out. | 目前没有任何节点被提议强制截止。提议后要等 3 天，节点才可能被移出。 | Currently no node has been proposed for forced cutoff. After a proposal, 3 days must pass before a node can be moved out. | ✓ |
| alKicker | Alerts and repair | 提醒与修复 | Alerts and repair | ✓ |
| alH1 | Know thirty days before a copy disappears. | 副本消失前 30 天，你就会知道。 | 30 days before a copy disappears, you will know. | ✓ |
| alLede | TapeRelay's deletion rules keep running whether anyone watches or not. Gris watches, and gives the owner one signature to fix it. | TapeRelay 的删除规则不管有没有人盯着都会照常执行。Gris 替你盯着，所有者签名一次就能修复。 | TapeRelay's deletion rules run as usual whether or not anyone is watching. Gris watches for you; the owner signs once to repair. | ✓ |
| alExample | Example data · an illustration of one alert | 示例数据 · 一条提醒的演示 | Example data · a demonstration of one alert | ✓ |
| alT1 | Round check of file.pdf on its three nodes. relay2 answers that block 2 of 3 is no longer recorded under the app. | 对 file.pdf 的三个节点做例行检查。relay2 回复：3 块中的第 2 块已不再记在该应用名下。 | Routine check of file.pdf on its three nodes. relay2 replies: block 2 of 3 is no longer recorded under the app. | ✓ |
| alSent |  · alert sent |  · 已发送提醒 | · alert sent | ✓ |
| alHero | relay2 will delete its copy of file.pdf in 30 days. Repair now. | relay2 将在 30 天后删除 file.pdf 的副本。请立即修复。 | relay2 will delete its copy of file.pdf in 30 days. Please repair now. | ✓ |
| alMissingOn | Missing on | 缺失于 | Missing on | ✓ |
| alStillOn | Still on | 仍在 | Still on | ✓ |
| alDeletedFrom | Deleted from | 删除日期 | Deletion date | ✓ |
| alRepairNow | Repair now | 立即修复 | Repair now | ✓ |
| alSentVia | Sent as a TapeRelay message and on Telegram. | 通过 TapeRelay 消息和 Telegram 发送。 | Sent by TapeRelay message and Telegram. | ✓ |
| alRepaired |  · repaired with one signature |  · 签名一次完成修复 | · repair completed with one signature | ✓ |
| alClaimed | 200 · claimed 3, missing 0 | 200 · 已认领 3，缺失 0 | 200 · claimed 3, missing 0 | ✓ |
| alListing | (listing) | （记录清单） | (record list) | ✓ |
| alRecorded | 200 · 3 of 3 recorded | 200 · 3/3 有记录 | 200 · 3/3 have records | ✓ |
| alHeadEach | HEAD each object | 逐个对象 HEAD | HEAD object by object | ✓ |
| alDone | Repaired. file.pdf has 3 healthy copies again. No fee and no transaction: the proof is the nodes' answers above. | 已修复。file.pdf 重新拥有 3 个健康副本。没有费用，也没有交易：证据就是上面节点的应答。 | Repaired. file.pdf again has 3 healthy copies. No fee, and no transaction: the evidence is the nodes' answers above. | ✓ |
| alNext | next round | 下一轮 | next round | ✓ |
| alNextBody | Healthy on all three nodes. The deletion clock on relay2 is gone. | 三个节点全部健康。relay2 上的删除倒计时已解除。 | All three nodes healthy. The deletion countdown on relay2 has been cleared. | ✓ |
| alPhoneAria | The alert as a TapeRelay message | 以 TapeRelay 消息形式收到的提醒 | An alert received as a TapeRelay message | ✓ |
| alMessages | TapeRelay messages | TapeRelay 消息 | TapeRelay messages | ✓ |
| alNow | now | 刚刚 | just now | ✓ |
| alFrom | from gris · circuit message | 来自 gris · 电路消息 | from gris · circuit message | ✓ |
| alMsgB | relay2 will delete its copy of file.pdf in 30 days. | relay2 将在 30 天后删除 file.pdf 的副本。 | relay2 will delete its copy of file.pdf in 30 days. | ✓ |
| alMsgM | Block 2 of 3 is no longer recorded there. relay1 and relay5 still have it. | 该节点已不再记录 3 块中的第 2 块。relay1 和 relay5 仍有这一块。 | That node no longer records block 2 of 3. relay1 and relay5 still have this block. | ✓ |
| alPreview | preview | 预览 | preview | ✓ |
| alAlso | Also sent to Telegram. Gas-free, encrypted to your app. | 同时发送到 Telegram。无需 gas，只有你的应用能解密。 | Also sent to Telegram. No gas needed, only your app can decrypt it. | ✓ |
| alLiveH | Live right now | 实时状态 | Live status | ✓ |
| alLiveSub | TapeRelay registry, read without a key | 读取 TapeRelay 注册表，无需密钥 | reading the TapeRelay registry, no key needed | ✓ |
| alTg | Also alert me on Telegram (through @{0}: one signature, then one tap) | 同时通过 Telegram 提醒我 （通过 @{0}：签名一次，再点一下） | Also alert me through Telegram (through @{0}: sign once, then tap once) | ✓ |
| alTgWarn | This link works once, for 30 minutes. Don't share it: whoever opens it first gets your alerts. | 此链接只能使用一次，有效期 30 分钟。请勿分享：谁先打开，谁就会收到你的提醒。 | This link can be used only once, valid for 30 minutes. Do not share: whoever opens it first will receive your alerts. | ✓ |
| alSubBtn | Subscribe with my signature | 用我的签名订阅 | Subscribe with my signature | ✓ |
| alNeed | Check a share link first:  | 请先检查一条分享链接： | Please first check a share link: | ✓ |
| alNeedApp | Check a share link of your app first:  | 请先检查你应用的一条分享链接： | Please first check a share link of your app: | ✓ |
| alSubWhy | Check a link first, then subscribe: one signature, sent as a sealed message from your app. Your first watched file is free; each extra file is 2 USD₮0 for 30 days. | 先检查链接，再订阅：签名一次，作为来自你应用的密封消息发送。你监测的第一个文件免费；每个额外文件 2 USD₮0，可监测 30 天。 | First check a link, then subscribe: sign once, sent as a sealed message from your app. The first file you watch is free; each extra file is 2 USD₮0 and can be watched for 30 days. | ✓ |
| alSubOff | Alerts to your app and to Telegram turn on with signed checks. | 开启签名检查后，即可向你的应用和 Telegram 发送提醒。 | After signed checks are turned on, alerts can be sent to your app and Telegram. | ✓ |
| ocH | Your subscription | 你的订阅 | Your subscription | ✓ |
| ocSub | for the app of the file you checked | 适用于你所检查文件所属的应用 | applies to the app that the file you checked belongs to | ✓ |
| ocUnlinkT | Unlink all Telegram chats | 解除所有 Telegram 绑定 | Unlink all Telegram chats | ✓ |
| ocUnlink | One signature. Every Telegram chat linked to your app stops getting Gris alerts, including one that opened a link you shared by mistake. Each gets one last message saying so. Watching continues, in your TapeRelay inbox. | 签名一次。与你的应用绑定的每个 Telegram 聊天都将不再收到 Gris 提醒，包括打开了你误分享链接的聊天。每个聊天会收到最后一条消息说明此事。监测照常继续，提醒发到你的 TapeRelay 收件箱。 | Sign once. Every Telegram chat linked to your app will no longer receive Gris alerts, including a chat that opened a link you shared by mistake. Each chat will receive one last message explaining this. Watching continues as usual; alerts go to your TapeRelay inbox. | ✓ |
| ocUnsubT | Unsubscribe | 取消订阅 | Unsubscribe | ✓ |
| ocUnsub | One signature. Gris stops watching all your files and removes your Telegram chats. A paid plan stays valid until its date if you subscribe again. | 签名一次。Gris 将停止监测你的所有文件，并移除你的 Telegram 聊天。已付费的方案在到期日前仍然有效，你再次订阅时可以继续使用。 | Sign once. Gris will stop watching all your files and remove your Telegram chats. A paid plan stays valid before its expiry date; you can continue to use it when you subscribe again. | ✓ |
| plLegend | Plan for this app | 此应用的方案 | Plan for this app | ✓ |
| plFree | Free | 免费 | Free | ✓ |
| plFreeSub | (your first watched file) | （你监测的第一个文件） | (the first file you watch) | ✓ |
| plPersonal | Personal: {0} USD₮0 | 个人版：{0} USD₮0 | Personal edition: {0} USD₮0 | ✓ |
| plPersonalSub | (this extra file, 30 days) | （这一个额外文件，30 天） | (this one extra file, 30 days) | ✓ |
| plApp | App: {0} USD₮0 | 应用版：{0} USD₮0 | App edition: {0} USD₮0 | ✓ |
| plPlus | App Plus: {0} USD₮0 | 应用增强版：{0} USD₮0 | App enhanced edition: {0} USD₮0 | ✓ |
| plCapSub | (up to {0} files of this app, 30 days) | （此应用最多 {0} 个文件，30 天） | (at most {0} files of this app, 30 days) | ✓ |
| plAsk | More than {0} files? Ask @tryGris; there is no payment for that here. | 超过 {0} 个文件？联系 @tryGris；本页不提供这部分的付款。 | More than {0} files? Contact @tryGris; this page does not offer payment for that part. | ✓ |
| plOff | Paid watching is not set up on this site yet. Your free file still works. | 本站尚未开通付费监测。你的免费文件照常有效。 | This site has not yet opened paid watching. Your free file stays valid as usual. | ✓ |
| plFreeExplain | No payment: Gris watches your first file for free. If this app already has its free file, Gris will say so and nothing is charged. | 无需付款：Gris 免费监测你的第一个文件。如果此应用已经用掉了免费名额，Gris 会告诉你，并且不会收取任何费用。 | No payment needed: Gris watches your first file for free. If this app has already used its free slot, Gris will tell you, and will not charge any fee. | ✓ |
| plExplain | (template) | 这将授权向 Gris（地址 {0}）支付 {2} USD₮0（X Layer 上的 USDT0），用于在 30 天内监测此应用最多 {3} 个文件。只需在钱包中签名一次；你无需支付 gas，且只有 Gris 在一小时内完成结算，资金才会转出。每 30 天再签名一次即可续费；不会自动扣款。 | This authorizes paying {usd} USD₮0 (USDT0 on X Layer) to Gris (address {payTo}), for watching this file for 30 days / for watching at most {cap} files of this app within 30 days. Only one signature in the wallet; you do not need to pay gas, and only when Gris completes settlement within one hour will funds move out. Sign once more every 30 days to renew; there are no automatic deductions. | ✓ |
| plUpgrade |  Upgrading from App to App Plus starts a new 30 days at the higher cap; it is not prorated. | 从应用版升级到应用增强版，会按更高上限重新计算 30 天；不按比例折算。 | Upgrading from App edition to App enhanced edition restarts 30 days at the higher cap; not prorated. | ✓ |
| stOk | Present, right size, right bytes. | 存在，大小正确，字节正确。 | Present, size correct, bytes correct. | ✓ |
| stMissing | The node answers 404 for this block. | 节点对这一块返回 404。 | The node returns 404 for this block. | ✓ |
| stTaken | Taken down for legal reasons (HTTP 451). | 因法律原因下架（HTTP 451）。 | Taken down for legal reasons (HTTP 451). | ✓ |
| stUnreach | No answer, or 429 or 5xx. | 无应答，或返回 429、5xx。 | No answer, or returns 429, 5xx. | ✓ |
| stSize | The length differs from the known size. | 长度与已知大小不符。 | Length does not match the known size. | ✓ |
| stHash | The bytes do not hash to the block's name. | 字节的哈希与块的名称不符。 | The hash of the bytes does not match the block's name. | ✓ |
| stUnread | Listed, but the bytes cannot be read. | 已列出，但字节无法读取。 | Listed, but the bytes cannot be read. | ✓ |
| stRecUnread | Recorded there, but it cannot be read. | 在该节点有记录，但无法读取。 | Has a record on that node, but cannot be read. | ✓ |
| stUnrec | There, but no longer recorded: it will be deleted. | 仍在，但已不再记录：将被删除。 | Still there, but no longer recorded: will be deleted. | ✓ |
| stExample | Example data | 示例数据 | Example data | ✓ |
| stKicker | Every state, designed | 每一种状态 | Every kind of state | ✓ |
| stH1 | What each square means. | 每个方块的含义。 | Meaning of each square. | ✓ |
| stLede | Examples, not live data. Live screens use the same parts. | 这些是示例，不是实时数据。实时页面使用同样的组件。 | These are examples, not live data. Live pages use the same components. | ✓ |
| stGrades | Grades | 评级 | Grades | ✓ |
| stEmpty | Empty: nothing checked yet. | 空状态：还没有检查任何内容。 | Empty state: nothing checked yet. | ✓ |
| stErr | No node could serve the envelope. The file may be deleted, or every node is down. | 没有节点能提供信封。文件可能已被删除，或所有节点都已宕机。 | No node can serve the envelope. The file may have been deleted, or all nodes are down. | ✓ |
| stCut | A forced cutoff was proposed on relay3. It can be executed in 3 days. | relay3 已被提议强制截止，3 天后可执行。 | relay3 has been proposed for forced cutoff, executable after 3 days. | ✓ |
| mirrorNote | This is a fast mirror of Gris. The canonical site is served from chain on DeWEB: {0}. Both serve the same files, checked by sha256 against the copy on X Layer. | 这是 Gris 的快速镜像站。正式站点通过 DeWEB 从链上提供：{0}。两者提供相同的文件，并按 sha256 与 X Layer 上的副本比对。 | This is Gris's fast mirror site. The official site is served from the chain through DeWEB: {0}. Both serve the same files, compared by sha256 with the copy on X Layer. | ✓ |
| ftCanonical | Canonical site on DeWEB | DeWEB 上的正式站点 | Official site on DeWEB | ✓ |
| ftMirror | Fast mirror | 快速镜像站 | Fast mirror site | ✓ |
| ftOnMirror | Fast mirror on Vercel | Vercel 上的快速镜像站 | Fast mirror site on Vercel | ✓ |
| ftOnChain | Served from chain on DeWEB | 通过 DeWEB 从链上提供 | Served from the chain through DeWEB | ✓ |
| ftTag | The availability layer for decentralized storage. | 去中心化存储的可用性层。 | The availability layer of decentralized storage. | ✓ |
| ftAria | Footer | 页脚 | Footer | ✓ |
| ftProduct | Product | 产品 | Product | ✓ |
| ftNodes | Node scorecards | 节点评分 | Node scores | ✓ |
| ftCircuit | The circuit | 电路 | Circuit | ✓ |
| ftAlerts | Alerts and plans | 提醒与方案 | Alerts and plans | ✓ |
| ftResources | Resources | 资源 | Resources | ✓ |
| ftDocs | Docs | 文档 | Docs | ✓ |
| ftFaq | FAQ | 常见问题 | Frequently asked questions | ✓ |
| ftX | @tryGris on X | 在 X 上关注 @tryGris | Follow @tryGris on X | ✓ |
| ftTg | Alerts on Telegram | Telegram 提醒 | Telegram alerts | ✓ |
| ftGraded | Graded on X Layer · chainId 196 · circuit 1.2.449 | 在 X Layer 上评级 · 链 ID 196 · 电路 1.2.449 | Graded on X Layer · chain ID 196 · circuit 1.2.449 | ✓ |
| notOfficial | not one of the five official nodes | 不是五个官方节点之一 | not one of the five official nodes | ✓ |
| netlistFallback | The tapeout transaction could not be read just now ({0}), so this is the copy built into the site. | 暂时无法读取流片交易（{0}），因此这里显示的是网站内置的副本。 | Temporarily cannot read the tapeout transaction ({0}), so what is shown here is the copy built into the website. | ✓ |
| npAll | All nodes | 所有节点 | All nodes | ✓ |
| npKicker | Node page · live from X Layer | 节点页面 · 实时读取自 X Layer | Node page · read live from X Layer | ✓ |
| npKickerPlain | Node page | 节点页面 | Node page | ✓ |
| npLoading | Reading the scorecard on X Layer… | 正在读取 X Layer 上的评分合约… | Reading the scorecard contract on X Layer… | ✓ |
| npError | Could not read the scorecard just now: {0}. Try again. | 暂时无法读取评分合约：{0}。请重试。 | Temporarily cannot read the scorecard contract: {0}. Please retry. | ✓ |
| npIs | {0} is {1}. | {0} 当前{1}。 | {0} is currently {1}. | ✓ |
| npNotGraded | not graded yet | 尚未评级 | not graded yet | ✓ |
| npLede | Graded every hour by the TapeOut circuit 1.2.449, inside the scorecard contract on X Layer. Operator id {0}. Prove the circuit yourself | 由 TapeOut 电路 1.2.449 在 X Layer 的评分合约中每小时评级一次。运营方编号 {0}。亲自验证电路 | Graded once every hour by TapeOut circuit 1.2.449 in the scorecard contract on X Layer. Operator number {0}. Verify the circuit yourself | ✓ |
| npUptime | Uptime, last 7 days | 近 7 天在线率 | Online rate, last 7 days | ✓ |
| npUpSmall | {0} of {1} hourly epochs healthy | {1} 个每小时周期中 {0} 个健康 | {0} of {1} hourly epochs healthy | ✓ |
| npUpMissed | , {0} with no record | ，{0} 个无记录 | , {0} with no record | ✓ |
| npUpSince | , since the first record ({0}) | ，自首条记录起（{0}） | , since the first record ({0}) | ✓ |
| npLast | Last written | 最近写入 | Latest write | ✓ |
| npEpoch | epoch {0} | 周期 {0} | epoch {0} | ✓ |
| npLatency | Latency | 延迟 | Latency | ✓ |
| npMedian | median HEAD, last epoch | 上个周期 HEAD 请求中位数 | median of HEAD requests, last epoch | ✓ |
| npObjects | Objects | 对象 | Objects | ✓ |
| npOkOf | {0} of {1} | {0}/{1} | {0}/{1} | ✓ |
| npOkSmall | ok of checked, last epoch | 上个周期：正常数/检查数 | last epoch: number normal / number checked | ✓ |
| npBit | yes {1} | {1}：是 | {name}: yes / no | ✓ |
| npChecks | Last epoch's five checks: {0}. Failed rounds in a row: {1}. | 上个周期的五项检查：{0}。连续失败轮数：{1}。 | The five checks of the last epoch: {0}. Consecutive failed rounds: {1}. | ✓ |
| npWeek | Last 7 days | 最近 7 天 | Last 7 days | ✓ |
| npWeekSub | {0} hourly epochs, oldest left | {0} 个每小时周期，最早在左 | {0} hourly epochs, earliest on the left | ✓ |
| npStripTitle | epoch {0}, {1}: {2}, {3} ms | 周期 {0}，{1}：{2}，{3} ms | epoch {0}, {1}: {2}, {3} ms | ✓ |
| npOnChain | On chain | 链上 | On chain | ✓ |
| npScorecard | Scorecard | 评分合约 | Scorecard contract | ✓ |
| npLatestWrite | Latest write | 最近写入 | Latest write | ✓ |
| npEvent | NodeRecorded event | NodeRecorded 事件 | NodeRecorded event | ✓ |
| npReadAt | Read at {0}. No wallet, no transaction. | 读取于 {0}。无需钱包，没有交易。 | Read at {0}. No wallet needed, no transaction. | ✓ |
| npBadgeH | Badge for this node | 此节点的徽章 | Badge of this node | ✓ |
| npBadgeSub | static image, live page | 静态图片，实时页面 | static image, live page | ✓ |
| npBadgeP | Operators can show this on their own site. The image is static; the page it links to (this one) is live. | 运营方可以把它放在自己的网站上。图片是静态的；它链接到的页面（也就是本页）是实时的。 | Operators can put it on their own website. The image is static; the page it links to (that is, this page) is live. | ✓ |
| npBadgeAlt | Graded on X Layer by Gris | 由 Gris 在 X Layer 上评级 | Graded on X Layer by Gris | ✓ |
| ciIn | the node answers /v1/info and every HEAD request\|the node still records every block under the app (the owner's signed listing; the keyless watcher counts this as passed and says so)\|every block has the size its name says\|the sampled blocks hash to their names\|the median HEAD answer is 3,000 ms or less | 节点能响应 /v1/info 和每一个 HEAD 请求\|节点仍把每一块记在该应用名下（依据所有者签名的记录清单；无密钥的监测服务把这一项按通过计算，并会注明）\|每一块的大小都与其名称所标示的一致\|抽样块的哈希与其名称一致\|HEAD 请求应答时间的中位数不超过 3,000 ms | the node can answer /v1/info and every HEAD request \| the node still records every block under that app's name (based on the record list signed by the owner; the keyless watcher service counts this item as passed, and will note it) \| each block's size matches what its name indicates \| the hash of the sampled blocks matches their names \| the median answer time of HEAD requests is no more than 3,000 ms | ✓ |
| ciOutput | output | 输出 | Output | ✓ |
| ciOutputW | healthy, degraded or down: exactly one of the three is on | 健康、降级或宕机：三者中恰好有一个为真 | healthy, downgraded or down: exactly one of the three is true | ✓ |
| ciInN | in {0} | 输入 {0} | input {0} | ✓ |
| ciOutN | 3 out | 3 个输出 | 3 outputs | ✓ |
| ciRunning | Running every case through step() on X Layer… | 正在 X Layer 上用 step() 运行每一种情况… | Running every case with step() on X Layer… | ✓ |
| ciProveErr | Could not prove just now: {0}. Try again. | 暂时无法完成验证：{0}。请重试。 | Temporarily cannot complete verification: {0}. Please retry. | ✓ |
| ciProveIdle | Runs every (state, input) case through the circuit's own step() on X Layer, read-only, and compares each answer with this page's simulator. | 在 X Layer 上用电路自己的 step() 以只读方式运行每一种（状态，输入）组合，并把每个结果与本页的模拟器比对。 | On X Layer, run every (state, input) combination read-only with the circuit's own step(), and compare each result with this page's simulator. | ✓ |
| ciMatch | {0} of {1} match on X Layer | {0}/{1} 在 X Layer 上一致 | {0}/{1} consistent on X Layer | ✓ |
| ciVia | one eth_call through Multicall3\|json-rpc batch\|one by one | 通过 Multicall3 的一次 eth_call\|JSON-RPC 批量请求\|逐个请求 | one eth_call through Multicall3 \| JSON-RPC batch request \| request one by one | ✓ |
| ciMeta | Block {0}, {1} ms, {2}, from {3}. Pins read from circuitInfo(1): {4} inputs, {5} outputs, {6} state bits. | 区块 {0}，{1} ms，{2}，来自 {3}。引脚数读取自 circuitInfo(1)：{4} 个输入、{5} 个输出、{6} 个状态位。 | Block {0}, {1} ms, {2}, from {3}. Pin counts read from circuitInfo(1): {4} inputs, {5} outputs, {6} state bits. | ✓ |
| ciGridAria | Every case: one row per state, one cell per input pattern | 全部情况：每个状态一行，每种输入组合一格 | All cases: one row per state, one cell per input combination | ✓ |
| ciState | state | 状态 | state | ✓ |
| ciInputsT | inputs {0} | 输入 {0} | inputs {0} | ✓ |
| ciCellT | state {0}, inputs {1} (reachable to fast enough): {2}, next state {3} | 状态 {0}，输入 {1}（从“可达”到“速度达标”）：{2}，下一状态 {3} | state {0}, inputs {1} (from "reachable" to "speed up to standard"): {2}, next state {3} | ✓ |
| ciCellMiss |  (simulator: {0}, next {1}) | （模拟器：{0}，下一状态 {1}） |  (simulator: {0}, next state {1}) | ✓ |
| ciGridNote | Each cell is one case: the letter is the circuit's output on chain (H healthy, D degraded, X down), the small number the next state. Column 31 is all five checks passing. A mismatch with the simulator would be red. | 每一格是一种情况：字母是电路在链上的输出（H 健康，D 降级，X 宕机），小数字是下一状态。第 31 列表示五项检查全部通过。如与模拟器不一致，会显示为红色。 | Each cell is one case: the letter is the circuit's output on chain (H healthy, D downgraded, X down), the small number is the next state. Column 31 means all five checks pass. If inconsistent with the simulator, it shows red. | ✓ |
| ciAllAsTable | All {0} cases as a table | 全部 {0} 种情况（表格） | All {0} cases (table) | ✓ |
| ciColState | State | 状态 | State | ✓ |
| ciColInputs | Inputs | 输入 | Inputs | ✓ |
| ciColOut | Outputs (chain) | 输出（链上） | Outputs (on chain) | ✓ |
| ciColNext | Next state | 下一状态 | Next state | ✓ |
| ciMatches | matches | 一致 | consistent | ✓ |
| ciSimSays | simulator says {0}, {1} | 模拟器给出 {0}，{1} | the simulator gives {0}, {1} | ✓ |
| ciProveH | Prove every case | 验证全部情况 | Verify all cases | ✓ |
| ciNoWallet | no wallet, no transaction | 无需钱包，没有交易 | no wallet needed, no transaction | ✓ |
| ciProves | This proves the grading rule is fixed on chain: anyone can run every possible case through the same circuit and get the same answers. | 这证明评级规则固定在链上：任何人都能用同一个电路跑遍所有可能的情况，并得到相同的结果。 | This proves the grading rule is fixed on chain: anyone can run through all possible cases with the same circuit and get the same results. | ✓ |
| ciProveAgain | Prove again | 再次验证 | Verify again | ✓ |
| ciRerunIdle | Reads the latest record for each node from the scorecard, feeds its five inputs and the previous state to the circuit's step() with a read-only call, and compares the answer with the stored grade. | 从评分合约读取每个节点的最新记录，把五项输入和上一状态通过只读调用交给电路的 step()，再把结果与已存储的评级比对。 | Read each node's latest record from the scorecard contract, give the five inputs and the previous state to the circuit's step() through a read-only call, then compare the result with the stored grade. | ✓ |
| ciRerunning | Reading the scorecard and calling step() on X Layer… | 正在 X Layer 上读取评分合约并调用 step()… | Reading the scorecard contract and calling step() on X Layer… | ✓ |
| ciRerunErr | Could not rerun just now: {0}. Try again. | 暂时无法重算：{0}。请重试。 | Temporarily cannot recompute: {0}. Please retry. | ✓ |
| ciColStateIn | State in | 输入状态 | Input state | ✓ |
| ciColCircuit | Circuit says | 电路结果 | Circuit result | ✓ |
| ciColScore | Scorecard says | 评分合约记录 | Scorecard contract record | ✓ |
| ciStateN | (state {0}) | （状态 {0}） | (state {0}) | ✓ |
| ciNoMatch | does not match | 不一致 | inconsistent | ✓ |
| ciEpochLine | Epoch {0} ({1}). Inputs in order: reachable, recorded, right size, right bytes, fast enough.  | 周期 {0}（{1}）。输入顺序：可达、有记录、大小正确、字节正确、速度达标。 | Epoch {0} ({1}). Input order: reachable, has a record, size correct, bytes correct, speed up to standard. | ✓ |
| ciAllMatch | All {0} match. | 全部 {0} 个一致。 | All {0} consistent. | ✓ |
| ciMismatchMeans | A mismatch would mean the scorecard did not store what the circuit says. | 如果不一致，说明评分合约存储的结果与电路给出的不同。 | If inconsistent, it means the result the scorecard contract stored differs from what the circuit gives. | ✓ |
| ciKicker | Independent proof · live | 独立证明 · 实时 | Independent proof · live | ✓ |
| ciH1 | The grade comes from a circuit, not from Gris. | 评级来自电路，而不是 Gris。 | The grade comes from a circuit, not from Gris. | ✓ |
| ciLede | Gris only reports five yes-or-no checks per node. A TapeOut circuit on X Layer, {0}, turns them into the grade, inside the scorecard contract. Anyone can call the same circuit and get the same answer. | Gris 只上报每个节点的五项是非检查结果。X Layer 上的 TapeOut 电路 {0} 在评分合约内把它们换算成评级。任何人调用同一个电路，都会得到相同的结果。 | Gris only reports each node's five yes/no check results. TapeOut circuit {0} on X Layer converts them into the grade inside the scorecard contract. Anyone who calls the same circuit gets the same result. | ✓ |
| ciRerunH | Rerun it yourself | 亲自重算 | Recompute yourself | ✓ |
| ciRerunAgain | Rerun again | 再算一次 | Compute once more | ✓ |
| ciRerunLatest | Rerun the latest epoch | 重算最新周期 | Recompute the latest epoch | ✓ |
| ciFiveH | Five inputs, one grade | 五项输入，一个评级 | Five inputs, one grade | ✓ |
| ciRuleH | The rule | 规则 | Rule | ✓ |
| ciRuleSub | computed from the netlist over all 128 rows | 由网表在全部 128 行上算出 | computed by the netlist over all 128 rows (inconsistent!) | ✓ |
| ciRule | All five pass: healthy, and the failure count resets. One failed round: degraded. Three failed rounds in a row: down. One good round brings it back to healthy. | 五项全部通过：健康，失败计数清零。失败一轮：降级。连续失败三轮：宕机。只要一轮正常，即恢复为健康。 | All five pass: healthy, the failure count is cleared. One failed round: downgraded. Three consecutive failed rounds: down. As long as one round is normal, it recovers to healthy. | ✓ |
| ciColBefore | Failed rounds before | 此前连续失败轮数 | Consecutive failed rounds before | ✓ |
| ciColThis | This round | 本轮 | This round | ✓ |
| ciColAfter | Failed rounds after | 此后连续失败轮数 | Consecutive failed rounds after | ✓ |
| ciColGrade | Grade | 评级 | Grade | ✓ |
| ciColRows | rows | 行数 | Number of rows | ✓ |
| ciAllPass | all five pass | 五项全部通过 | all five pass | ✓ |
| ciAnyFail | any check fails | 任一项失败 | any item fails | ✓ |
| ciLatches | The two latches hold the failure count (0 to 3), lowest bit first. "Any check fails" covers 31 input patterns; each one gives the same answer. | 两个锁存器保存失败计数（0 到 3），低位在前。“任一项失败”涵盖 31 种输入组合，每一种的结果都相同。 | The two latches hold the failure count (0 to 3), low bit first. "Any item fails" covers 31 input combinations; the result of each one is the same. | ✓ |
| ciNetH | The netlist, as taped out | 流片时的网表 | The netlist at tapeout | ✓ |
| ciNetSub | {0} bytes · {1} NAND · {2} LATCH · read from the tapeout transaction | {0} 字节 · {1} 个与非门 · {2} 个锁存器 · 读取自流片交易 | {0} bytes · {1} NAND gates · {2} latches · read from the tapeout transaction / built-in copy, cannot read on-chain data | ✓ |
| ciDecoded | Decoded from the calldata of the tapeout transaction.  | 解码自流片交易的输入数据。 | Decoded from the input data of the tapeout transaction. | ✓ |
| ciInfo | circuitInfo({0}) on the circuits contract: {1} inputs, {2} outputs, {3} state bits, {4} gates.  | 电路合约上的 circuitInfo({0})：{1} 个输入、{2} 个输出、{3} 个状态位、{4} 个门。 | circuitInfo({0}) on the circuits contract: {1} inputs, {2} outputs, {3} state bits, {4} gates. | ✓ |
| ciSame | It is byte for byte the netlist in this site's code (src/engine/verdict.ts). | 它与本站代码中的网表（src/engine/verdict.ts）逐字节一致。 | It is byte for byte identical to the netlist in this site's code (src/engine/verdict.ts). | ✓ |
| ciDiffers | It differs from the netlist in this site's code. | 它与本站代码中的网表不同。 | It differs from the netlist in this site's code. | ✓ |
| ciDashed |  Dashed lines feed the latches for the next round. | 虚线把信号送入锁存器，供下一轮使用。 | The dashed lines send signals into the latches, for the next round to use. | ✓ |
| ciRaw | The raw netlist (hex) | 原始网表（十六进制） | Raw netlist (hexadecimal) | ✓ |
| ciOkl | On OKLink | 在 OKLink 上查看 | View on OKLink | ✓ |
| ciTapeout | Tapeout | 流片 | Tapeout | ✓ |
| ciTx | transaction | 交易 | transaction | ✓ |
| ciContract | Circuits contract | 电路合约 | Circuits contract | ✓ |
| ciId | circuit id {0} | 电路 ID {0} | circuit ID {0} | ✓ |
| ciScorecard | Scorecard | 评分合约 | Scorecard contract | ✓ |
| ciCalls | calls step() each write | 每次写入都调用 step() | step() is called on every write | ✓ |
| ciSvgAria | The verdict circuit: 5 inputs, 2 latches, 25 NAND gates, 3 outputs | 评级电路：5 个输入、2 个锁存器、25 个与非门、3 个输出 | Grading circuit: 5 inputs, 2 latches, 25 NAND gates, 3 outputs | ✓ |
| ciSvgNand | NAND | 与非 | NAND (与非) | ✓ |
| ciSvgLatch | LATCH q{0} | 锁存 {0} | latch {0} | ✓ |
| owNoWallet | No wallet found in this browser. Open this page in a browser with OKX Wallet or another wallet. | 此浏览器中没有找到钱包。请在装有 OKX Wallet 或其他钱包的浏览器中打开本页。 | No wallet was found in this browser. Please open this page in a browser with OKX Wallet or another wallet installed. | ✓ |
| owWaiting | Waiting for {0}… | 正在等待 {0}… | Waiting for {0}… | ✓ |
| owNoPopup | No popup? Open {0} from your browser toolbar. | 没有弹窗？请从浏览器工具栏打开 {0}。 | No popup? Please open {0} from the browser toolbar. | ✓ |
| owCancelled | The wallet request was cancelled or timed out. Click again. | 钱包请求已取消或超时。请再点一次。 | The wallet request was cancelled or timed out. Please click once more. | ✓ |
| owRejected | Your wallet reports that you rejected the request. Nothing was signed. If you did not, click again. | 你的钱包显示你拒绝了这次请求。没有签署任何内容。如果你并没有拒绝，请再点一次。 | Your wallet shows you rejected this request. Nothing was signed. If you did not reject it, please click once more. | ✓ |
| owNotConnected | No wallet is connected. | 没有连接钱包。 | No wallet connected. | ✓ |
| owNoPaySig | The wallet did not return a payment signature. | 钱包没有返回付款签名。 | The wallet did not return a payment signature. | ✓ |
| owNoCircuit | This file does not name its app, so there is no owner to sign. | 这个文件没有注明其应用，因此没有可以签名的所有者。 | This file does not state its app, so there is no owner who can sign. | ✓ |
| owListFail | {0}: could not list ({1}). | {0}：无法列出（{1}）。 | {0}: cannot list ({1}). | ✓ |
| owAllRec | {0}: all {1} blocks recorded. | {0}：全部 {1} 块都有记录。 | {0}: all {1} blocks have records. | ✓ |
| owSomeGone | {0}: {1} of {2} blocks no longer recorded. That copy will be deleted about 30 days after the release unless it is repaired. | {0}：{2} 块中有 {1} 块已不再记录。除非修复，这个副本将在释放后约 30 天被删除。 | {0}: {1} of {2} blocks no longer recorded. Unless repaired, this copy will be deleted about 30 days after the release. | ✓ |
| owRepFail | {0}: could not repair ({1}). | {0}：无法修复（{1}）。 | {0}: cannot repair ({1}). | ✓ |
| owRepNone | {0}: nothing was missing. | {0}：没有缺失。 | {0}: nothing missing. | ✓ |
| owRepClaimed | {0} claimed back | 认领回 {0} 块 | claimed back {0} blocks | ✓ |
| owRepCopied | {0} copied from another node | 从其他节点复制 {0} 块 | copied {0} blocks from other nodes | ✓ |
| owRepFailed | {0} failed | {0} 块失败 | {0} blocks failed | ✓ |
| owRepLine | {0}: {1}. | {0}：{1}。 | {0}: {1}. | ✓ |
| owRepDone | Checked again: every node now has every block recorded. | 已再次检查：现在每个节点都记录了每一块。 | Checked again: now every node records every block. | ✓ |
| owRepLeft | Checked again: some blocks are still missing. Nothing was paid and nothing was deleted. | 已再次检查：仍有一些块缺失。没有付款，也没有删除任何内容。 | Checked again: some blocks are still missing. No payment, and nothing deleted. | ✓ |
| owNoKey | Could not read Gris's message key from X Layer. Nothing was signed or sent; try again. | 无法从 X Layer 读取 Gris 的消息密钥。没有签名，也没有发送任何内容；请重试。 | Cannot read Gris's message key from X Layer. No signature, and nothing sent; please retry. | ✓ |
| owKeyDisagree | The RPCs disagree about Gris's message key ({0}). Nothing was signed or sent; try again in a minute. | 各个 RPC 返回的 Gris 消息密钥不一致（{0}）。没有签名，也没有发送任何内容；请一分钟后重试。 | The Gris message keys returned by the RPCs are inconsistent ({0}). No signature, and nothing sent; please retry in one minute. | ✓ |
| owReadingKey | Reading Gris's message key from X Layer… | 正在从 X Layer 读取 Gris 的消息密钥… | Reading Gris's message key from X Layer… | ✓ |
| owSealing | Sealing to Gris's message key {0}, read from X Layer just now ({1} RPCs agree). | 正在用刚从 X Layer 读取的 Gris 消息密钥 {0} 加密封装（{1} 个 RPC 结果一致）。 | Sealing with Gris message key {0} just read from X Layer ({1} RPC results consistent). | ✓ |
| owSubscribed | Subscribed, sealed to Gris's key {0}. Gris will message {1} when {2} loses a copy or a node it uses is in trouble. | 已订阅，并用 Gris 的密钥 {0} 加密封装。当 {2} 丢失副本，或它使用的节点出现问题时，Gris 会给 {1} 发消息。 | Subscribed, and sealed with Gris's key {0}. When {2} loses a copy, or a node it uses has a problem, Gris will message {1}. | ✓ |
| owPayLater |  The payment goes through when Gris reads the subscription (within the hour); Gris then sends the transaction hash to your TapeRelay inbox and Telegram. | Gris 读取订阅时（一小时内）完成结算；随后 Gris 会把交易哈希发到你的 TapeRelay 收件箱和 Telegram。 | Gris completes settlement when it reads the subscription (within one hour); then Gris sends the transaction hash to your TapeRelay inbox (and Telegram). | ✓ |
| owTgLink | Now link Telegram: open @{0} and tap Start. | 现在绑定 Telegram：打开 @{0}，点“开始”。 | Now link Telegram: open @{0}, tap "Start". | ✓ |
| owOpenTg | Open in Telegram | 在 Telegram 中打开 | Open in Telegram | ✓ |
| owTgHelp | Send /status to the bot to see what the chat gets, /stop to unlink it. To unlink every chat at once, use Unlink all Telegram chats below. | 向机器人发送 /status 可查看该聊天会收到什么，发送 /stop 可解除绑定。要一次解除所有聊天，请使用下方的“解除所有 Telegram 绑定”。 | Send /status to the bot to see what this chat will receive, send /stop to unlink. To unlink all chats at once, use "Unlink all Telegram chats" below. | ✓ |
| owUnlinkSent | Sent. When Gris reads it (within a few minutes), every Telegram chat linked to {0} is unlinked and gets one last message saying so. Watching continues. Gris replies in your TapeRelay inbox with how many chats were unlinked. | 已发送。Gris 读取后（几分钟内），与 {0} 绑定的每个 Telegram 聊天都会被解除绑定，并收到最后一条说明消息。监测照常继续。Gris 会在你的 TapeRelay 收件箱回复解除了多少个聊天。 | Sent. After Gris reads it (within a few minutes), every Telegram chat linked to {0} will be unlinked and receive one last explanatory message. Watching continues as usual. Gris will reply in your TapeRelay inbox with how many chats were unlinked. | ✓ |
| owUnsubSent | Sent. When Gris reads it (within a few minutes), Gris stops watching every file of {0} and unlinks its Telegram chats. A paid plan stays valid until its date if you subscribe again. | 已发送。Gris 读取后（几分钟内），将停止监测 {0} 的所有文件，并解除其 Telegram 绑定。已付费的方案在到期日前仍然有效，你再次订阅时可以继续使用。 | Sent. After Gris reads it (within a few minutes), it will stop watching all files of {0} and unlink its Telegram. A paid plan stays valid before its expiry date; you can continue to use it when you subscribe again. | ✓ |
| owCheckFirst | Check a share link first. | 请先检查一条分享链接。 | Please first check a share link. | ✓ |
| owFinding | Finding your wallet… | 正在查找你的钱包… | Looking for your wallet… | ✓ |
| owNoGris | Gris is not set up on this site yet. | 本站尚未配置 Gris。 | This site has not yet configured Gris. | ✓ |
| owNoPay | Payments are not set up on this site yet. Your free file still works. | 本站尚未开通付款。你的免费文件照常有效。 | This site has not yet opened payments. Your free file stays valid as usual. | ✓ |
| owStopped | Stopped: {0} | 已停止：{0} | Stopped: {0} | ✓ |
| wpAria | Choose a wallet | 选择钱包 | Choose wallet | ✓ |
| wpAsk | Several wallets are installed. Which one holds the app's owner account? | 检测到多个钱包。哪一个持有该应用所有者的账户？ | Several wallets were detected. Which one holds the account of this app's owner? | ✓ |
| wpBrowser | your browser wallet | 你的浏览器钱包 | your browser wallet | ✓ |
| err | {0} | {0} | Error messages: each English message from shared modules is matched by pattern and said in Chinese (see the Errors table); an unknown one is shown as it is. | ✓ |

## Watcher messages to owners (src/i18n/messages.ts)

| Key | English | 中文 | Back-translation | Same meaning |
|---|---|---|---|---|
| copiesLost | {0} lost a copy: {1} healthy copies left (was {2}). | {0} 丢失了一个副本：还剩 {1} 个健康副本（原为 {2} 个）。 | {label} lost one copy: {c} healthy copies left (originally {before}). | ✓ |
| copiesLow | {0} has only 1 healthy copy. | {0} 只剩 1 个健康副本。 | {label} has no healthy copy left / has only 1 healthy copy left. | ✓ |
| verdictNow | {0} is now {1} (was {2}). | {0} 的评级变为{1}（之前为{2}）。 | {host}'s grade changed to {v} (before it was {before}). | ✓ |
| copiesBack | {0} is back to {1} of {2} healthy copies. | {0} 已恢复到 {2} 个副本中 {1} 个健康。 | {label} has recovered to {c} of {of} copies healthy. | ✓ |
| nodeUnstable | {0} is unstable: its grade changed {1} times in the last {2} hours. Gris will not send each change. You will hear again only if it goes down or a file drops below 2 healthy copies; the rest is in the daily summary. | {0} 状态不稳定：过去 {2} 小时内评级变化了 {1} 次。Gris 不会逐次通知。只有在它宕机，或某个文件的健康副本少于 2 个时，才会再次提醒你；其余情况见每日汇总。 | {host} is unstable: in the past {hours} hours its grade changed {n} times. Gris will not notify each time. Only when it goes down, or a file has fewer than 2 healthy copies, will it remind you again; for the rest see the daily summary. | ✓ |
| verdictIs | {0} is {1}. | {0} 的评级为{1}。 | {host}'s grade is {v}. | ✓ |
| recordDropped | {0}: {1} no longer records {2} of its {3} blocks. That copy will be deleted about 30 days after the release unless it is repaired. Repair with one signature: {4}. | {0}：{1} 已不再记录其 {3} 块中的 {2} 块。除非修复，该副本将在释放后约 30 天被删除。签名一次即可修复：{4}。 | {label}: {node} no longer records {n} of its {total} blocks. Unless repaired, that copy will be deleted about 30 days after the release. Sign once to repair: {link}. | ✓ |
| recordBack | {0}: {1} records all {2} blocks again. The deletion countdown on {1} is gone. | {0}：{1} 已重新记录全部 {2} 块。{1} 上的删除倒计时已解除。 | {label}: {node} has re-recorded all {total} blocks. The deletion countdown on {node} has been cleared. | ✓ |
| cutoffWho | operator {0} ({1}) | 运营方 {0}（{1}） | operator {id} ({host}) / some operator | ✓ |
| cutoffProposed | (template) | (template) | {who} has been proposed for forced cutoff. The TapeRelay arbiter can execute it from {time} (3 days after the proposal). Before then, the files on that node need copies on other nodes. Transaction {tx} | ✓ |
| cutoffExecuted | The forced cutoff on {0} was executed: the node is leaving TapeRelay now. Check your files on its other nodes. Tx {1} | 针对 {0} 的强制截止已执行：该节点正在退出 TapeRelay。请检查你的文件在其他节点上的情况。交易 {1} | The forced cutoff of {who} has been executed: the node is leaving TapeRelay. Please check your files on its other nodes. Transaction {tx} | ✓ |
| cutoffCancelled | The forced cutoff on {0} was cancelled. Tx {1} | 针对 {0} 的强制截止已取消。交易 {1} | The forced cutoff of {who} has been cancelled. Transaction {tx} | ✓ |
| planPayOff | The plan was not bought: payments are off ({0}). Nothing was charged. Your free file is still watched. | 方案未购买：付款功能未开通（{0}）。没有收取任何费用。你的免费文件仍在监测中。 | Plan not bought: the payment function is not opened ({reason}). No fee was charged. Your free file is still being watched. | ✓ |
| planRefused | Payment for a plan was not taken: {0}. | 方案付款未被收取：{0}。 | The plan payment was not collected: {reason}. | ✓ |
| planPaid | (template) | (template) | Paid: {amount} USD₮0, for {app}'s {plan} plan. Gris will watch at most {cap} files of this app, until {date}. Sign once more to renew; no automatic deductions. Transaction on X Layer: {tx} | ✓ |
| filePayOff | {0} was not added: payments are off ({1}). Your free file is still watched. | {0} 未添加：付款功能未开通（{1}）。你的免费文件仍在监测中。 | {label} not added: the payment function is not opened ({reason}). Your free file is still being watched. | ✓ |
| extraFile | {0} is an extra file: watching it costs 2 USD₮0 for 30 days, or choose the App plan (20 USD₮0 for up to 100 files). Your free file is {1}. Subscribe again from the Gris dashboard with the payment, one signature in your wallet. | {0} 是额外文件：监测它需要 2 USD₮0（30 天），或选择应用版方案（20 USD₮0，最多 100 个文件）。你的免费文件是 {1}。请在 Gris 面板带上付款重新订阅，只需在钱包中签名一次。 | {label} is an extra file: watching it needs 2 USD₮0 (30 days), or choose the App plan (20 USD₮0, at most 100 files). Your free file is {free} / your free slot has been used. Please resubscribe in the Gris console with the payment, needing only one signature in the wallet. | ✓ |
| fileRefused | Payment for {0} was not taken, so it is not watched: {1}. Nothing was charged unless a tx hash is shown. | {0} 的付款未被收取，因此没有监测它：{1}。除非显示了交易哈希，否则没有收取任何费用。 | {label}'s payment was not collected, so it is not watched: {reason}. Unless a transaction hash is shown, no fee was charged. | ✓ |
| filePaid | (template) | 已付款：{0} USD₮0，用于 {1}。Gris 将监测它直到 NaN年NaN月NaN日。X Layer 上的交易：{3} | Paid: {amount} USD₮0, for {label}. Gris will watch it until {date}. Transaction on X Layer: {tx} | ✓ |
| capacityFull | {0} was not added: Gris is at capacity ({1} watched files). Above 1,000 files, ask @tryGris on X. | {0} 未添加：Gris 已达容量上限（{1} 个监测文件）。超过 1,000 个文件，请在 X 上联系 @tryGris。 | {label} not added: Gris has reached its capacity limit ({max} watched files). Above 1,000 files, please contact @tryGris on X. | ✓ |
| freeWatching | Watching {0}. This is your free file. Extra files cost 2 USD₮0 for 30 days each, or 20 USD₮0 for up to 100 files of this app. | 正在监测 {0}。这是你的免费文件。额外文件每个 2 USD₮0（30 天），或支付 20 USD₮0 监测此应用最多 100 个文件。 | Watching {label}. This is your free file. Extra files 2 USD₮0 each (30 days), or pay 20 USD₮0 to watch at most 100 files of this app. | ✓ |
| atCap | (template) | (template) | {label} not added: {app} has reached the cap of the {plan} plan ({cap} files). No fee was charged. App Plus at 50 USD₮0 can watch at most 1,000 files. / Above 1,000 files, please contact @tryGris on X. | ✓ |
| underPlan | (template) | (template) | Watching {label} under the {plan} plan ({inUse}/{cap} files used, valid until {date}). Your 2 USD₮0 payment was not used, so no fee was charged. | ✓ |
| planEnded | (template) | (template) | {app}'s {plan} plan expired on {date}. Gris is still watching: {keep} (none). Stopped watching ({n}): {stopped} (none). Nothing was deleted. Pay again in the Gris console to resume watching. | ✓ |
| planWarn | (template) | (template) | {app}'s {plan} plan will expire on {date} (currently watching {inUse} files). To continue, please sign again in the Gris console before then. Otherwise, Gris keeps watching your free file and each separately paid file, and stops watching the rest; nothing will be deleted. | ✓ |
| fileLapsed | (template) | Gris 已停止监测 {0}：它的 30 天已于 NaN年NaN月NaN日 结束。没有删除任何内容。在 Gris 面板支付 2 USD₮0（30 天） 即可重新监测。 | Gris has stopped watching {label}: its 30 days ended on {date}. Nothing was deleted. Pay 2 USD₮0 (30 days) in the Gris console to watch it again. | ✓ |
| fileWarn | (template) | {0}：付费监测将于 NaN年NaN月NaN日 结束。如需继续，请在此之前到 Gris 面板支付 2 USD₮0（30 天）。否则 Gris 将停止监测它；不会删除任何内容。 | {label}: paid watching will end on {date}. To continue, please pay 2 USD₮0 (30 days) in the Gris console before then. Otherwise Gris will stop watching it; nothing will be deleted. | ✓ |
| unlinkReply | Unlinked {0} Telegram chat(s). Watching continues. | 已解除 {0} 个 Telegram 聊天的绑定。监测照常继续。 | Unlinked {n} Telegram chats. Watching continues as usual. | ✓ |
| unlinkedByOwner | This chat was unlinked by the owner of {0}. | 此聊天已被 {0} 的所有者解除绑定。 | This chat has been unlinked by the owner of {circuit}. | ✓ |
| tgPrefix | Gris: {0} | Gris：{0} | Gris: {text} (full-width colon) | ✓ |
| relayTest | (template) | (template) | Test from Gris: your subscription to {names} is in effect. When a watched file loses a copy, or a node it uses has a problem, real alerts are sent like this. | ✓ |
| tgTest | (template) | (template) | Gris: test alert. This chat is linked to {files}. When a watched file loses a copy or a record, or a node it uses has a problem, real alerts are sent here like this. | ✓ |

## Bot replies (@tryGrisbot)

| Key | English | 中文 | Back-translation | Same meaning |
|---|---|---|---|---|
| linked | Linked. You'll get Gris alerts for {files} here. Send /stop to unlink. | 已绑定。你将在这里收到 {files} 的 Gris 提醒。发送 /stop 可解除绑定。 | Linked. You will receive Gris alerts for {files} here. Send /stop to unlink. | ✓ |
| help | To link this chat, subscribe on the Gris dashboard with "Also alert me on Telegram" ticked, then tap Open in Telegram. | 要绑定此聊天，请在 Gris 面板订阅时勾选“同时通过 Telegram 提醒我”，然后点击“在 Telegram 中打开”。 | To link this chat, please tick "Also alert me through Telegram" when subscribing in the Gris console, then click "Open in Telegram". | ✓ |
| unknown | This link was not found in a signed Gris subscription. If you just subscribed, wait a minute and tap the link again. | 在已签名的 Gris 订阅中找不到这条链接。如果你刚刚订阅，请等一分钟后再点一次链接。 | This link cannot be found in a signed Gris subscription. If you just subscribed, please wait one minute and tap the link again. | ✓ |
| expired | This link has expired (links last 30 minutes). Subscribe again on the Gris dashboard to get a new one. | 这条链接已过期（链接有效期 30 分钟）。请在 Gris 面板重新订阅以获取新链接。 | This link has expired (links are valid for 30 minutes). Please resubscribe in the Gris console to get a new link. | ✓ |
| used | This link was already used. Subscribe again on the Gris dashboard to get a new one. | 这条链接已被使用。请在 Gris 面板重新订阅以获取新链接。 | This link has been used. Please resubscribe in the Gris console to get a new link. | ✓ |
| stopped | Unlinked. This chat will get no more Gris alerts. Your TapeRelay inbox alerts are not changed. | 已解除绑定。此聊天将不再收到 Gris 提醒。你的 TapeRelay 收件箱提醒不受影响。 | Unlinked. This chat will no longer receive Gris alerts. Your TapeRelay inbox alerts are not affected. | ✓ |
| notLinked | This chat is not linked to any Gris subscription. | 此聊天没有绑定任何 Gris 订阅。 | This chat is not linked to any Gris subscription. | ✓ |
| status | This chat gets Gris alerts for: ⏎ {files} ({circuit}) ⏎ Send /stop to unlink. | 此聊天会收到以下文件的 Gris 提醒： ⏎ {files}（{circuit}） ⏎ 发送 /stop 可解除绑定。 | This chat will receive Gris alerts for the following files: ⏎ {files} ({circuit}) ⏎ Send /stop to unlink. | ✓ |

## Errors from shared modules, as the site says them in Chinese

| English (pattern) | 中文 | Back-translation | Same meaning |
|---|---|---|---|
| ^paste a share link, a 64-character manifest hash, or a circuit name such as 1\.2\.0$ | 请粘贴分享链接、64 位清单哈希，或电路名称（例如 1.2.0） | Please paste a share link, a 64-character manifest hash, or a circuit name (for example 1.2.0) | ✓ |
| ^this share link has no file key \(#k=\.\.\.\), so its blocks cannot be listed without the owner$ | 这条分享链接没有文件密钥（#k=...），没有所有者就无法列出它的块 | This share link has no file key (#k=...); without the owner its blocks cannot be listed | ✓ |
| ^not a TapeRelay share link$ | 这不是 TapeRelay 分享链接 | This is not a TapeRelay share link | ✓ |
| ^that hash is not a public file manifest \(it may be an encrypted file: use its share link\)$ | 该哈希不是公开文件的清单（它可能是加密文件：请使用其分享链接） | That hash is not the manifest of a public file (it may be an encrypted file: please use its share link) | ✓ |
| ^the index does not match the manifest size$ | 索引与清单中的大小不符 | The index does not match the size in the manifest | ✓ |
| ^not an X Layer circuit name \(for example 1\.2\.0\)$ | 不是 X Layer 电路名称（例如 1.2.0） | Not an X Layer circuit name (for example 1.2.0) | ✓ |
| ^processor (\S+) does not exist$ | 处理器 $1 不存在 | Processor $1 does not exist | ✓ |
| ^(\S+) has no TapeRelay discovery file$ | $1 没有 TapeRelay 发现文件 | $1 has no TapeRelay discovery file | ✓ |
| ^no node could serve (\S+): (.*)$ | 没有节点能提供 $1：$2 | No node can serve $1: $2 | ✓ |
| ^X Layer RPC did not answer \((.*)\)$ | X Layer RPC 没有响应（$1） | X Layer RPC did not respond ($1) | ✓ |
| ^the RPC took longer than 15 s$ | RPC 响应超过 15 秒 | RPC response exceeded 15 seconds | ✓ |
| ^rpc timeout$ | RPC 超时 | RPC timed out | ✓ |
| ^bad object hash$ | 对象哈希无效 | Object hash is invalid | ✓ |
| ^(\S+) answered (\d+)$ | $1 返回 $2 | $1 returned $2 | ✓ |
| ^(\S+) served bytes that do not match the hash$ | $1 返回的字节与哈希不符 | The bytes $1 returned do not match the hash | ✓ |
| ^object too large$ | 对象过大 | Object too large | ✓ |
| ^the tapeout transaction could not be read$ | 无法读取流片交易 | Cannot read the tapeout transaction | ✓ |
| ^no RPC answered \((.*)\)$ | 没有 RPC 响应（$1） | No RPC responded ($1) | ✓ |
| ^The signing session has ended\. Sign again to continue\.$ | 签名会话已结束。请重新签名以继续。 | The signing session has ended. Please sign again to continue. | ✓ |
| ^Could not read who holds (\S+) on X Layer\. Nothing was signed or sent; try again\.$ | 无法在 X Layer 上读取 $1 的持有人。没有签名，也没有发送任何内容；请重试。 | Cannot read the holder of $1 on X Layer. No signature, and nothing sent; please retry. | ✓ |
| ^The wallet account (\S+) does not hold (\S+); (\S+) does\. Switch your wallet to that account and try again\. Nothing was signed or sent\.$ | 钱包账户 $1 不是 $2 的持有人，持有人是 $3。请把钱包切换到该账户后重试。没有签名，也没有发送任何内容。 | Wallet account $1 is not the holder of $2; the holder is $3. Please switch the wallet to that account and retry. No signature, and nothing sent. | ✓ |
| ^Check the file with my signature first, then repair\.$ | 请先用我的签名检查文件，再进行修复。 | Please first check the file with my signature, then repair. | ✓ |
| ^Too many blocks to watch in one subscription \((\d+) parts, at most (\d+)\)\.$ | 一次订阅中要监测的块太多（共 $1 部分，最多 $2 部分）。 | Too many blocks to watch in one subscription ($1 parts in total, at most $2 parts). | ✓ |
| ^The wallet request was cancelled or timed out\. Click again\.$ | 钱包请求已取消或超时。请再点一次。 | The wallet request was cancelled or timed out. Please click once more. | ✓ |
| ^Your wallet reports that you rejected the request\. Nothing was signed\. If you did not, click again\.$ | 你的钱包显示你拒绝了这次请求。没有签署任何内容。如果你并没有拒绝，请再点一次。 | Your wallet shows you rejected this request. Nothing was signed. If you did not reject it, please click once more. | ✓ |
| ^Failed to fetch$ | 网络请求失败 | Network request failed | ✓ |

## Payment refusal reasons, in Chinese

| English (pattern) | 中文 (sample) | Back-translation | Same meaning |
|---|---|---|---|
| ^the amount is not a Gris plan \(2, 20 or 50 USD₮0\)$ | 该金额不对应任何 Gris 方案（2、20 或 50 USD₮0） | That amount does not correspond to any Gris plan (2, 20 or 50 USD₮0) | ✓ |
| ^no EIP-3009 authorization in the payment$ | 付款中没有 EIP-3009 授权 | There is no EIP-3009 authorization in the payment | ✓ |
| ^not an x402 v2 payment$ | 不是 x402 v2 付款 | Not an x402 v2 payment | ✓ |
| ^wrong scheme or network \(needs exact on (.+)\)$ | 付款方式或网络错误（需要 {1} 上的 exact 方式） | Payment method or network wrong (needs the exact method on {network}) | ✓ |
| ^wrong token \(needs USD₮0 on X Layer\)$ | 代币错误（需要 X Layer 上的 USD₮0） | Token wrong (needs USD₮0 on X Layer) | ✓ |
| ^wrong recipient$ | 收款方错误 | Recipient wrong | ✓ |
| ^wrong amount \(needs (.+) USD₮0\)$ | 金额错误（需要 {1} USD₮0） | Amount wrong (needs {a} USD₮0) | ✓ |
| ^bad validity window$ | 有效期无效 | Validity period invalid | ✓ |
| ^not valid yet$ | 尚未生效 | Not yet in effect | ✓ |
| ^expired \(the payment is valid for one hour after signing; sign again\)$ | 已过期（付款在签名后一小时内有效；请重新签名） | Expired (the payment is valid within one hour after signing; please sign again) | ✓ |
| ^validity window longer than Gris accepts$ | 有效期超出 Gris 接受的范围 | Validity period exceeds what Gris accepts | ✓ |
| ^bad nonce$ | nonce 无效 | nonce invalid | ✓ |
| ^the payment signature does not match its payer$ | 付款签名与付款人不符 | Payment signature does not match the payer | ✓ |
| ^this payment was already used \(same nonce\)$ | 这笔付款已被使用过（nonce 相同） | This payment has already been used (same nonce) | ✓ |
| ^verify failed \((.*)\)$ | 验证失败（{1}） | Verification failed ({x}) | ✓ |
| ^verify refused: (.*)$ | 验证被拒绝：{1} | Verification rejected: {x} | ✓ |
| ^settle failed \((.*)\)$ | 结算失败（{1}） | Settlement failed ({x}) | ✓ |
| ^settle refused: (.*)$ | 结算被拒绝：{1} | Settlement rejected: {x} | ✓ |
| ^that settle transaction was already credited$ | 该结算交易已经入账 | That settlement transaction has already been credited | ✓ |
| ^the settle transaction has no receipt on X Layer yet \(tx (\S+)\)$ | 该结算交易在 X Layer 上还没有回执（交易 {1}） | That settlement transaction has no receipt on X Layer yet (transaction {tx}) | ✓ |
| ^the settle transaction failed on chain \(tx (\S+)\)$ | 该结算交易在链上执行失败（交易 {1}） | That settlement transaction failed on chain (transaction {tx}) | ✓ |
| ^no USD₮0 Transfer of the exact amount from the payer to Gris in that transaction \(tx (\S+)\)$ | 该交易中没有从付款人转给 Gris 的确切金额 USD₮0（交易 {1}） | There is no USD₮0 of the exact amount from the payer to Gris in that transaction (transaction {tx}) | ✓ |
| ^you already have (App Plus\|App) until (\S+); (App Plus\|App) would lower your cap, so it was not bought\. Nothing was charged$ | 你已有undefined方案，有效期至 {2}；undefined会降低你的上限，因此没有购买。没有收取任何费用 | You already have the {plan} plan, valid until {date}; {plan2} would lower your cap, so it was not bought. No fee was charged | ✓ |
| ^Gris is at capacity \(([\d,]+) watched files across all apps\), so (.+) could not be served and was not (bought\|paid for)\. Nothing was charged\. Above ([\d,]+) files, ask @tryGris on X\.$ | Gris 已达容量上限（所有应用共 {1} 个监测文件），因此无法提供 {2} 的监测，没有收款。没有收取任何费用。超过 1,000 个文件，请在 X 上联系 @tryGris。 | Gris has reached its capacity limit ({max} watched files across all apps), so it cannot provide the {plan} plan / watching of {label}; not bought / not collected. No fee was charged. Above 1,000 files, please contact @tryGris on X. | ✓ |
