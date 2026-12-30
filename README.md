# 桌边陪伴套件 · dsh-companion-suite

`dsh-companion-suite@0.1.2` 是一个面向 **DeepSeek Harness（DSH）** 的自有品牌整合套件：把现有的**对话气泡面板**、**网易云音乐搜歌/点歌/推荐/陪听**与可选的**桌边桌宠**能力整理成可安装、可卸载、可复现的一个包。

> **当前状态（2026-12-30）：`dsh-companion-suite@0.1.2` 已发布到公共 npm（registry 记录 `2026-12-30T12:24:03.604Z`，北京时间 20:24:03），`latest=0.1.2`。** `0.1.1` 已于 2026-12-28 发布（registry 记录 `2026-12-28T11:45:07.835Z`），`0.1.0` 已于 2026-12-27 发布；三个版本的公开 GitHub 仓库 [youhuen/dsh-companion-suite](https://github.com/youhuen/dsh-companion-suite) 发布提交与 annotated tag `v0.1.0`、`v0.1.1`、`v0.1.2` 均已推送并保留。0.1.2 的功能代码与 0.1.1 相同，只同步版本号与文档；它先在 DSH `0.4.0-rc.2` 的干净隔离 profile 上对 0.1.1 tarball 完成兼容验收，随后又从公共 npm 在全新独立 `DSH_HOME` 的 profile 完成安装、doctor、`--dump-config`、真实启动、客户端模块与只读路由验收（见发布手册 §4.4）。awesome-dsh-plugin 收录 PR [#27923](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923) 已于 2026-12-29 19:53:54 UTC 合并，条目 `data/plugins/youhuen__dsh-companion-suite.yml` 已在上游 `main`；GitHub Release 尚未创建。发布记录和步骤见 [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)。本包**不会**发到 jx70、changjiang91、takboo 等原作者账号或原包名下。

> 发布说明：npm 上每个已发布版本的 tarball（`0.1.0`、`0.1.1`、`0.1.2`）都是不可变快照，其中 README/CHANGELOG 是发布前打包时的文字；`0.1.2` 的 tarball 里记录的是发布前准备状态。真实发布时间、shasum/integrity 与公共 registry 验收结果更新在发布后的文档提交里（只追加到 GitHub `main`，不改写 npm 快照或已发布 tag）。

> **我们只是整合并加上自己的改动。** 网易云插件底座来自 **jx70** 的 MIT 项目 `dsh-cloudmusic-player@0.6.2`；套件自有新增/修改按 **AGPL-3.0-or-later** 发布，原 MIT 声明完整保留。完整来源账本见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)、[`docs/SOURCES.md`](./docs/SOURCES.md)。

## 这个包带来什么

| 能力 | 是否内置 | 说明 |
|---|---|---|
| 侧栏「对话」气泡面板 | **内置** | 自有 `dsh-dialogue-viewer` 并入：实时气泡查看当前会话，支持给助手发文字/图片和语音输入；会话切换时正确重绑，发送失败保留草稿并可重发 |
| `cloudmusic_player` 网易云控制 | **内置** | 唯一注册的一套工具：播放/暂停/切歌/进度/音量/歌词/每日推荐/播放模式/收藏等（上游 MIT 底座） |
| `search` 搜歌、`play_song` 按名点歌 | **内置（我们的新增）** | 真实网易云数据；同名/多歌手版本歧义时返回 `needs-confirmation` 候选，**确认前不播放**；按 `index`/`songId` 确认后点播并复核当前曲目 |
| `recommend` 推荐候选 | **内置（我们的新增）** | 每日推荐/已喜欢/相似/氛围关键词搜索，**只读**：不自动播放、不改队列、不收藏；主来源失败时尽量降级每日并如实标注 |
| `listen_on/listen_off/listen_status` 陪听换歌事件 | **内置（我们的新增）** | 默认开（构造即开启；`defaultEnabled:false` 可默认关）、仅本次运行有效，`listen_off` 临时关闭、重启/重载恢复默认开；DSH 右下角悬浮播放器展开态的「陪听 · 开/关」小胶囊按钮可直接切换；只在本机网易云真的换到另一首歌并稳定播放后，向 DSH 当前可用聊天会话投递真实歌名/歌手/进度事件；去重、冷却、不补发、不因助手自己换歌而死循环 |
| 桌宠（鲸鱼、动作、语音输入/输出） | **可选，不内置** | 以锁定 npm 依赖引用 `@takboo/dsh-coopanion@0.4.27`；套件自己的 tarball 不内嵌其源码、鲸鱼纹理或受限美术/托盘图标，桌宠功能不随安装自动启用。依赖由 npm 安装时获取，其自带/要求的美术资源由使用者按原许可合规使用，本套件不代为分发或授权 |
| Qwen3-ASR、SenseVoice、yu01 RVC、YuVoice Studio、GPT-SoVITS/coo123 | **不包含** | 均为外部可选/自备模型与软件，本套件不打包、不下载、不假装内置；详见 [`docs/MODELS.md`](./docs/MODELS.md) |
| 记忆、观景台、QQ×B站、鲸镇、dsh-dfy-voice 等 | **不包含** | 各自独立安装/运行；见 [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md) |

