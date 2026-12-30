# 可选附件与功能边界 / Optional Add-ons

本套件**只发一个包**：`dsh-companion-suite@0.2.0`（已发布到公共 npm，`latest=0.2.0`；0.1.0、0.1.1、0.1.2 为历史版本）。它包含 **6 个内置宿主行插件**（对话、云音乐、语音桥接/自动朗读、记忆宿主桥、鲸镇观景台、共享进度卡）以及一个默认只检查的**静音闸门补丁脚本**；桌宠本体、模型、推理引擎与外部服务由使用者自行准备，**不随包、不假装内置**。模型许可与核对细节见 [`MODELS.md`](./MODELS.md)；逐文件来源见 [`SOURCES.md`](./SOURCES.md)；静音补丁见 [`COMPANION_MUTE_GATE.md`](./COMPANION_MUTE_GATE.md)。

## 1. 功能矩阵

| 功能 | 状态 | 由谁提供 | 说明 |
|---|---|---|---|
| 网易云基础控制（播放/暂停/切歌/进度/音量/歌词/每日推荐/模式/收藏） | **内置**（fork 自 jx70 MIT 插件） | `plugins/cloudmusic` → `cloudmusic_player` 工具与路由 | 需本机已安装并登录网易云音乐客户端；客户端未开时如实返回 `ok:false`，不抛错不假称成功 |
| 搜歌 `search`、按名点歌 `play_song`、只读推荐 `recommend` | **内置（我们的新增）** | `lib/discover.mjs` + `cloudmusic_player` action | 走真实网易云 Web 接口；需客户端登录 Cookie；同名/多版本歧义返回 `needs-confirmation`，确认前不播放；`recommend` 绝不自动播放、不改队列、不收藏 |
| 陪听换歌事件 `listen_on/listen_off/listen_status` | **内置（我们的新增）** | `lib/listen.mjs` + `lib/listen-route.mjs` + 悬浮播放器按钮 | 默认开启（`defaultEnabled:false` 可默认关）、仅本次运行有效；`listen_off`/按钮只是临时关闭，重启/重载恢复默认开启；只在本机网易云真的换到另一首歌并稳定播放后投递；同曲暂停/进度/音量不触发；助手自己用工具点歌不触发；不补发、不重复；如实跳过 |
| 桌边对话气泡面板（侧栏「对话」、文字/图片发送、会话重绑、失败草稿重发） | **内置**（自有 `dsh-dialogue-viewer` 并入） | `plugins/dialogue` | 面向 DSH Web 界面；按 DSH 当前可用会话工作，不写死个人目录 |
| 语音桥接工具 `dfy_voice_status/dfy_voice_convert/dfy_voice_send_qq/dfy_pet_walk` 与可选自动朗读 | **内置桥接**（源自 changjiang91 的 MIT `dsh-dfy-voice` 修改并入）；**引擎、模型、发送端外部自备** | `plugins/dfy-voice` | `dfy_voice_status` 查外部 YuVoice 引擎；`dfy_voice_convert` 调用外部 YuVoice Studio 转 yu01 音色；`dfy_voice_send_qq` 经外部 OneBot/SnowLuma 发 QQ 语音；`dfy_pet_walk` 让桌宠走几步；自动朗读默认 `autoSpeak.enabled:false`，开启后经外部 GPT-SoVITS 合成干声、外部 YuVoice 变声，再经 Windows `SoundPlayer` 在本机播放（非 Windows 仅保留音频文件并提示）。YuVoice 模型/索引（CC BY-NC-SA 4.0，禁商用/冒充）、GPT-SoVITS/coo123、SnowLuma 与 QQ 号均不随包 |
| 四层记忆 `whale_memory_recall/whale_memory_remember/whale_memory_diary/whale_memory_status` | **内置宿主桥**（自研 MIT）；**外部工程 little-whale-memory V2.0.2 不随包** | `plugins/whale-memory` | 每轮按用户消息从外部识海召回少量旧事注入（`inject:true`，`top`/`maxChars`/`timeoutMs` 可配）；写入长期记忆（每日 ≤8 条）与日记（每日 ≤3 条）；框架/Python/状态目录可配置，缺失或超时如实报错，不编造记忆；未装外部工程时仍可正常启动 DSH |
| 鲸镇观景台（只读状态/聊天室/总开关） | **内置前端与宿主路由**（自研 MIT）；**鲸镇服务、凭据、控制脚本外部自备** | `plugins/whale-town-viewer` | 内置观景台页面与 `/whale-town/api/...` 路由：只读状态/聊天室、`/whale-town/api/agent/{status,start,stop}` 总开关（上线+自动跑腿 / 可休眠后主动休眠）。外部服务未运行返回 `online:false`，控制脚本缺失返回 `ctl_missing`，进行中操作互斥返回 `409 busy`；不拖垮 DSH |
| 工作区共享进度卡只读注入 | **内置（自研 MIT，只读）** | `plugins/daily-progress` | 按 `targetWorkspace` 匹配工作区，将 `cardPath` 指向的 Markdown 进度卡按 `maxChars` 截断后注入系统提示；不写卡、不改配置；`targetWorkspace` 或 `cardPath` 为空时不注入任何内容 |
| 桌宠语音静音闸门补丁 | **随包脚本，opt-in（自研 MIT）** | `scripts/coopanion-mute-gate.mjs` / `dsh-companion-mute-gate` / `pnpm patch:companion-mute-gate` | 默认只检查不写；`--package <目录> --apply` 才给带定制语音层的 `@takboo/dsh-coopanion` 副本的 `desktop/voice/asr.cjs` 与 `desktop/main.cjs` 写补丁（写前备份 `.dfy-mute-gate.bak`），`--revert` 回滚。不自动运行、不改 DSH profile；官方 npm 版无定制语音层报告 `unsupported` 不写文件 |
| 桌宠本体、鲸鱼形象、桌宠动作、受限美术 | **可选，不随包**（依赖 `@takboo/dsh-coopanion@0.4.27`，美术自备） | 使用者自行安装/配置 coopanion；本套件只锁定 npm 依赖并在陪听投递前检测其 `coopanion` 服务 | tarball 不含 coopanion 源码/美术/纹理/托盘图标；检测不到桌宠/不可见时陪听安全跳过并写明原因 |
| Qwen3-ASR 1.7B int8、SenseVoice、GPT-SoVITS 运行时、coo123、yu01 RVC 权重/索引、YuVoice Studio | **可选、外部自备、不随包** | 模型/软件各自作者与使用者 | 套件不打包任何 `.onnx/.pth/.ckpt/.index/.wav` 模型、索引或参考音频；`dfy-voice` 只通过可配置的本地 HTTP 地址调用外部引擎。许可与限制见 `MODELS.md` |

