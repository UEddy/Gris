# Glossary: English to Simplified Chinese (zh-CN)

Built before any string was translated. TapeRelay and TapeOut terms come from TapeRelay's own Chinese whitepaper
("XIP - TapeRelay：基于端侧验证的去中心化文件与消息传递网络", TapeOut Team, 2026-11-11), the public file
`c6d5257342c998359ac01835c116a4ea1d1203faaa194c4e08e41a41ef9f1feb@1.2.0`, read on Dec 1 with this project's own reader
(the TapeRelay client's `readEncryptedFileWithKey`, from the share link in `config/targets.json`: 827,074 bytes, a
13-page PDF). So Gris uses the words TapeOut users already know. Quotes from the whitepaper are in the notes.

## Never translated

Gris, TapeRelay, TapeOut, TapeTape, DeWEB, X Layer, OKX, OKX Wallet, USD₮0 (and the ticker USDT0), x402, Telegram,
@tryGrisbot, @tryGris, node hostnames (relay1 to relay5, *.taperelay.com), circuit ids (1.2.449, 1.2.0), hashes,
addresses, transaction hashes and amounts. Also OKLink, Vercel and UEddy (names), and code shown as code.

## TapeRelay and TapeOut terms (from the whitepaper)

| English | 中文 | Note |
|---|---|---|
| node | 节点 | The whitepaper's full term is 通信节点 ("组成它的每一台中继服务器，称为通信节点"). The UI says 节点 for space; the meaning is the same. |
| file | 文件 | "大文件存储". |
| block | 块 | "文件切成 1 MiB 一块，每块是一个对象". Never 区块, which means a chain block; 区块 is used only for X Layer blocks (the proof's block number). |
| object | 对象 | "每个对象都以它的 SHA-256 哈希命名". |
| index (object) | 索引 / 索引对象 | "所有块的哈希按顺序存成索引对象". |
| manifest | 清单 | "一份清单罗列出了：文件名、类型、大小和最上层的索引对象". |
| envelope | 信封 | "另有一个信封，为每个接收者各包一份文件密钥". |
| record (n.), recorded | 记录, 有记录 / 记在名下 | "电路要保存的对象，在每个通信节点上都记在它名下". "no longer recorded" is 已不再记录 or 不再记在应用名下. |
| release | 释放 | "钱包签的释放立刻生效、不能恢复；开发者密钥签的释放，把对象放进回收站留七天". |
| claim (back) | 认领 | "分批认领再上传". Repair claims blocks back: 认领回. |
| repair | 修复 | The whitepaper describes it ("缺的从别家取下来核对后补上"); 修复 is the product word. |
| circuit | 电路 | "地址就是 TapeOut 电路的 ID". Circuit id: 电路 ID. Circuit NFT: 电路 NFT. |
| processor | 处理器 | TapeOut's own term (circuits live on processors). |
| app | 应用 | "DeWEB 上已有的应用可直接接入". |
| inbox | 收件箱 | Messages are "信件式的（存储转发、收件人来取）"; 收件箱 is the standard word. |
| message (circuit message) | 消息 (电路消息) | "端到端加密消息". |
| holder (of a circuit) | 持有人 | "地址归持有电路 NFT 的人", "持有人对这把公钥的签名". |
| operator | 运营方 | "运行 TapeRelay 通信节点的就是运营方". Operator id: 运营方编号 ("分配运营方编号的合约"). |
| discovery file | 发现文件 | "用户在电路容器里发布一个发现文件". |
| share link | 分享链接 | "客户端生成一条分享链接". |
| file key | 文件密钥 | "一把随机的文件密钥". |
| session (key) | 会话 (会话密钥) | "生成的一把会话密钥替这个地址操作". |
| developer key | 开发者密钥 | as in the whitepaper. |
| recycle bin | 回收站 | "把对象放进回收站留七天". |
| quota | 配额 | "计入它的配额". |
| package (an operator's storage package) | 套餐 | "存储和消息套餐". Used only for TapeRelay packages (package dates on the check page). |
| payment contract | 付款合约 | "通过付款合约买的存储和消息套餐由合约托管". |
| registry | 注册表 | "链上注册表". |
| (forced) cutoff | (强制)截止 | "运营方关停、违约或被截止时". |
| arbiter | 仲裁方 | not in the whitepaper; the usual word. |
| container | 容器 | "电路容器（TAP-10）". |
| verify, check (bytes against a hash) | 验证, 核对 | "按哈希或签名核对", "端侧验证". |
| hash | 哈希 | "SHA-256 哈希". |
| gas | gas | the whitepaper keeps gas in Latin ("无需 gas"). |
| mainnet | 主网 | "X Layer 主网". |

## Gris terms

| English | 中文 | Note |
|---|---|---|
| The availability layer for decentralized storage | 去中心化存储的可用性层 | the tagline. |
| owner (of an app) | 所有者 | the holder of the app's circuit; 所有者 is shorter in UI. |
| watch, watching | 监测 | "Gris watches your first file": Gris 免费监测你的第一个文件. |
| watcher | 监测服务 | the always-on process. |
| alert | 提醒 | owner-facing: a reminder that asks for action. Not 告警 (operations jargon). |
| subscribe / unsubscribe | 订阅 / 取消订阅 | |
| unlink (a Telegram chat) | 解除绑定 | link: 绑定. |
| signature, sign once | 签名, 签名一次 | "one signature" is 签名一次 (a verb phrase reads better than 一个签名). |
| keyless check | 无密钥检查 | |
| signed listing (of records) | 签名查询的记录清单 | the owner's listing of what each node records. |
| copy | 副本 | |
| coverage map | 覆盖图 | |
| grade, verdict | 评级 | healthy 健康, degraded 降级, down 宕机. |
| scorecard (contract) | 评分合约; page: 节点评分 | |
| epoch (hourly) | 周期 | one hourly grading period. |
| round | 轮 | one check round. |
| what-if | 假设分析 | |
| file verdicts | Alive 完好, Thin 副本偏少, At risk 有风险, Down 不可用 | |
| plan | 方案 | not 套餐, which is TapeRelay's operator package. |
| Personal / App / App Plus | 个人版 / 应用版 / 应用增强版 | plan names. |
| extra file | 额外文件 | |
| free file | 免费文件 | |
| renew | 续费 | "renew by signing again": 再签名一次即可续费. |
| no automatic charges | 不会自动扣款 | |
| settle (a payment) | 结算 | facilitator: 结算服务. |
| dashboard (in messages) | 面板 | not 控制台, which is what TapeRelay calls its own console; 面板 keeps the two apart. |
| canonical site / mirror | 正式站点 / 镜像站 | |
| circuit page terms | netlist 网表, tapeout 流片, tapeout transaction 流片交易, truth table 真值表, latch 锁存器, NAND gate 与非门, pin 引脚, state bit 状态位, input/output 输入/输出, simulator 模拟器 | standard Chinese EDA words; "tapeout" is 流片 in Chinese chip design. |
| badge | 徽章 | |
| agent | 智能体 | |

## Style

- Mainland Simplified Chinese, short UI labels, the register of a polished Chinese crypto product.
- Full-width punctuation in Chinese text (，。：；（）“”、？). Numbers, amounts, hashes and hosts stay in ASCII.
- A space between Chinese and Latin words or numbers (查看 relay2，2 USD₮0，30 天), as most Chinese tech products do.
- Dates: 2026年11月27日, or 11月27日 when the year is clear. Times: 15:01 UTC. Durations: 30 天, 30 分钟, 15 秒.
- No em dash (U+2014), en dash (U+2013) or the Chinese double dash (two U+2014): sentences are rewritten with ，：or 。 (checked by `test/i18n.test.ts`).
