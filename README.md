# 桌边陪伴套件 · dsh-companion-suite

`dsh-companion-suite@0.3.6` 是一个面向 **DeepSeek Harness（DSH）** 的整合套件：把桌边对话、网易云音乐陪听、语音桥接与自动朗读、四层记忆宿主桥、鲸镇观景台、工作区共享进度卡、安装体检面板，以及可选的桌宠语音静音闸门补丁，整理成**一个可安装、可卸载、可复现的包**。

> **当前状态：`dsh-companion-suite@0.3.6`（2027-01-02，已发布到公共 npm `latest=0.3.6` 与 GitHub Release [`v0.3.6`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.3.6)）**：包含 0.3.5 的陪听「暂停几秒后继续播放」续播反馈与套件详情页「运行环境与语音试听」面板（缺的示例语音可一键下载并校验 SHA256，可试听内置示例语音），并修复了 0.3.5 在实机暴露的问题：按住语音键打断后松开不再补读（安静结束）；GPT-SoVITS 健康检查超时不再重复拉起引擎（端口复用 + PID 锁文件），避免重复加载模型抢占 GPU；自动朗读开场白兜底默认关闭。0.3.5 已撤回，升级请用 0.3.6。大型引擎/模型/宠物本体仍不随 npm 包附带：面板提供真实体检与来源说明，自备组件与上游许可详见 `docs/SOURCES.md`；套件仍不捆绑、不覆盖 `@takboo/dsh-coopanion`。

## 写在前面（个人自用）

我们终于有自己的桌宠啦！这里是我和伙伴自用的小窝：不外卖、不营业，只是把我们喜欢的桌边陪伴功能整合在一起，按我们的需要一点点改过，再打包留给自己用。

**桌宠由独立的 `@takboo/dsh-coopanion@0.4.27` 提供**：使用者自行安装/配置（本机使用 profile `file:` 定制包）；本套件不打包、不插入、不覆盖、不停用它，贴图与定制语音层不随包分发。

这个包里装着我们的桌边对话气泡面板（0.2.3 起未配置时默认绑定聊天记录工作区与桌宠 17897，并自动重建聊天）、网易云音乐陪听（0.2.4 起手动/非日推换歌缺歌名歌手时从 `PlayerService` 合并状态补全，且只在 `songId` 一致时采用）、语音工具与自动朗读（0.2.1 起分句边合成边播，首声不用等整段说完；0.2.2 起气泡与最终回复同一句只念一次；0.2.5 起支持按工作区隔离、静音暂存恢复、并行 GPU 推理与首块超时开场句兜底）、变声与 QQ 语音桥接、小鲸鱼四层记忆宿主桥、鲸镇观景台、共享进度卡只读注入（0.2.2 起支持只取摘要区），以及可选启用的桌宠语音静音闸门补丁。它们来自很多原作者的成果，我们只是把现有的东西整合并加上自己的改动；完整来源与许可逐一列在下面与出处文档里。

> 圣诞装·红鼻子是我们个人自用的外观附件，素材取自 [Pal-AI-Lab/Coopanion](https://github.com/Pal-AI-Lab/Coopanion) `v0.2.31`（commit `69cf192e01925ef830343c55ac7a77dcc3aee13b`），**只在 [GitHub Releases](https://github.com/youhuen/dsh-companion-suite/releases) 作为独立附件提供，不在 npm 包 tarball 内**。鲸鱼贴图由 OpenAI 图像模型按参考图生成、原设「溟月」（上善无形）、DeepSeek 女仆装二创参考 ZipZipPipe，**贴图不在 AGPL 授权范围内**，我们只是个人自用移植、不声称原创；详见 [`extras/coopanion-xmas-outfit/README.md`](./extras/coopanion-xmas-outfit/README.md)。

> **我们只是整合并加上自己的改动。** 网易云插件底座来自 **jx70** 的 MIT 项目 `dsh-cloudmusic-player@0.6.2`；语音工具/自动朗读源自 **changjiang91** 的 MIT 扩展 `dsh-dfy-voice`；其余套件自有新增/修改按 **AGPL-3.0-or-later** 发布，各 MIT 原声明完整保留。完整来源账本见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)、[`docs/SOURCES.md`](./docs/SOURCES.md)。

