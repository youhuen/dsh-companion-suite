# 可选附件与功能边界 / Optional Add-ons

本套件**只发一个包**：`dsh-companion-suite@0.1.2`（0.1.0、0.1.1、0.1.2 均已发布，当前 `latest=0.1.2`）。它包含两个子插件；其余桌宠、语音、记忆、游戏陪伴等能力要么是锁定依赖，要么完全由使用者另行安装/自备，**不随包、不假装内置**。模型许可与核对细节见 [`MODELS.md`](./MODELS.md)；逐文件来源见 [`SOURCES.md`](./SOURCES.md)。

## 1. 功能矩阵

| 功能 | 状态 | 由谁提供 | 说明 |
|---|---|---|---|
| 网易云基础控制（播放/暂停/切歌/进度/音量/歌词/每日推荐/模式/收藏） | **内置**（fork 自 jx70 MIT 插件） | `plugins/cloudmusic` → `cloudmusic_player` 工具与路由 | 需本机已安装并登录网易云音乐客户端；客户端未开时如实返回 `ok:false`，不抛错不假称成功 |
| 搜歌 `search`、按名点歌 `play_song`、只读推荐 `recommend` | **内置（我们的新增）** | `lib/discover.mjs` + `cloudmusic_player` action | 走真实网易云 Web 接口；需客户端登录 Cookie；同名/多版本歧义返回 `needs-confirmation`，确认前不播放；`recommend` 绝不自动播放、不改队列、不收藏 |
| 陪听换歌事件 `listen_on/listen_off/listen_status` | **内置（我们的新增）** | `lib/listen.mjs` + `lib/listen-route.mjs` + 悬浮播放器按钮 | 默认开启（`defaultEnabled:false` 可默认关）、仅本次运行有效；`listen_off`/按钮只是临时关闭，重启/重载恢复默认开启；DSH 悬浮播放器展开态底行「今日推荐」旁的「陪听 · 开/关」小胶囊按钮可直接切换（`GET/POST /api/cloudmusic-player/listen`，与工具共享同一开关）；只在本机网易云真的换到另一首歌并稳定播放后投递；同曲暂停/进度/音量不触发；助手自己用工具点歌不会触发；不补发、不重复；如实跳过 |
| 桌边对话气泡面板（侧栏「对话」、文字/图片发送、会话重绑、失败草稿重发） | **内置**（自有 `dsh-dialogue-viewer` 并入） | `plugins/dialogue` | 面向 DSH Web 界面；按 DSH 当前可用会话工作，不写死个人目录 |
| 桌宠本体、鲸鱼形象、桌宠动作、语音输入/合成 | **可选，不随包**（依赖 `@takboo/dsh-coopanion`，美术自备） | 使用者自行安装/配置 coopanion；本套件只锁定 npm 依赖并在陪听投递前检测其 `coopanion` 服务 | 套件 tarball 不含 coopanion 源码/美术/纹理/托盘图标；检测不到桌宠/不可见时陪听安全跳过并写明原因 |
| DSH 自带语音、Qwen3-ASR 1.7B int8、SenseVoice | **可选、外部自备、不随包** | DSH 自带语音或使用者的 DSH/桌宠扩展 | 本套件不注册 ASR、不打包模型、不修改转录代码 |
| `dsh-dfy-voice` / yu01 RVC / YuVoice Studio | **可选、外部自备、不随包** | 使用者自行安装的语音输出扩展 + YuVoice Studio 1.3.0；模型 CC BY-NC-SA 4.0 禁止商用/冒充 | 套件不调用变声，不含权重/索引，不声称内置；仅陪听投递前做可选 `/voice-mute` 占用检测 |
| GPT-SoVITS / coo123 | **可选、外部自备、不随包** | 外部 TTS 运行时 + 伙伴自训权重 | coo123 非公开开源模型，不随包不再分发 |
| 记忆（鲸鱼识海等）、观景台、QQ×B站、鲸镇 | **不包含** | 各自独立的插件/脚本/项目 | 不随包、不依赖、不假装内置；本套件安装不影响它们的数据（除非它们与旧云音乐/对话插件重名冲突，见 §3） |

## 2. 可选组件清单