## 2. 可选组件清单

| 组件 | 来源/作者 | 安装方式 | 兼容性与要求 | 模型/美术自备 |
|---|---|---|---|---|
| `@takboo/dsh-coopanion@0.4.27` | npm `@takboo/dsh-coopanion`；作者 takboo；`https://github.com/takboo/dsh-coopanion`；AGPL-3.0-or-later | 本套件 `dependencies` 已精确锁定，随 npm 安装进入依赖树；**但需使用者按 coopanion 自己的文档在 DSH profile 中启用/注册桌宠**（本套件不会擅自注册或替它写配置） | 套件只在运行时读取 `coopanion.status()`（运行中、可见、未挂起）决定是否投递；无 coopanion 服务/未启动时 `listen_on` 仍可开，但投递会如实记录 `skippedPetMissing/skippedPetHidden` 等并跳过，不假称送达 | 鲸鱼纹理、缩略图、托盘图标等受限美术由使用者合法自备；套件不含。必须遵守其 NOTICE |
| YuVoice Studio 1.3.0 | @铭言sir（B站 386992101）；CC BY-NC-SA 4.0 | 自行从作者渠道安装；外部本地 HTTP 服务（默认 `127.0.0.1:7801`） | 内置 `dfy-voice` 的 `serviceUrl` 默认指向该地址；CPU 推理约 5× 时长，>60 秒音频先询问；套件不附带引擎/模型，做不到就如实报错 | yu01.pth + 索引 + 推理运行库；不随包；禁止商用/冒充 |
| GPT-SoVITS（自备运行时） | RVC-Boss；MIT | 自行安装；本套件无安装命令 | 内置 `dfy-voice` 的 `autoSpeak` 在显式启用后调用配置的 `ttsUrl`（默认 `127.0.0.1:9882`）；未装/未启用时自动朗读不工作，不假装成功 | coo123 为伙伴自训、非公开开源，不随包；授权未单独核实 |
| OneBot / SnowLuma 发送端 | 外部 QQ 机器人/发送框架 | 自行安装并配置 | 内置 `dfy-voice` 的 `dfy_voice_send_qq` 调用它发 QQ 语音（自动朗读不经过它，走本机 `SoundPlayer`）；`send.snowlumaConfig`、`send.defaultUserId` 由使用者配置，未配置时如实报错 | QQ 号、群号、Token 不随包 |
| `little-whale-memory V2.0.2` | **LiuFeng2026**（独立外部工程） | 自行安装到本机；默认 `~/.dsh/little-whale-memory/runtime` 与其中 `state/`，可在 `whale-memory` 配置覆盖 | 内置 `whale-memory` 作为 DSH 宿主桥调用它；未安装、Python 缺失、超时或返回错误时工具/召回如实降级，不影响 DSH 启动 | 外部工程与记忆数据不随包；套件不打包其源码 |
| 鲸镇服务与总开关控制脚本 | 使用者自备的本地服务/脚本 | 自行安装/运行 | 内置 `whale-town-viewer` 读取其状态/聊天室、通过控制脚本执行上线/休眠；服务未启动、脚本缺失、进行中互斥均如实提示 | 账号凭据、状态目录、服务数据不随包 |
| 共享进度卡（Markdown 文件路径由使用者配置） | 使用者自备 | 在 profile 配置 `targetWorkspace` 与 `cardPath` | 内置 `daily-progress` 只读注入；未配置不注入，路径不存在时给出可诊断的降级结果 | 卡片内容与个人目录不随包 |
| Qwen3-ASR 1.7B int8（sherpa-onnx） | Qwen Team / k2-fsa/sherpa-onnx；Apache-2.0 | 由 DSH/桌宠语音扩展配置；本套件无安装命令 | 可选转录增强；套件不引用、不打包 | 模型 ONNX 文件（见 MODELS），不随包 |
| SenseVoiceSmall ONNX int8（+ Silero VAD） | FunAudioLLM/QwenAudio；代码 MIT、权重按上游模型协议 | DSH 自带语音或桌宠回退；本套件无安装命令 | 可选/回退；套件不引用 | 权重与 VAD 不随包；具体条款以官方模型卡为准 |
| 桌宠语音静音闸门补丁目标 | 带定制 `desktop/voice` 的 `@takboo/dsh-coopanion` 副本 | `node scripts/coopanion-mute-gate.mjs --package <目录> --apply`（或用 `pnpm patch:companion-mute-gate`）；先 `--dry-run` | 仅支持带定制 `desktop/voice/asr.cjs` 与 `desktop/main.cjs` 的副本；官方 npm 版无定制语音层会报告 `unsupported` 不写；重装/升级会覆盖补丁需重打；`--revert` 从 `.dfy-mute-gate.bak` 回滚 | 无需模型；脚本随包，默认不运行 |
| 旧独立插件 `dsh-cloudmusic-player`、`dsh-dialogue-viewer`、`dsh-dfy-voice`、`dsh-whale-memory`、`dsh-whale-town-viewer`、`dsh-daily-progress` | 上游 jx70 包 / 本套件自有旧版/本机自研旧版 | **若曾装过，安装套件后应在 DSH profile 中停用/移除旧独立包**；不会自动删你的数据/配置 | 与本套件子插件功能重叠或工具/路由重名；套件清单先声明停用旧 id（`cloudmusic-player`、`dialogue-viewer`、`dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress`）再注册 `companion-suite-*`；`bin/doctor.mjs` 检查残留并提示 | 无模型；旧插件数据由使用者自行决定保留或迁移 |