## 这个包带来什么

一个 tarball 内含 **7 个宿主行插件**（`cordis.patch.yml` 统一注册），另附一个默认只检查、不自动运行的独立补丁脚本：

| 能力 | 是否随包 | 说明 |
|---|---|---|
| 侧栏「对话」气泡面板 | **内置** | 自有 `dsh-dialogue-viewer` 并入：实时气泡查看当前会话，支持给助手发文字/图片和语音输入；会话切换时正确重绑，发送失败保留草稿并可重发 |
| `cloudmusic_player` 网易云控制 | **内置** | 唯一注册的一套工具：播放/暂停/切歌/进度/音量/歌词/每日推荐/播放模式/收藏等（上游 MIT 底座）；另有 `search` 搜歌、`play_song` 按名点歌、只读 `recommend` 推荐、`listen_on/listen_off/listen_status` 陪听换歌事件（默认开、悬浮播放器有「陪听 · 开/关」按钮） |
| 语音桥接与自动朗读 | **内置桥接，引擎外部** | `dfy-voice` 插件提供 `dfy_voice_status`、`dfy_voice_convert`、`dfy_voice_send_qq`、`dfy_pet_walk` 工具；可选自动朗读（默认关）把回复经外部 GPT-SoVITS 合成干声、外部 YuVoice 转成 yu01 音色后在本机播放。**模型、YuVoice Studio、GPT-SoVITS、QQ/OneBot 发送端都不随包**，需自备并配置 |
| 四层记忆（鲸鱼识海） | **内置宿主桥，外部工程** | `whale-memory` 插件提供 `whale_memory_recall`、`whale_memory_remember`、`whale_memory_diary`、`whale_memory_status`，每轮按用户消息召回旧事注入、支持写入与日记；实际记忆库由外部工程 `little-whale-memory V2.0.2` 提供（**不随包**），未安装时如实报错不崩 |
| 鲸镇观景台 | **内置前端/宿主路由，服务外部** | `whale-town-viewer` 提供观景台页面与 `/whale-town/api/...` 路由：只读状态/聊天室、总开关（上线/休眠自动跑腿控制）。本机鲸镇服务、游戏/账号凭据与状态文件由使用者自备（**不随包**）；服务未启动时只读提示离线，不拖垮 DSH |
| 工作区共享进度卡 | **内置（只读注入）** | `daily-progress` 插件按配置的 `targetWorkspace` 匹配工作区，把共享进度卡（默认路径由配置指定，如 `进度.md`）只读注入该工作区会话的系统提示；不写卡、不改配置；未配置时不注入 |
| 安装体检与语音试听面板 | **内置（`plugins/setup`）** | 套件插件详情页内的「运行环境与语音试听」：体检内置组件/示例语音/本机 TTS 与 RVC 服务；缺失的示例语音包可**一键下载**（GitHub Release 小资产，SHA256 校验 + 解压到用户数据目录）；可选一句内置语音试听。大型引擎/模型仅显示就绪状态与来源说明，不伪造下载 |
| 桌宠语音静音闸门补丁 | **随包脚本，opt-in** | `scripts/coopanion-mute-gate.mjs`（`dsh-companion-mute-gate`、`pnpm patch:companion-mute-gate`）默认只检查不写；给**带定制语音输入层**的 `@takboo/dsh-coopanion` 副本的 `desktop/voice/asr.cjs` 与 `desktop/main.cjs` 打静音闸门补丁（20ms 帧 RMS + 10 百分位噪底、阈值 `max(0.003, 噪底×3)`、累计 ≥120ms 才算人声；静音直接返回空不加载模型）。不自动运行、不改 DSH profile；官方 npm 版无定制语音层时报告 `unsupported` 不写文件；详见 [`docs/COMPANION_MUTE_GATE.md`](./docs/COMPANION_MUTE_GATE.md) |
| 桌宠本体（鲸鱼、动作、受限美术） | **外部独立** | 由使用者自行安装 `@takboo/dsh-coopanion@0.4.27` / 定制包；0.3.4 起套件不携带、不锁定、不覆盖该依赖，tarball 不内嵌其源码、鲸鱼纹理或受限美术/托盘图标 |
| 模型与推理引擎 | **不包含（面板可体检/来源指引）** | Qwen3-ASR、SenseVoice、yu01 RVC/索引、YuVoice Studio、GPT-SoVITS/coo123、little-whale-memory、鲸镇服务仍为外部可选/自备，不打包、不假装内置；设置面板只探测服务是否在线并显示来源说明；详见 [`docs/MODELS.md`](./docs/MODELS.md) 与 [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md) |

