# Gris

[English](README.md) · 中文说明

**Gris：去中心化存储的可用性层。为存储节点是否兑现承诺，提供独立证明。**

**基于 TapeOut 本身构建。** 每个节点的评级都由我在 TapeOut 上流片的电路（`1.2.449`，25 个与非门、2 个锁存器）在 X Layer 上计算；面板通过 DeWEB 从链上提供；提醒以密封的 TapeRelay 电路消息发送。[无需钱包，亲自重算电路](https://1-2-449.tapekit.org/#/circuit)。

**为什么别的方法发现不了：** TapeRelay 节点一旦不再记录某个文件，仍会继续提供其字节 30 天，之后才删除。所以在文件消失之前，所有无密钥检查（HEAD、GET、在线探测）都显示健康；只有所有者签名查询的记录清单能看到这个缺口，Gris 会把它变成一条提醒，并且签名一次即可修复。[看主网上的真实案例](#主网11月27日无密钥检查与-gris-的对比)。

网站会根据浏览器或手机的语言自动显示中文（任何以 “zh” 开头的语言），页头的 “中文 / EN” 可以随时切换。

### 主网，11月27日：无密钥检查与 Gris 的对比

同一文件（`gris-test.txt`），同一节点（relay2），主网上真实的释放操作。时间为拉各斯时间（UTC+1）。

| | 无密钥检查：向 relay2 发 HEAD 请求 | Gris 监测服务，无密钥评级 | Gris，所有者签名检查 |
|---|---|---|---|
| 释放之前 | `200 200 200` | 健康 | relay2：3 块全部有记录 |
| 释放之后，14:24 | `200 200 200`，字节仍在提供 | relay2 健康（周期 498830，15:01） | relay2：3 块中 3 块已不再记录。**副本偏少。** 15:01 发出提醒 |
| 签名一次之后，15:05 | 仍在提供 | 健康 | 已认领回 3 块，每一块都有记录。**完好。** 16:01 解除提醒 |

无密钥监控会在这 30 天里一直报告文件健康，直到它被删除。HEAD 结果来自释放脚本自身的输出（`spikes/src/release-one.ts`）；周期那一行来自监测服务的日志；截图见下文。

## 要解决的问题，Gris 的不同之处

### Gris 解决什么问题

去中心化存储建立在信任之上：节点说它存着你的文件，但没有独立的一方去核对。在 TapeRelay 上，问题比宕机更隐蔽。节点一旦不再记录某个文件，仍会继续提供其字节 30 天，之后才删除，所以在文件消失之前，所有外部检查都显示健康。所有者往往在丢失之后才知道。X Layer 上把文件存在 TapeRelay 的 25 个应用中，有 2 个把全部副本放在同一个节点上，一个节点宕机，它们的所有文件都会随之不可用。

### 与现有方案有何不同

在线监控和 HEAD 检查只能看到字节是否还在提供，所以看不到这 30 天的静默删除。上表就是 11月27日主网上的证据：无密钥检查返回 `200 200 200`，而 Gris 发现了被删除的记录、发出了提醒，所有者签名一次就完成了修复。Gris 也不轻信任何节点的说法：

- **独立检查。** Gris 自己检查每个节点上的每个副本。
- **链上评级。** 每个节点的评级都由在 TapeOut 上流片的电路在 X Layer 上计算，任何人都可以[无需钱包重算](https://1-2-449.tapekit.org/#/circuit)。
- **提醒送到所有者身边。** 密封的 TapeRelay 消息，以及通过 [@tryGrisbot](https://t.me/tryGrisbot) 发送的 Telegram 提醒（中文用户会收到中文提醒）。
- **签名一次即可修复。**
- **支付已上线。** 方案通过 OKX 在 X Layer 上的 x402 以 USD₮0 支付（见下方[方案与价格](#方案与价格)）。第一笔付款于 11月29日在主网完成结算，这是我自己两个钱包之间的测试：[`0x080959b0…5bddbe0f`](https://www.oklink.com/x-layer/tx/0x080959b0efe2697a2ba6280b3ba8ac6d9d739881bb66503764010a955bddbe0f)。

## 评委：3 分钟体验路径

1. **无需钱包，30 秒。** 打开 https://1-2-449.tapekit.org/#/check （或镜像站 https://trygris.vercel.app/#/check ），点击“试试 TapeRelay 白皮书”，即可看到**完好**和覆盖图。
2. **链上评级。** 节点页面（`#/nodes`）读取 X Layer 上的[评分合约](https://www.oklink.com/x-layer/address/0xD99BBb647770e78AD7139F005c6900afB5fbdc02)。每个评级都来自[电路合约](https://www.oklink.com/x-layer/address/0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb)上的 TapeOut 电路 `1.2.449`（[流片交易](https://www.oklink.com/x-layer/tx/0x15ae084640ae7079ad20cf4bf3385d7281673b84afaf05e9695f0669e9458302)）。自 11月25日 06:00 UTC 首条记录起每小时一次：截至 12月2日 07:00 UTC，170 小时共 170 批，每批一笔交易（监测服务 nonce 170），无缺失。电路页面（`#/circuit`）以只读方式对最新周期重跑电路的 `step()`，“验证全部情况”会把全部 128 种情况在 X Layer 上跑一遍。
3. **主网上的完整闭环，11月27日。** relay2 真的删除了 `gris-test.txt` 的记录。所有者的签名检查发现了它（副本偏少，琥珀色），提醒于 15:01 到达 Telegram（我的运营机器人 [@tryGrisbot](https://t.me/tryGrisbot)）和 TapeRelay 收件箱，签名一次完成修复（认领回 3 块），16:01 解除提醒。时间为拉各斯时间（UTC+1）。评委无法以所有者身份签名，所以这次运行的截图就是证据，见[英文说明](README.md#for-judges-3-minutes)。
4. **自己验证，只读，无需密钥。** 在 `contracts/` 目录下，用 Foundry 的 `cast`：
   - `./script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02` 输出 `batches written: N` 和最新的 epoch，每个节点一行，然后是 `ok    the watcher is writing`。12月2日 07:00 UTC 时 N 为 170，此后每小时加一。
   - `./script/check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 https://trygris.vercel.app/` 对五个文件分别输出 `ok    <file> on the mirror matches the copy on chain (0x…)`。
5. **演示视频：** https://youtu.be/JOzDS6hDAq0 （2:18）。**智能体：** `node bin/gris-mcp.mjs` 启动只读 MCP 服务器（四个工具，stdio；设置见英文说明的 [For AI agents](README.md#for-ai-agents)）。

## 方案与价格

| 方案 | 价格 | 包含内容 |
|---|---|---|
| 检查链接 | 永远免费 | 任意分享链接，随时可查。无需钱包。 |
| 免费 | 免费 | 每个应用 1 个监测文件（一个应用即一个所有者电路）。 |
| 个人版（Personal） | 每个额外文件每 30 天 2 USD₮0 | 此应用多一个文件。 |
| 应用版（App） | 每 30 天 20 USD₮0 | 此应用最多 100 个监测文件。 |
| 应用增强版（App Plus） | 每 30 天 50 USD₮0 | 此应用最多 1,000 个监测文件。 |
| 超过 1,000 个文件 | 联系 [@tryGris](https://x.com/tryGris) | 网站上不提供这部分的付款。 |

从应用版升级到应用增强版，会按更高上限重新计算 30 天；不按比例折算。方案由实际支付的金额决定（恰好 2、20 或 50 USD₮0），绝不由页面上的说法决定。每 30 天再签名一次即可续费；不会自动扣款。付款只需在钱包中签署一份 EIP-3009 授权（无需 gas）；它随密封、已签名的订阅一起发送，监测服务通过 OKX 在 X Layer 上的 x402 结算服务完成结算，并在链上确认 USD₮0 转账后才入账。付费文件到期前三天，所有者会收到提醒（TapeRelay 消息和已绑定的 Telegram），之后 Gris 停止监测它；不会删除任何内容。

## 链接

- 正式站点（通过 DeWEB 从链上提供）：**https://1-2-449.tapekit.org/**（电路 `1.2.449`，容器 [`0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12`](https://www.oklink.com/x-layer/address/0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12)）
- 在 TapeTape 中打开：**`tape://1.2.449.tape/`**（输入 `1.2.449` 也可以）
- 快速镜像站（Vercel）：https://trygris.vercel.app/
- 评分合约：[`0xD99BBb647770e78AD7139F005c6900afB5fbdc02`](https://www.oklink.com/x-layer/address/0xD99BBb647770e78AD7139F005c6900afB5fbdc02)
- 电路合约（评级处理器）：[`0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb`](https://www.oklink.com/x-layer/address/0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb)，评级电路 ID 1
- 监测服务（写入记录，只持有 gas）：[`0x8781A2B6eD3efBFA325edA07E2505db0c4A22405`](https://www.oklink.com/x-layer/address/0x8781A2B6eD3efBFA325edA07E2505db0c4A22405)
- Telegram 提醒机器人：[@tryGrisbot](https://t.me/tryGrisbot)
- 最新动态：X 上的 [@tryGris](https://x.com/tryGris)
- 演示视频：https://youtu.be/JOzDS6hDAq0
- 完整的英文说明（架构、签名功能、测试与证据）：[README.md](README.md)
- 中文术语表：[docs/i18n-glossary.md](docs/i18n-glossary.md)

本项目由我一人为 X Layer TapeOut Accelerate 黑客松独立开发。