| 组件 | 来源/作者 | 安装方式 | 兼容性与要求 | 模型/美术自备 |
|---|---|---|---|---|
| `@takboo/dsh-coopanion@0.4.27` | npm `@takboo/dsh-coopanion`；作者 takboo；`https://github.com/takboo/dsh-coopanion`；AGPL-3.0-or-later | 本套件 `dependencies` 已精确锁定，随 npm 安装进入依赖树；**但需使用者按 coopanion 自己的文档在 DSH profile 中启用/注册桌宠**（本套件不会擅自注册或替它写配置） | 本套件只在运行时读取 `coopanion.status()`（运行中、可见、未挂起）决定是否投递；无 coopanion 服务/未启动时 `listen_on` 仍可开，但投递会如实记录 `skippedPetMissing/skippedPetHidden` 等并跳过，不假称送达 | 鲸鱼纹理、缩略图、托盘图标等受限美术由使用者合法自备；套件不含。必须遵守其 NOTICE |
| `dsh-dfy-voice`（本机可选语音桥接，非本套件） | 伙伴本机自研/私有可选扩展；**不在本套件仓库也不在 npm 公开包内** | 自行安装到 DSH profile（本套件不提供安装命令/包） | 与本套件无代码依赖；仅当 `listen_on` 投递前探测 `listenVoiceHost:listenVoicePort` 的 `/voice-mute`，返回 `muted:false` 才继续 | yu01 RVC 权重/索引与 YuVoice Studio 需另行合法取得（见 MODELS） |
| YuVoice Studio 1.3.0 | @铭言sir（B站 386992101）；CC BY-NC-SA 4.0 | 自行从作者渠道安装；外部桌面/本地 HTTP 服务 | 非本套件依赖；CPU 推理约 5× 时长，>60 秒音频应询问后再转；套件本身不调用其 API、不发送语音 | yu01.pth + 索引 + 推理运行库；不随包；禁止商用/冒充 |
| Qwen3-ASR 1.7B int8（sherpa-onnx） | Qwen Team / k2-fsa/sherpa-onnx；Apache-2.0 | 由 DSH/桌宠语音扩展配置；本套件无安装命令 | 可选转录增强；套件不引用；需本地模型与 sherpa-onnx 运行时 | 模型 ~2.4GB 级 ONNX 文件（见 MODELS），不随包 |
| SenseVoiceSmall ONNX int8（+ Silero VAD） | FunAudioLLM/QwenAudio；代码 MIT、权重按上游模型协议 | DSH 自带语音或桌宠回退；本套件无安装命令 | 可选/回退；套件不引用 | 权重与 VAD 不随包；具体条款以官方模型卡为准 |
| GPT-SoVITS（自备运行时） | RVC-Boss；MIT | 自行安装（如本机的 `gpt-sovits@e91506f-1` runtime）；本套件无安装命令 | 本套件不调用；与套件无依赖 | coo123 为伙伴自训、非公开开源，不随包；授权未单独核实 |
| 伙伴的旧 `dsh-cloudmusic-player`、`dsh-dialogue-viewer` | 上游 jx70 包 / 本套件自有旧版 | **若曾装过，安装套件后应在 DSH profile 中停用/移除旧包**；不会自动删你的数据/配置 | 与本套件子插件功能重叠、工具重名（`cloudmusic_player`）；套件安装清单会禁用旧 id 作为兜底，但仍建议手动停用；`bin/doctor.mjs` 检查残留并提示 | 无模型；旧插件的配置/缓存数据由使用者自行决定保留或迁移 |
| DSH 记忆、观景台、QQ×B站、鲸镇等 | 各自作者/伙伴自研项目 | 各自独立安装/脚本运行 | **不随本套件**，兼容性未由套件验证；安装前检查是否依赖 `cloudmusic_player`/旧对话插件 id | 各自准备 |

## 3. 与旧插件共存/迁移

- 本套件只注册**一套** `cloudmusic_player` 工具，并在自己的 `cordis.patch.yml` 中先声明停用旧的 `cloudmusic-player`、`dialogue-viewer` 条目 id，再注册 `companion-suite-cloudmusic`、`companion-suite-dialogue`。
- 如果旧插件仍未卸载，DSH 启动时可能对不存在的旧 id 输出命名警告，这是禁用条目的预期表现，不一定代表失败；请运行 `dsh-companion-suite-doctor --profile <名字>` 查看实际状态，并手动停用/移除旧包（套件不代删用户数据）。
- 卸载/禁用套件（`dsh plugin --profile <名字> remove dsh-companion-suite` 或禁用）只移除包；不删除网易云缓存、聊天记录、pin 或任何伙伴数据。若你重新启用旧插件，它会回到原来的注册 id。
- **不要同时启用**旧版 `dsh-cloudmusic-player`、旧版 `dsh-dialogue-viewer` 与套件版；重名会导致工具/路由冲突或行为不可预期。

## 4. 降级与报错口径

| 情况 | 套件行为 |
|---|---|
| 网易云客户端未开 / 未登录 / Cookie 失效 | `search/recommend/play_song` 返回 `ok:false` 与 `needs-login` 等错误及原因；不编造结果；`status` 等基础动作按上游如实返回 |
| 歌名/歌手不唯一或没有精确匹配 | `play_song` 返回 `needs-confirmation`（不播放）；只有明确 `index`/`songId` 确认后才播放并复核当前曲目 |
| `recommend` 来源失败/为空 | 尽量降级到每日推荐并在结果里标 `degraded:true`、实际来源与原因；仍失败则 `ok:false` 无候选；任何情况都不改队列/不播放/不收藏 |
| 没有可用聊天会话 / 目标会话不可用 | 同伴 `listen` 记录跳过原因，不投递、不补发、不假称送达 |
| 检测不到桌宠 / 桌宠不可见或挂起 | 跳过（如 `skippedPetMissing`），不喧哗、不报成功 |
| 语音占用 `muted:true` / 语音状态无法确认 | 分别记为 `skippedVoiceBusy` / `skippedVoiceCheckFailed` 并跳过，不假称送达 |
| 助手自己用工具换歌/点歌 | 自触发抑制，不把助手操作当成伙伴手动换歌投递事件，不形成死循环 |
| 旧插件/工具重名 | 套件清单禁用旧 id + doctor 提示；仍冲突时以 doctor/DSH 日志为准，不保证自动修复 |
| 未安装任何可选组件 | 套件核心（对话面板、网易云搜歌/点歌/推荐）仍可独立工作；桌宠/语音相关能力缺失时按上表降级 |