功能矩阵的完整口径（含未装/未配置时的降级行为）见 [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md)。

## 安装

要求：DSH `>=0.3.0-rc.4 <0.4.0`（`engines.dsh`；本次未改），Node.js `>=22.19`，pnpm 由 DSH 管理。套件已在 DSH `0.4.0-rc.2` 上做过隔离兼容验收。推荐从公共 npm 安装（显式写版本号）；也可用本地 tarball 离线安装：

```powershell
# 从 npm 安装 0.3.6（刚发布 24 小时内请显式写版本号）
dsh plugin --profile <你的profile> add dsh-companion-suite@0.3.6

# 或从仓库的本地 tarball 离线安装
dsh plugin --profile <测试用新profile> add <套件目录>\dist\dsh-companion-suite-0.3.6.tgz
```

- **先在测试 profile 验证**，不要拿正在用的 `desktop` 当小白鼠；我们的预检也不动你的日常 profile。
- **圣诞装附件**：`extras/coopanion-xmas-outfit/`（连同 `apply.mjs`、`payload/`、清单与上游声明）只放在 GitHub 仓库/Release 附件里，不在 npm tarball；安装、备份与回滚用法见该目录 README，应用后需重启桌宠或 DSH 让新形象重载。
- **防误触鼠标盾牌附件**：`extras/coopanion-mouse-guard/` 是只适用于本机带语音定制层的 `@takboo/dsh-coopanion@0.4.27` 副本的可选 AGPL 个人补丁，同样只在仓库/Release 独立提供、不在 npm tarball、不自动应用；它给桌宠快捷栏增加盾牌开关，开启后只保留蓝色盾牌可点、其余桌宠/快捷栏鼠标穿透，状态存于 Electron userData/mouse-guard.json（默认关）。用法见该目录 README，`--check` 只读、`--apply` 先校验基线并备份、`--revert` 还原。
- 套件清单会先压制旧的 `cloudmusic-player`、`dialogue-viewer`、`dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress` 宿主 id 再注册套件自己的行，便于从旧独立插件迁移；旧包不在 profile 里时 DSH 可能给出非阻断的 `patch: entry ... not found` 警告，属预期。仍建议在 profile 中手动停用/移除旧独立插件，避免重名工具/路由；`dsh-companion-suite-doctor --profile <名字>` 只读提示残留，套件不自动删除伙伴数据。
- 停用/卸载：`dsh plugin --profile <你的profile> remove dsh-companion-suite` 或在插件管理中禁用；不会删聊天记录、网易云缓存、记忆库、进度卡或其他数据。
- 升级/迁移：0.1.x 用户升级到 0.2.0 后新增 4 个宿主行与补丁脚本，默认配置均为通用值/空值，个人路径、账号与凭据需在 profile 中自行覆盖，套件不替用户迁移或改写个人配置；0.2.1 的自动朗读新选项 `prewarm` 默认 `false`，分句流水线 `streamChunks` 默认 `true`，可在 profile 的 `cordis.patch.yml` 中覆盖；0.2.2 无需新增配置：已有进度卡在 `<!-- dsh:digest:start/end -->` 之间写摘要时插件只注入该摘要区（没有标记时仍按旧行为取卡开头 `maxChars` 字），自动朗读去重与陪听稳定判定自动生效。

## 使用

### 网易云搜歌/点歌/推荐/陪听

前提：本机已安装**网易云音乐客户端**。`search` 是只读公开搜索，不需要登录；`play_song`、`recommend`（每日/已喜欢/相似）等需要客户端已登录（复用客户端登录 Cookie）。客户端没开、未登录或无法确认切歌时，工具如实返回 `ok:false` 和原因，不编造结果。