功能矩阵的完整口径（含未装时的降级行为）见 [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md)。

## 安装（npm 0.1.0 / 0.1.1 / 0.1.2 已发布；`latest=0.1.2`）

要求：DSH `>=0.3.0-rc.4 <0.4.0`（`engines.dsh`；该声明本次未改），Node.js `>=22.19`，pnpm 由 DSH 管理。套件同时已在 DSH `0.4.0-rc.2` 上完成隔离安装与启动验收（见发布手册 §4.4）。推荐从公共 npm 安装；只想离线复现时也可用本地 tarball：

```powershell
# 从 npm（刚发布 24 小时内请显式写版本号，pnpm 可能跳过太新的 latest）
dsh plugin --profile <你的profile> add dsh-companion-suite@0.1.2

# 或从仓库自带的本地 tarball 离线安装
dsh plugin --profile <测试用新profile> add <套件目录>\dist\dsh-companion-suite-0.1.2.tgz
```

- **先在测试 profile 验证**，不要拿正在用的 `desktop` 当小白鼠；我们的预检也不动你的日常 profile。
- 若之前装过旧的 `dsh-cloudmusic-player` 或 `dsh-dialogue-viewer`，请先在 profile 中停用/移除旧包，避免 `cloudmusic_player` 工具重名。套件清单还会先压制旧 id 作兜底（实际效果以你所用 DSH 版本的安装验收为准）；`dsh-companion-suite-doctor --profile <名字>` 只读提示残留，套件不自动删除任何伙伴数据。
- 停用/卸载：在 DSH 插件管理中禁用或 `dsh plugin --profile <你的profile> remove dsh-companion-suite`；不会删聊天记录、网易云缓存或其他数据。

## 使用

### 网易云搜歌/点歌/推荐/陪听

前提：本机已安装**网易云音乐客户端**。`search` 是只读公开搜索，不需要登录；`play_song`、`recommend`（每日/已喜欢/相似）等需要客户端已登录（复用客户端登录 Cookie）。客户端没开、未登录或无法确认切歌时，工具如实返回 `ok:false` 和原因，不编造结果。

示例（在 DSH 对话中直接说，或让助手调用 `cloudmusic_player`）：

- 「搜一下《夜生香》 Kira」→ `action: "search", query: "夜生香", artist: "Kira"`（只读）
- 「放这首」→ 助手从真实候选里给出 `index` 或 `songId`，或明确 `query`/`query+artist`；有同名多版本时先让伙伴选，**不瞎猜**
- 「推几首歌听听」→ `action: "recommend", count: 4`（只给候选，不自动播放）
- 「放第一首」→ 对上一次推荐/搜索候选 `index: 1` 执行 `play_song`（真正点播并复核）
- 「一起听歌 / 陪我听」→ `action: "listen_on"`；「先不陪了」→ `action: "listen_off"`；`listen_status` 查看开关、当前曲目、最近投递/跳过原因
- 也可以用鼠标：DSH 右下角悬浮播放器**展开**后，底行「今日推荐」旁边多了「陪听 · 开/关」小胶囊按钮——点一下切换（亮粉色实心=开、灰色描边=关），工具侧开了/关了按钮也会跟着变；它只切陪听开关，不会暂停、点歌或改队列

陪听事件只包含真实播放进度和曲名/歌手；助手不应编造歌词。`play_song` 只会向已登录的客户端发点播指令并复核是否切到目标曲，客户端未开、未登录、无版权或未确认成功时都会如实报错。

### 配置

在 DSH profile 的套件配置（或 `cordis.patch.yml` 对应 `companion-suite-cloudmusic.config`）中可设置：

```yaml
listenChatCwd: ''            # 留空=跟随 DSH 当前可用会话；填写=只投递到该聊天工作区
listenAssistantName: '助手'   # 仅文案
listenPinPath: ''            # 留空=用户目录 .dsh-companion-suite/chat-pin.json
listenVoiceHost: '127.0.0.1' # 可选语音占用探测 GET /voice-mute
listenVoicePort: 17897
```

- **不再有任何个人硬编码**：没有写死的聊天目录、QQ 号、热词或个人路径；聊天会话由 DSH `sessionController` 当前可用普通会话解析。
- 可选语音探测只用于避免与语音输出抢占：未装/未开/地址错误时不会假称送达，会记 `skippedVoiceCheckFailed` 或按状态安全跳过。
- 桌宠检测不到/不可见/被挂起时同样跳过并记录 `skippedPetOffline`，不会报成功；投递前的曲目又被换走则记 `skippedStale`。