## 3. 与旧插件共存/迁移

- 本套件只注册**一组** `companion-suite-*` 宿主行，并在自己的 `cordis.patch.yml` 中先声明停用旧条目 id：`cloudmusic-player`、`dialogue-viewer`、`dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress`，再插入 `companion-suite-cloudmusic`、`companion-suite-dialogue`、`companion-suite-dfy-voice`、`companion-suite-whale-memory`、`companion-suite-whale-town-viewer`、`companion-suite-daily-progress`。
- 旧 id 不在 profile 中时，DSH 启动可能输出 `patch: entry "..." not found` 等**非阻断**警告，不代表失败；请运行 `dsh-companion-suite-doctor --profile <名字>` 查看实际状态，并手动停用/移除旧独立包（套件不代删用户数据）。
- 卸载/禁用套件（`dsh plugin --profile <名字> remove dsh-companion-suite` 或禁用）只移除包；不删除网易云缓存、聊天记录、pin、记忆库、进度卡或任何伙伴数据。若重新启用旧插件，它会回到原来的注册 id。
- **不要同时启用**旧独立插件与套件版同名能力；`cloudmusic_player`、`dfy_voice_*`、`whale_memory_*` 等工具名/路由重名会导致冲突或行为不可预期。旧套件 `companion-suite-*` 配置中的个人项（聊天目录、QQ 号、外部服务路径等）不会自动迁移到 0.2.0 的通用默认值，请在 profile 中按需覆盖。