示例（在 DSH 对话中直接说，或让助手调用 `cloudmusic_player`）：

- 「搜一下《夜生香》 Kira」→ `action: "search", query: "夜生香", artist: "Kira"`（只读）
- 「放这首」→ 助手从真实候选里给出 `index` 或 `songId`，或明确 `query`/`query+artist`；有同名多版本时先让伙伴选，**不瞎猜**
- 「推几首歌听听」→ `action: "recommend", count: 4`（只给候选，不自动播放）
- 「放第一首」→ 对上一次推荐/搜索候选 `index: 1` 执行 `play_song`（真正点播并复核）
- 「一起听歌 / 陪我听」→ `action: "listen_on"`；「先不陪了」→ `action: "listen_off"`；`listen_status` 查看开关、当前曲目、最近投递/跳过原因
- 也可以用鼠标：DSH 右下角悬浮播放器**展开**后，底行「今日推荐」旁边的「陪听 · 开/关」小胶囊按钮（亮粉色实心=开、灰色描边=关），只切陪听开关，不暂停、点歌或改队列

陪听事件只包含真实播放进度和曲名/歌手；事件提示要求助手每首歌主动用 `web_search` / `web_fetch` 查歌曲/歌手/歌词或背景、看网友评论，再结合真实信息、自己的立场和感受多聊几句，不能只报歌名进度；查不到就如实说明，不得编造未查到的歌词、背景或评论。`play_song` 只会向已登录的客户端发点播指令并复核是否切到目标曲，客户端未开、未登录、无版权或未确认成功时都会如实报错。

云音乐插件配置（在 DSH profile 的套件配置，或 `cordis.patch.yml` 对应 `companion-suite-cloudmusic.config`）：

```yaml
listenChatCwd: ''            # 留空=跟随 DSH 当前可用会话；填写=只投递到该聊天工作区
listenAssistantName: '助手'   # 仅文案
listenPinPath: ''            # 留空=用户目录 .dsh-companion-suite/chat-pin.json
listenVoiceHost: '127.0.0.1' # 可选语音占用探测 GET /voice-mute
listenVoicePort: 17897
```

- **不再有任何个人硬编码**：没有写死的聊天目录、QQ 号、热词或路径；聊天会话由 DSH `sessionController` 当前可用普通会话解析。
- 可选语音探测只用于避免与语音输出抢占：未装/未开/地址错误时不会假称送达，会记 `skippedVoiceCheckFailed` 或按状态安全跳过；桌宠检测不到/不可见/被挂起、投递前曲目又被换走同样跳过并记录原因。

### 语音桥接与自动朗读（`dfy-voice`）

内置工具 `dfy_voice_status`（查引擎状态）、`dfy_voice_convert`（调用外部 YuVoice Studio 转成 yu01 音色）、`dfy_voice_send_qq`（通过外部 OneBot/SnowLuma 发 QQ 语音）、`dfy_pet_walk`（让桌宠向左/右走几步）。自动朗读默认 `autoSpeak.enabled: false`，开启后由外部 GPT-SoVITS（`ttsUrl`）合成干声、外部 YuVoice（`serviceUrl`）转音色，再经 Windows `SoundPlayer` 在本机默认输出设备播放（非 Windows 只保留音频文件并提示）；0.2.1 起按句边合成边播并可选预热 GPT-SoVITS，桌宠 `pet_say` 气泡也会按同一流水线朗读（等工具结果确认气泡已发出后念出气泡文字，动作标记不发音）；0.2.2 起同一轮里重复的气泡只念一次，最终回复与刚朗读过的气泡文本足够相似时也不再重复入队朗读（`autospeak.duplicateThreshold`，默认 0.6，忽略动作标记/空白/标点）。模型、参考音频、QQ 号/群号、SnowLuma 配置全部由使用者自备。引擎不在线、模型缺失或配置不全时工具/自动朗读如实返回原因，不影响其他插件。配置见 [`plugins/dfy-voice/README.md`](./plugins/dfy-voice/README.md)。`yu01` 模型与 YuVoice Studio 为 **CC BY-NC-SA 4.0（禁止商用、冒充他人）**，不随包。