## 安全、隐私与数据

- 本包不包含密钥、Cookie、聊天记录、个人路径、模型权重、个人音色或参考音频；`.git`、`node_modules`、开发缓存不进 tarball（`pnpm run verify:pack` 自动检查）。
- API 只访问本机网易云客户端/其已登录 Cookie 与公开网易云 Web 接口；陪听投递只走 DSH 当前可用会话。
- 卸载/禁用不删数据；`listen` 开关只在内存，默认开启，`listen_off` 只是临时关闭，重启/重载恢复默认开启（`defaultEnabled:false` 可默认关闭）。
- 许可证与使用限制：`yu01` 模型/索引与 YuVoice Studio 为 **CC BY-NC-SA 4.0**（禁止商用、冒充他人）；`coo123` 为伙伴自训、非公开开源模型；本套件不附带、不代发。

## 文档

- [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)：第三方声明与来源总账（纳入代码、传递依赖、模型摘要、许可证索引）。
- [`docs/SOURCES.md`](./docs/SOURCES.md)：逐来源/逐文件作者、版本、许可、我们改了什么。
- [`docs/MODELS.md`](./docs/MODELS.md)：Qwen3-ASR 1.7B int8、SenseVoice、GPT-SoVITS/coo123、yu01 RVC、YuVoice Studio 等核对表与限制。
- [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md)：功能矩阵、可选组件来源/安装/兼容性、旧插件共存与降级口径。
- [`docs/EXTENDING.md`](./docs/EXTENDING.md)：架构、已验证 vs 仅预留的扩展点、最小加工具示例。
- [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)：发布步骤、账号确认点、发布后干净安装验收、awesome-dsh-plugin 投稿条目与 PR 流程。
- [`CHANGELOG.md`](./CHANGELOG.md)：套件版本变更；网易云上游历史见 `plugins/cloudmusic/CHANGELOG.upstream.md`。

## 开发与测试

```powershell
pnpm install --frozen-lockfile
pnpm test                  # 根测试
pnpm run test:upstream     # 网易云插件目录全部测试（上游原有测试 + 本地新增的陪听测试）
pnpm run verify:licenses   # 校验 lockfile 生产依赖许可证账本
pnpm run verify:pack       # 打包卫生与内容检查
pnpm pack --pack-destination dist   # 生成 dist/dsh-companion-suite-0.1.2.tgz
```

测试覆盖：真实数据结构下的搜歌/按名点歌（注入 fake 网易云响应）、候选歧义需确认不播放、推荐只读且不改队列、陪听默认开启/开关/去重/冷却不补发/自触发抑制、/listen 路由与按钮读写（GET/POST、坏 body 400、未知方法 405）、会话重绑与 pin 失效、桌宠不可见/语音占用/目标会话不可用/缺配置的安全降级、doctor 旧插件冲突与坏 profile 安全降级；原有上游测试全部保留运行。根目录 34 项（`test/*.test.mjs`）与网易云插件目录 165 项（`plugins/cloudmusic/test/*.test.mjs`）均通过。

已在隔离的新 DSH `0.3.0-rc.5` web profile 用本地 tarball 实装并真实启动验证：两个客户端模块均被宿主页面列出，云音乐 `state`/`health` 只读路由返回 200，隔离卸载后哨兵数据保留。记录见 [`docs/PUBLISHING.md`](./docs/PUBLISHING.md) §4.1（0.1.0）；0.1.0 的公共 npm 验收见 §4.2，0.1.1 的公共 npm 验收见 §4.3。针对 DSH `0.4.0-rc.2`，0.1.1 tarball 的隔离兼容验收，以及从公共 npm 在独立干净 profile 安装 `0.1.2` 并完成 doctor、真实启动、两个客户端模块与只读路由的验收，记录见 §4.4。

## 许可证与署名

- 套件自有部分：**AGPL-3.0-or-later**（全文 `LICENSE`）。
- 并入的 `dsh-cloudmusic-player@0.6.2`（jx70）为 **MIT**；MIT 原文保留在 `plugins/cloudmusic/LICENSE` 与 `licenses/dsh-cloudmusic-player-MIT.txt`。我们在此基础上新增/修改的部分（`lib/discover.mjs`、`lib/listen.mjs`、`lib/listen-route.mjs`、`index.js`、`lib/player.mjs`、`client.js` 的入口 id 与陪听开关 UI、`package.json` 及文档/测试）同样以 AGPL-3.0-or-later 发布，原版权与许可声明不变。
- `@takboo/dsh-coopanion` 为 **AGPL-3.0-or-later** 锁定依赖，其受限美术不随包、由使用者合规自备。
- 其余传递依赖与模型的许可证见 `THIRD_PARTY_NOTICES.md`、`licenses/`、`docs/MODELS.md`。本套件与 jx70、changjiang91、takboo、模型作者均无隶属或官方背书关系。