## 4. 降级与报错口径

| 情况 | 套件行为 |
|---|---|
| 网易云客户端未开 / 未登录 / Cookie 失效 | `search/recommend/play_song` 返回 `ok:false` 与 `needs-login` 等错误及原因；不编造结果；`status` 等基础动作按上游如实返回 |
| 歌名/歌手不唯一或没有精确匹配 | `play_song` 返回 `needs-confirmation`（不播放）；只有明确 `index`/`songId` 确认后才播放并复核当前曲目 |
| `recommend` 来源失败/为空 | 尽量降级到每日推荐并标 `degraded:true`、实际来源与原因；仍失败则 `ok:false` 无候选；任何情况都不改队列/不播放/不收藏 |
| 没有可用聊天会话 / 目标会话不可用 | 陪听记录跳过原因，不投递、不补发、不假称送达 |
| 检测不到桌宠 / 桌宠不可见或挂起 | 跳过（如 `skippedPetMissing`），不喧哗、不报成功 |
| 语音占用 `muted:true` / 语音状态无法确认 | 分别记为 `skippedVoiceBusy` / `skippedVoiceCheckFailed` 并跳过，不假称送达 |
| 助手自己用工具换歌/点歌 | 自触发抑制，不把助手操作当成伙伴手动换歌投递事件，不形成死循环 |
| YuVoice Studio 未开 / 未装模型 / 音频过长 / 模型许可受限（商用或冒充） | `dfy_voice_status` 如实返回引擎状态；`dfy_voice_convert`/自动朗读返回明确错误原因，不伪造转换结果；超过 60 秒音频先询问，禁止商用与冒充他人 |
| GPT-SoVITS / YuVoice / OneBot 发送端未配置或不可达 | `autoSpeak` 未启用时不触发；启用后调用失败如实报错/记录，不影响 DSH 回复本身（播放走本机 `SoundPlayer`）；`dfy_voice_send_qq` 缺配置返回明确错误，不假装已发送 |
| `little-whale-memory` 未安装 / Python 不可用 / 框架超时或报错 | `whale_memory_*` 工具返回明确错误；每轮注入跳过/降级，不编造旧事，不阻塞 DSH 主流程；每日写入上限仍生效 |
| 鲸镇服务未运行 / 控制脚本缺失 / 操作互斥 / 凭据缺失或无效 | 观景台只读状态返回 `online:false` 或明确错误；总开关缺失返回 `ctl_missing`、进行中返回 `409 busy`、上游错误如实映射；不拖垮 DSH |
| `daily-progress` 未配置 `targetWorkspace` 或 `cardPath` / 卡片缺失 / 卡片过长 | 未配置不注入任何内容；卡片缺失/不可读则不注入或按实现如实降级；过长按 `maxChars` 截断；不写卡不改配置 |
| 静音闸门脚本：官方 npm 版无定制语音层 / 锚点不匹配或版本不符 / 备份不存在 | 分别报告 `unsupported` / `incompatible`（不写任何文件）/ 回滚无备份时如实报错；默认模式只检查不写 |
| 旧插件/工具重名 | 套件清单先禁用旧 id + doctor 提示；仍冲突时以 doctor/DSH 日志为准，不保证自动修复 |
| 未安装任何可选组件 | 云音乐（需本机网易云客户端）、对话面板、`daily-progress`（配置后）仍可工作；`dfy-voice` 工具可查询/如实报错；`whale-memory`、观景台缺失外部依赖时按上表降级，DSH 正常启动 |

## 5. 安全与隐私

- 套件 tarball 不含密钥、Cookie、聊天记录、个人绝对路径、模型权重、个人音色/参考音频或受限美术；`pnpm run verify:pack` 检查真实 tarball。
- `dfy-voice` 的 `dfy_voice_send_qq` 会真正发送 QQ 语音消息，属于对外发送操作：默认收件人/群号由使用者配置，调用前应确认；本套件不内置任何账号或令牌。
- `whale-memory` 会读写外部记忆库的状态目录（由使用者配置）；`daily-progress` 只读；观景台总开关会调用外部控制脚本改变鲸镇运行状态，属于有副作用的操作，路由需经宿主鉴权，使用前确认目标服务。
- 静音闸门脚本只修改 `--package` 明确指向的目录，默认只检查，不自动运行、不改 profile。