### 四层记忆（`whale-memory`）

内置工具 `whale_memory_recall`（主动查旧事）、`whale_memory_remember`（写长期记忆）、`whale_memory_diary`（写日记）、`whale_memory_status`（看状态）。每轮按用户消息从外部 `little-whale-memory` 的识海召回少量旧事注入；需要写时按上限（每日 remember ≤8、diary ≤3）落盘。**外部工程 `little-whale-memory V2.0.2` 不随包**，默认从 `~/.dsh/little-whale-memory/runtime` 与其中 `state/` 读取（`frameworkDir`/`stateDir`/`pythonExe` 可配）；框架或 Python 不在时如实报错，不编造记忆。配置见 [`plugins/whale-memory/README.md`](./plugins/whale-memory/README.md)。

### 鲸镇观景台（`whale-town-viewer`）

内置观景台 Web 页面与宿主路由（状态查询、聊天室只读、小镇上线/休眠总开关等），默认端口 `8799`，总开关通过外部的控制脚本/状态文件协调「上线+自动跑腿 / 可休眠后主动休眠」。**鲸镇服务、账号凭据、状态目录与总开关控制脚本由使用者自备**（默认读取 `~/.dsh/whale-town` 下的通用路径，可在配置中覆盖）；服务未起时页面只显示离线并给出原因，控制脚本缺失时如实返回 `ctl_missing`。路由不暴露凭据给浏览器。配置见 [`plugins/whale-town-viewer/README.md`](./plugins/whale-town-viewer/README.md)。

### 工作区共享进度卡（`daily-progress`）

只读注入插件：当会话工作区匹配 `targetWorkspace` 时，把 `cardPath` 指向的共享进度卡（Markdown）按 `maxChars` 截断后注入该会话的系统提示，让该工作区每轮自动读到进度卡。**不写卡、不改配置，其他工作区不受影响；`targetWorkspace` 或 `cardPath` 为空时不注入任何内容。** 配置见 [`plugins/daily-progress/README.md`](./plugins/daily-progress/README.md)。

### 桌宠语音静音闸门补丁（可选）

`scripts/coopanion-mute-gate.mjs` 详见 [`docs/COMPANION_MUTE_GATE.md`](./docs/COMPANION_MUTE_GATE.md)：默认只检查；`--package <目录> --apply` 才写（写前备份 `.dfy-mute-gate.bak`），`--revert` 从备份回滚。只适用于带定制 `desktop/voice/asr.cjs` 的桌宠副本，官方 npm 版报告 `unsupported` 且不写文件。

## 安全、隐私与数据

- 本包不包含密钥、Cookie、聊天记录、个人绝对路径、模型权重、个人音色或参考音频；`.git`、`node_modules`、开发缓存不进 tarball（`pnpm run verify:pack` 自动检查）。
- 网络只访问本机服务/接口：网易云客户端与其已登录 Cookie/公开网易云 Web 接口；`dfy-voice` 只访问配置的本机 YuVoice/GPT-SoVITS/SnowLuma 地址；`whale-memory` 只调用本机外部 CLI；`whale-town-viewer` 只访问本机鲸镇服务；`daily-progress` 只读本地进度卡。全部地址可配置，无写死个人路径。
- 卸载/禁用不删数据；`listen` 开关只在内存，默认开启，`listen_off` 只是临时关闭，重启/重载恢复默认开启（`defaultEnabled:false` 可默认关闭）。
- 记忆/日记写入外部 `little-whale-memory` 的状态目录（由使用者配置），套件本身不另存。
- 许可证与使用限制：`yu01` 模型/索引与 YuVoice Studio 为 **CC BY-NC-SA 4.0**（禁止商用、冒充他人）；`coo123` 为伙伴自训、非公开开源模型；GPT-SoVITS 软件 MIT 但其权重/素材授权自行核实；本套件不附带、不代发。

## 文档

- [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)：第三方声明与来源总账（纳入代码、传递依赖、模型摘要、许可证索引）。
- [`docs/SOURCES.md`](./docs/SOURCES.md)：逐来源/逐文件作者、版本、许可、我们改了什么。
- [`docs/MODELS.md`](./docs/MODELS.md)：Qwen3-ASR 1.7B int8、SenseVoice、GPT-SoVITS/coo123、yu01 RVC、YuVoice Studio、little-whale-memory 等核对表与限制。
- [`docs/OPTIONAL_ADDONS.md`](./docs/OPTIONAL_ADDONS.md)：功能矩阵、可选组件来源/安装/兼容性、旧插件共存与降级口径。
- [`docs/EXTENDING.md`](./docs/EXTENDING.md)：架构、已验证 vs 仅预留的扩展点、最小加工具示例。
- [`docs/COMPANION_MUTE_GATE.md`](./docs/COMPANION_MUTE_GATE.md)：桌宠静音闸门补丁的原理、用法、边界与回滚。
- [`docs/PUBLISHING.md`](./docs/PUBLISHING.md)：发布步骤、账号确认点、发布后干净安装验收、awesome-dsh-plugin 投稿条目与 PR 流程。
- [`CHANGELOG.md`](./CHANGELOG.md)：套件版本变更；网易云上游历史见 `plugins/cloudmusic/CHANGELOG.upstream.md`。
- 各内置插件自己的 README：`plugins/dfy-voice/README.md`、`plugins/whale-memory/README.md`、`plugins/whale-town-viewer/README.md`、`plugins/daily-progress/README.md`、`plugins/cloudmusic/README.md`。

## 开发与测试

```powershell
pnpm install --frozen-lockfile
pnpm test                  # 根测试（node --test test/*.test.mjs）
pnpm run test:upstream     # 网易云插件目录全部测试（上游原有测试 + 本地新增）
pnpm run verify:licenses   # 校验 lockfile 生产依赖许可证账本
pnpm run verify:pack       # 打包卫生与内容检查（校验真实 tarball）
pnpm pack --pack-destination dist   # 生成 dist/dsh-companion-suite-0.2.0.tgz
```

测试覆盖：云音乐搜歌/按名点歌/推荐只读/陪听状态机/路由与按钮/会话重绑与 pin 失效/桌宠与语音占用安全降级；`dfy-voice` 工具与配置降级；`whale-memory` 召回/写入/日记/状态与外部框架缺失降级；`whale-town-viewer` 只读聊天归一化、路由校验、总开关互斥与缺脚本报错；`daily-progress` 只读注入与截断；静音闸门补丁的检查/应用/幂等/回滚/不支持与锚点不匹配分支；doctor 旧插件冲突与坏 profile 安全降级；上游原有测试全部保留运行。根目录与网易云插件目录测试均通过（真实计数见 `docs/PUBLISHING.md` 的 0.2.0 预检记录）。

## 许可证与署名

- 套件自有部分：**AGPL-3.0-or-later**（全文 `LICENSE`）。
- 并入的 `dsh-cloudmusic-player@0.6.2`（jx70）为 **MIT**；MIT 原文保留在 `plugins/cloudmusic/LICENSE` 与 `licenses/dsh-cloudmusic-player-MIT.txt`。我们在此基础上新增/修改的部分同样以 AGPL-3.0-or-later 发布，原版权与许可声明不变。
- 源自 changjiang91 的 `dsh-dfy-voice` 为 **MIT**（保留 `plugins/dfy-voice/LICENSE`）；我们做了通用化配置等修改，修改部分按 AGPL-3.0-or-later。
- 自研 `dsh-whale-memory`（宿主桥）、`dsh-whale-town-viewer`、`dsh-daily-progress` 与静音闸门脚本为 **MIT**（各自目录 `LICENSE`）；外部 `little-whale-memory` 为 LiuFeng2026 的独立工程，不随包。
- `@takboo/dsh-coopanion` 为 **AGPL-3.0-or-later** 外部独立桌宠依赖（0.3.4 起不再随套件锁定/打包），其受限美术不随包、由使用者合规自备。
- 其余传递依赖与模型的许可证见 `THIRD_PARTY_NOTICES.md`、`licenses/`、`docs/MODELS.md`。本套件与 jx70、changjiang91、takboo、模型作者均无隶属或官方背书关系。
