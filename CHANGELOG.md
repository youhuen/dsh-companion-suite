# 变更记录 · dsh-companion-suite

本项目遵循语义化版本。**0.3.5（2027-01-02）已撤回**（npm latest 回退 0.3.4、0.3.5 deprecated，GitHub Release/tag 已删除），原因：首块 TTS 变慢 + 开场白兜底行为不达伙伴预期。**0.3.6 为当前版本（2027-01-02，已通过伙伴审核并发布到公共 npm 与 GitHub Release）**：包含 0.3.5 的陪听续播反馈与安装体检/试听面板，并修复：按住语音键打断后松开不再补读（安静结束）、GPT-SoVITS 健康检查超时不再重复拉起引擎（端口复用 + 锁文件）。

## [0.3.6] — 2027-01-02 · 打断不补读 + TTS 引擎端口复用（含 0.3.5 功能，已通过伙伴审核）

### 变更
- `plugins/dfy-voice/autospeak.js`：按住语音键打断当前朗读后，松开**不再从头补读**，安静结束；`interrupt()` 去掉 `preserveForMute` 分支，`setMuted(false)` 只记录日志。
- `plugins/dfy-voice/autospeak.js`：`ensureTts()` 健康检查失败时先探测 9882 端口是否已被占用，占用则复用已有 GPT-SoVITS 进程等待就绪，不再重复拉起引擎（修复健康检查超时→重复 spawn→抢 GPU→首块 TTS 变慢的根因）；端口未开时再用 `gpt-sovits.lock`（PID + 锁文件，过期/死进程自动接管）做跨进程单实例守卫。
- `plugins/setup/index.js`：示例语音包下载地址改为本版本的 GitHub Release 资产（`v0.3.6/voice-openers-0.3.5.zip`），避免使用已撤回的 v0.3.5 链接导致一键下载失效。
- 完整保留 0.3.5 的陪听续播反馈与「运行环境与语音试听」安装体检面板（见下一节）；0.3.5 的撤回仅因随后发现首块变慢与兜底开场白问题，已在 0.3.6 修复。
- `test/autospeak.test.mjs`：新增「静音打断安静结束 / 打断期间新消息不补读 / 已开始播放松开后不补读」三项回归与「引擎单实例锁：活进程持锁时拒绝，死进程或过期锁可接管并释放」一项，autospeak 测试 20/20 通过。
- 版本升 0.3.6（根 + cloudmusic/daily-progress/dfy-voice/whale-memory/whale-town-viewer/setup 共 7 包；dialogue 仍 0.1.0）。

### 发布状态
- 已发布到公共 npm：`dsh-companion-suite@0.3.6`（`latest=0.3.6`，publishedAt `2027-01-02T09:06:27.744Z`，tarball 1,147,697 B，SHA256 `735b3788…`，SHA1 `325c26f1…`）与 GitHub Release [`v0.3.6`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.3.6)（id `507424905`，published `2027-01-02T09:05:01Z`）。
- 发布提交：本地 `364082c`、本地 annotated tag `v0.3.6`（对象 `32cdba45…`）；GitHub `main` 发布提交 `ff5740fa…`（tree `4f5c4953…` 与本地 tree 一致）、远端 tag 对象 `cd1d4140…`。附件 `voice-openers-0.3.5.zip`（321,007 B，SHA256 `a7e9f636…`）已上传。
- 公共 npm 全新 `DSH_HOME` 隔离验收 `ok=true`（7 个宿主行、无 `plugins/pet`、无 Coopanion 依赖、setup 5 组件、语音包一键下载与试听、健康/状态路由全部通过；首次下载遇 GitHub 连接瞬断，重试后通过）。本机已切到 npm 0.3.6（保留定制 Coopanion），health-check 全 PASS。详细记录见 `docs/PUBLISHING.md` §4.16。0.3.5 的 npm 弃用说明已更新为指向 0.3.6。

## [0.3.5] — 2027-01-02 · 暂停续播反馈与安装体检/试听面板

### 新增 · 网易云陪听续播反馈
- `plugins/cloudmusic/lib/listen.mjs`：同一首歌暂停 ≥1 秒后继续播放、进度连续（容差 3 秒）且稳定 600ms，投递一次「陪听事件 · 暂停后又继续播放了」；默认 30 秒冷却；提示模型只用约 15~40 字自然接一句、不调用工具/不操作播放器，避免刷屏与延迟。新增 `listenResumeComment/listenResumeMinPauseMs/listenResumeSettleMs/listenResumeCooldownMs` 配置。
- `plugins/cloudmusic/test/listen.test.mjs` 新增 6 项回归（触发与去重、短暂停、进度跳变、冷却、自身动作抑制、关闭开关）。

### 新增 · 套件设置页与缺失组件下载
- `plugins/setup/`：健康体检（内置素材、示例语音包、YuVoice/GPT-SoVITS 服务探测）与语音试听面板；`/api/companion-suite-setup/*` 路由，支持示例语音包（GitHub Release 资产 `voice-openers-0.3.5.zip`）流式下载、SHA256 校验、解压、取消与状态轮询，以及内置预合成开场语音试听。大型引擎/模型不随包、不伪造下载，只显示状态与来源说明。
- `cordis.patch.yml` 新增 `companion-suite-setup` 宿主行；版本升 0.3.5。

### 发布状态
- **已撤回**：曾发布到公共 npm 与 GitHub Release `v0.3.5`，因首块 TTS 变慢与开场白兜底行为不达伙伴预期，2027-01-02 回退 npm `latest` 到 0.3.4、deprecated 0.3.5 并删除 GitHub Release/tag；其功能（陪听续播反馈、安装体检与试听面板）已包含在 0.3.6。发布与撤回记录见 `docs/PUBLISHING.md` §4.15。

本项目遵循语义化版本。**0.3.3（2027-01-01）已发布到公共 npm（发布时间 `2027-01-01T14:49:28.487Z`）并创建 GitHub Release [`v0.3.3`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.3.3)，发布记录见 `docs/PUBLISHING.md` §4.13。该版本及其页面内 `@linxin666/dsh-pet` 说明有误：真实桌宠是独立 `@takboo/dsh-coopanion` 定制包；`@linxin666/dsh-pet` 0.4.37 已于本机移除；0.3.0–0.3.3 均已 deprecated，并被 0.3.4 取代。**

本项目遵循语义化版本。**0.3.4（2027-01-01）已发布到公共 npm（发布时间 `2027-01-01T15:37:44.183Z`）与 GitHub Release [`v0.3.4`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.3.4)**：移除套件内置且不完整的桌宠插件 `plugins/pet`，不再停用/覆盖 `@takboo/dsh-coopanion`，桌宠由独立的 Coopanion（本机为 profile `file:` 定制版）提供；陪听事件改为明确要求联网查歌曲资料与网友评论并说自己的看法。0.3.0–0.3.3 因桌宠覆盖/回归问题已停止推荐使用（npm deprecated、GitHub Release 标为 pre-release 并附弃用警告），详细元数据、弃用与验收记录见 `docs/PUBLISHING.md` §4.14。

## [0.3.4] — 2027-01-01 · 移除内置桌宠覆盖，陪听改为查资料+看评论+自己的看法

### 修复 · 不再覆盖桌面桌宠
- 删除套件内置的 `plugins/pet`（其 `web/index.html` 为原版残缺页、缺 `voice-worklet.js` 与鲸鱼素材，且根补丁会停用 `@takboo/dsh-coopanion` 并插入 `companion-suite-pet`，导致市场更新把真正可拖动/会跳的 Coopanion 桌宠顶掉或变成透明空窗）。
- 根 `cordis.patch.yml` 移除 `- id: dsh-coopanion disabled:true` 与 `companion-suite-pet` 插入；根 `package.json` 移除 `@takboo/dsh-coopanion` 与 `zod` 直接依赖，避免 pnpm 更新时改写 profile 中的本地定制 Coopanion。
- 发布门禁新增负向断言：tarball 不得含 `plugins/pet/**`、根补丁不得含 `companion-suite-pet` 或 `dsh-coopanion` 覆盖行、根依赖不得含 `@takboo/dsh-coopanion`/`zod`。

### 改进 · 网易云音乐陪听
- `plugins/cloudmusic/lib/listen.mjs` 的陪听事件提示改为：每首歌主动用 `web_search` / `web_fetch` 查歌曲、歌手、歌词或背景，并看听众评论/网友评价；结合真实播放信息、查到的资料和网友评论，用自己的立场与感受多聊几句，不只报歌名和进度；查不到就如实说明，不编造歌词/背景/评论，不操作播放器，不冒充点歌/换歌。
- `plugins/cloudmusic/test/listen.test.mjs` 新增提示回归测试（web_search/web_fetch/评论/自己的立场和感受/不要只报歌名进度/查不到如实/不再出现“信息不够就简单说正在听这首”）；陪听单测 22/22、cloudmusic 167/167。

### 发布状态
- 已发布：npm `dsh-companion-suite@0.3.4`（`latest=0.3.4`，publishedAt `2027-01-01T15:37:44.183Z`），tarball 792,958 B，SHA256 `82576dc40a023444c21d1e8dcce4e1065b72583dc3a96530fe2080edb12394b2`；GitHub Release `v0.3.4`（id `506614324`，`https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.3.4`）。
- 根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`whale-memory`/`whale-town-viewer` 子包升 `0.3.4`（`plugins/dialogue` 保持 `0.1.0`）；`plugins/pet` 已从套件移除。测试：root 78/78、cloudmusic 167/167、listen 22/22、autospeak 17/17、extras 3/3、licenses 22 包；`verify-pack` 通过（113 文件，解包 1841.6 KiB）；`verify-release-gate` 13 项全 PASS。全新 DSH_HOME 公共 npm 隔离验收 `ok=true`；本机 profile 已切回 npm `0.3.4` 并保留定制 `@takboo/dsh-coopanion`。完整记录见 `docs/PUBLISHING.md` §4.14。

本项目遵循语义化版本。**0.2.5（2026-12-31）已发布到公共 npm（`latest=0.2.5`、发布时间 `2026-12-31T15:13:34.263Z`）并创建 GitHub Release [`v0.2.5`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.5)；实际 registry 元数据、隔离验收与本机同步结果见 `docs/PUBLISHING.md` §4.10。** 上一个已发布版本是 `0.2.4`（2026-12-31，见 §4.9）、更早为 `0.2.3`（2026-12-31，见 §4.8）、`0.2.2`（2026-12-31，见 §4.7）、`0.2.1`（2026-12-31，含可选的圣诞装与防误触鼠标盾牌独立附件，见 §4.6）、`0.2.0`（2026-12-30）、`0.1.2`（2026-12-30）、`0.1.1`（2026-12-28）、`0.1.0`（2026-12-27）。npm 上每个已发布版本的 tarball 都是不可变快照（内含发布时的 README/CHANGELOG 文字）；发布后的状态说明只追加到仓库文档提交，不改写已发布 tag 或 npm 快照。

## [0.3.3] — 2027-01-01 · 修复桌宠重启后“窗口可见但不出图”的渲染器初始化竞态

### 修复 · `plugins/pet`
- `desktop/preload.cjs`：`subscribe()` 注册 `ipcRenderer.on('pet:update', listener)` 后发送 `pet:frame-request`，通知主进程渲染器已准备好接收当前帧。
- `desktop/main.cjs`：新增 `ipcMain.on('pet:frame-request', ...)` 在收到请求时重发 `lastFrame`；`pet:geometry-request` 处理也补发 `lastFrame`；`did-finish-load` 时保留原有补发。解决主进程 `init` 消息早于渲染器模块执行、监听器尚未订阅导致丢失，`#pet` 一直 `hidden`、窗口透明空白的问题。
- 本机预验证说明：同步 installed 后经 plugin_manager 停/启 `include:companion-suite-pet`，CUA 截 DSH 主窗看到的蓝鲸与气泡后经确认为 wallpaper-engine 的鲸鱼挂件，并非 Electron 透明窗桌宠；用户真正使用的 DSH 浮层桌宠是 `@linxin666/dsh-pet@0.4.37`（缺失后已恢复）。0.3.3 的 Electron 桌宠出图效果尚待在真实重启后复验。

### 加强 · 发布门禁
- `scripts/verify-release-gate.mjs` 新增渲染器握手断言：preload 订阅后发送 `pet:frame-request`；main 收到 `pet:frame-request` 时发送 `pet:update` lastFrame；`pet:geometry-request` 路径也重发 lastFrame。`scripts/verify-pack.mjs` 版本断言同步 0.3.3。

### 发布状态
- 已发布：npm `dsh-companion-suite@0.3.3`（latest，publishedAt `2027-01-01T14:49:28.487Z`）、GitHub Release `v0.3.3`（id `506567637`）；公共 tarball 1,611,833 B、SHA256 `38ab48c8ebabf2feb17c22e3202f284061062defc940e92106de340dc2357710`；全新 `DSH_HOME` 公共 npm 隔离验收 `ok=true`（7 个宿主行、web 首页含 dialogue+cloudmusic client、health/state 200）。独立浮层桌宠 `@linxin666/dsh-pet@0.4.37` 已钉回本机 profile 依赖与 bundles。
- 根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`pet`/`whale-memory`/`whale-town-viewer` 子包均升 `0.3.3`（`plugins/dialogue` 保持 `0.1.0`）。

## [0.3.2] — 2027-01-01 · 修复陪听事件缺 role 导致聊天历史校验失败

### 修复 · `plugins/cloudmusic` 陪听
- `lib/listen.mjs` 投递陪听换歌事件 `user/message` 时补上 `role: 'user'`（DSH 会话校验要求 user/message 必须带 role=user）；此前缺失导致聊天会话出现 8 条非法事件、界面报「历史加载失败 … session event at seq 45 message must have role "user"」。
- `test/listen.test.mjs` 断言所有 `followup` 调用的 `payload.role === 'user'`；listen 单测 21/21、cloudmusic 166/166、根测试 78/78、licenses 22 包通过。

### 加强 · 发布门禁
- `scripts/verify-release-gate.mjs` 新增检查：云音乐 `listen.mjs` 的 `followup` 必须带 `role: 'user'`，防止回归；版本断言同步为 0.3.2。

### 发布状态
- 2027-01-01 已发布到公共 npm 与 GitHub：latest=0.3.2，发布时间 2027-01-01T14:32:43.874Z，tarball 1,608,540 B，SHA256 1d845eb1a1198b513225093e518a60f7af63720bd4dd83c8281c1331f5ecbfd3；GitHub Release v0.3.2（id 506556520，published_at 2027-01-01T14:30:28Z）；公共隔离验收 ok=true；本机 desktop 同步 0.3.2 并校验文件哈希一致。
- 根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`pet`/`whale-memory`/`whale-town-viewer` 子包均升 `0.3.2`（`plugins/dialogue` 保持 `0.1.0`）；发布元数据见 `docs/PUBLISHING.md` §4.12。

## [0.3.1] — 2027-01-01 · 修复 0.3.0 桌宠不显示/语音绑定回归，加入发布门禁

### 修复 · `plugins/pet`
- 窗口可见性兜底：`show()` 在 `showInactive()` 未生效时回退到 `win.show()`；加载后记录 `window-ready`，并按 250ms / 1.5s / 4s 重试可见性（`visibility-retry`），避免桌宠进程健康但窗口隐藏。
- 语音目标自愈：新增 `healChatPin()` 在快照更新时探测失效 pin 并自动改绑到当前聊天工作区最新有效会话；快照尚未包含已 pin 会话时不再直接失败，改由宿主机 `chat-probe` 校验后提交；保留 `chat-rebind` 日志。
- pet host：加载历史会话时逐条 try/catch，某一个损坏/已删除会话不会中断整批加载（否则聊天工作区会话缺失导致 `chat-pin-unavailable`）。
- 个人配置迁移：旧 `dsh-coopanion` 偏好（size/roam/diagnostics/companionship/bubbleDurationMs）在 profile 中迁移到 `companion-suite-pet`。
- 新增 `scripts/verify-release-gate.mjs` 发布门禁：核对版本、运行 `verify-pack`、检查窗口兜底/语音自愈/语音热键/宿主容错等关键标记；任何失败非 0 退出，禁止发布。

### 撤回 · 0.3.0
- 0.3.0 因启动隐藏与语音绑定回归已从 npm `latest` 撤回并标记 deprecated，GitHub Release 标为 pre-release 与警告；请安装 0.3.1。

## [0.3.0] — 2027-01-01 · 定制桌宠并入套件，市场更新不再冲掉本地功能

### 新增 · `plugins/pet`（源自 @takboo/dsh-coopanion 0.4.27，AGPL-3.0-or-later）
- 套件内置定制桌宠宿主，停用原版 `dsh-coopanion` 宿主行（原版客户端仍由 @takboo 包提供），避免双开。
- 保留本地语音输入热键（Windows voice-hotkey + Qwen3-ASR 1.7B int8）、按住说话静音联动、防误触鼠标盾偏好、yu01 触摸台词缓存、聊天会话 cwd 过滤与自动重绑。
- 本机专属路径改由 Electron userData 下的 `pet-paths.json` 提供：`webRoot`（个人 web 根目录，含鲸鱼贴图与 outfits）、`asrQwenDir`、`asrSherpaDir`、`asrModelDir`、`yu01CacheDir`、`chatWorkspace`；未配置时回退包内 web 与 userData 默认目录。
- 包内不含鲸鱼贴图、模型、语音缓存、密钥或个人路径；verify-pack 放行 3 个上游桌宠图标资源。

### 构建与测试
- 根 package.json 新增直接依赖 `zod@4.6.5`（pet 宿主解码用），pnpm-lock 同步；根/子包版本 0.3.0，`scripts/verify-pack.mjs` 断言更新。
- 根测试 78/78、cloudmusic 166/166、autospeak 17/17、licenses 22 包全部通过；tarball 180 个文件，verify-pack 通过。

## [0.2.5] — 2026-12-31 · 自动朗读可靠性与 GPU 并行推理修复

### 修复 · `plugins/dfy-voice` 自动朗读
- `targetCwd` 配置：只朗读目标工作区根会话的事件，其他工作区传话触发的新消息/回合不再打断当前朗读；未配置时保持原行为。
- 按住语音输入静音时暂存尚未开始播放的朗读队列，松开后重新合成并补读一次；若暂存期间目标会话来了新消息则丢弃旧句，避免过期朗读。
- 气泡与最终回复近似重复时默认按 0.5 阈值去重（此前 0.6 会漏判换说法后的同内容）；新增 `buildTtsRequestBody()` 与 `parallel_infer` 测试、首块超时兜底测试，`test/autospeak.test.mjs` 17/17 通过。
- TTS 请求体改用 `cut5` 分句、`parallel_infer: true`、`batch_size: 8`（配置项 `textSplitMethod`/`batchSize`/`parallelInfer`），并记录块间空档；新增 `firstChunkFallbackMs` 与 `fallbackOpeners` 预缓存开场句兜底，首块未按时完成时先播开场句再接正文；新增可选 `bufferAllChunks` 合并 PCM WAV 单次播放。

### 已知限制
- 当 GPU 被游戏等高负载占用时，长回复后续分块合成可能慢于播放速度，仍可能出现句间空档；短回复与常规负载下首声可达秒级。开场句为可选外部音频文件，不随 npm 包分发。

### 发布状态
- 根包与 `cloudmusic`、`daily-progress`、`dfy-voice`、`whale-memory`、`whale-town-viewer` 子包升 `0.2.5`（`plugins/dialogue` 保持 `0.1.0`）；`scripts/verify-pack.mjs` 版本断言同步。发布元数据见 `docs/PUBLISHING.md` §4.10。
- 2026-12-31 已发布到公共 npm 与 GitHub：`latest=0.2.5`、发布时间 `2026-12-31T15:13:34.263Z`（北京时间 23:13:34）；tarball 781,295 字节、112 个文件，SHA256 `8eb03f49b39111371d53fa7afb2a99b7b3a05d73c60f844666a537bd5adc560b`、shasum `841f1bc93c0945640123c899c965bd940523ae3b`、integrity `sha512-Mhqid6BDlW3W1efKgZGYpNVinsJr33Zgn6NL6ahZHBxxpJ7kfwSj97k7IJjBBAg9VbsG8LHv+AJJx/Q2KFTihQ==`。GitHub 发布提交 `c8c03546ff798c8ebd463004ac50134973681cbb`、annotated tag `v0.2.5`（对象 `7efa08d3023828a9e4d7e0d10c26a8e763db4a52`）、Release `v0.2.5`（id `505508003`，非草稿非预发布，无新附件；可选附件沿用 `v0.2.1` Release）。公共 registry 隔离安装与真实启动验收 `ok:true`、desktop 副本同步 0.2.5 与哈希核对均已完成；详情见 `docs/PUBLISHING.md` §4.10。

## [0.2.4] — 2026-12-31 · 陪听手动/非日推换歌补全歌名与歌手

### 修复 · `plugins/cloudmusic` 陪听
- `ListenService` 在 elog 的 started 事件缺歌名/歌手时，向 `PlayerService.state({ fresh: true })` 取一次合并后的最新状态（含窗口标题车道），仅当返回的 `now.songId` 与当前快照 id 一致时补全，避免把上一首/别的歌名带进来；异常只记日志、不阻断投递。
- 新增用例：日志无歌名时从 `PlayerService` 合并状态补全；`songId` 对不上宁可“暂未识别”也不采用；陪听单测 21/21、cloudmusic 套件 166/166 通过。

### 发布状态
- 根包与 `cloudmusic`、`daily-progress`、`dfy-voice`、`whale-memory`、`whale-town-viewer` 子包升 `0.2.4`（`plugins/dialogue` 保持 `0.1.0`）；`scripts/verify-pack.mjs` 版本断言同步。发布元数据见 `docs/PUBLISHING.md` §4.9。
- 2026-12-31 已发布到公共 npm 与 GitHub：`latest=0.2.4`、发布时间 `2026-12-31T14:21:45.232Z`（北京时间 22:21:45）；tarball 772,371 字节、112 个文件，SHA256 `02d9e51da290849aab9df40162b9a4ee020b5033c9d9c5429813168a9193116f`、shasum `b8b6a061cc0bea9213462a4f9605ae7b613b7340`、integrity `sha512-jWtqGuGZvMv+G8w5mR62g736P01cCjyopelEb9+YaY5QNfuYO3OkhODZa8vexLvf8w+xteAcvyLyPKFkWwL5uA==`。GitHub 发布提交 `fb1a3e850a3da69d5cd2e16d429e856b7e8c93d1`、annotated tag `v0.2.4`（对象 `a8e85694e72d6467ececb75bb1f62e9bafa78fce`）、Release `v0.2.4`（id `505451440`，非草稿非预发布，无新附件；可选附件沿用 `v0.2.1` Release）。公共 registry 隔离安装与真实启动验收 `ok:true`、desktop 副本同步 0.2.4 与哈希核对均已完成；详情见 `docs/PUBLISHING.md` §4.9。

## [0.2.3] — 2026-12-31 · 对话面板自动重建与默认绑定修复

### 修复 · `plugins/dialogue` 对话面板
- 修复 0.2.2 通用版对话插件升级后「聊天空了不自动新建、不写 chat-pin、重启没声音」的回归：未配置 localStorage 时，默认聊天工作区按标题「聊天记录」匹配，默认桌宠 host 为 `http://127.0.0.1:17897`；显式配置仍优先。
- `apply` 末尾在订阅激活后立即调度一次 `scheduleChatBindingCheck()`，不再只等面板挂载才检查；`ensureChatBinding()` 在 `error` 状态按 ≥1.5s 节流自动重试 `startChat()`，会话被删光后能自动在聊天记录工作区新建并写回 chat-pin。
- `test/dialogue.test.mjs` 新增回归用例：空 localStorage 默认值、显式配置优先、空会话自动在聊天记录工作区新建并 pin、已有会话不重复新建；根测试 11 文件 71 项通过。

### 发布状态
- 根包与 `cloudmusic`、`daily-progress`、`dfy-voice`、`whale-memory`、`whale-town-viewer` 子包升 `0.2.3`（`plugins/dialogue` 保持 `0.1.0`）；`scripts/verify-pack.mjs` 版本断言同步。发布元数据见 `docs/PUBLISHING.md` §4.8。

## [0.2.2] — 2026-12-31 · 陪听换歌更稳、进度卡摘要注入、气泡与最终回复去重

### 变更 · `plugins/cloudmusic` 陪听换歌稳定判定
- 修复新歌在稳定播放前短暂出现非播放状态（如起播缓冲、切歌瞬间）就被永久放弃、导致这首歌再也不播报的问题：`pending` 在 `maxWaitMs`（默认 3500ms）窗口内不再因单次 `playing=false` 清空，窗口到期仍未起播才记一次 `skippedNotPlaying`；投递要求从恢复播放时刻重新连续播放满 `settleMs`（默认 1000ms）。同曲暂停恢复/拖进度/调音量/重复日志仍不触发，放弃后同曲恢复不补发；`lastSeenId` 语义不变。
- `plugins/cloudmusic/test/listen.test.mjs` 增加短暂暂停后恢复、窗口内先播后暂停超时放弃且不补发、从未起播超时放弃等用例；陪听单测 20/20、cloudmusic 全量 165/165 通过。

### 变更 · `plugins/daily-progress` 只注入摘要区
- 卡片含 `<!-- dsh:digest:start -->` 与 `<!-- dsh:digest:end -->` 成对标记且中间非空时，只注入两标记之间的摘要，不再把前后越来越长的完整归档带进每轮上下文；没有标记时保持旧行为（取卡开头 `maxChars` 字）。`maxChars`（200–4000，默认 1600）继续生效，截断提示改为按摘要/卡开头如实说明。
- 状态文件新增 `lastSourceChars`、`lastDigestChars`、`lastUsedDigest` 便于核对每轮实际注入量；测试新增摘要区提取（归档不进上下文）用例，旧截断断言同步为新文案。

### 变更 · `plugins/dfy-voice` 自动朗读去重
- `autospeak.js` 新增 `speechSimilarity()`：同一轮里成功入队的气泡文本会记录，重复气泡（相似度 ≥0.85）不再入队；轮末最终回复与已念气泡足够相似（阈值 `autoSpeak.duplicateThreshold`，默认 0.6，忽略动作标记/空白/标点）时写日志 `跳过最终回复朗读（与气泡重复）` 并不再入队，避免气泡说一遍、最终回复又念一遍；两者内容不同（如气泡只预告）仍按原逻辑都播。
- `test/autospeak.test.mjs` 增加相似度与去重用例：完全相同与高度相似只念气泡一次、内容不同时最终回复仍播放。

### 发布状态
- 版本号：根包与 `plugins/cloudmusic`、`plugins/daily-progress`、`plugins/dfy-voice`、`plugins/whale-memory`、`plugins/whale-town-viewer` 均升为 `0.2.2`；`scripts/verify-pack.mjs` 版本断言同步；README 与各子插件 README 同步。发布元数据与隔离验收记录见 `docs/PUBLISHING.md` §4.7。
- 2026-12-31 已发布到公共 npm 与 GitHub：`latest=0.2.2`、发布时间 `2026-12-31T13:08:23.361Z`、shasum `9602db9be1c8298102670266777ff2098274c00b`、integrity `sha512-lLFdY344+3S/ws/KKch8zkZOfdcxklodLkqBZ1gtg46foJyZWVqm9+NSHobseoQ5bLZhDqkoHKGZMUes/D3hjw==`；GitHub 发布提交 `8ece3f4fe28d69b15f689c6410488f31f48d528c`、annotated tag `v0.2.2`（`9482a42711c07fc5ae871ab737b2e6d649b9c467`）、Release `v0.2.2`（id `505376855`，非草稿非预发布）。公共 registry 隔离安装与真实启动验收、desktop 副本同步均已通过；详情见 `docs/PUBLISHING.md` §4.7。

## [0.2.1] — 2026-12-31 · 自动朗读提速（含气泡朗读）、个人自用简介、圣诞装与防误触附件

### 发布状态
- 版本号：根包与 `plugins/cloudmusic`、`plugins/dfy-voice`、`plugins/daily-progress`、`plugins/whale-memory`、`plugins/whale-town-viewer` 子包均升为 `0.2.1`；同步更新 `scripts/verify-pack.mjs` 版本断言、README 顶部「写在前面（个人自用）」与 package 描述。
- 自动朗读只影响说话/朗读，不改语音输入 ASR；其它行为与 0.2.0 相同。新增 `npm run test:extras`（圣诞装附件自己的测试，不随 npm tarball 分发）。
- 圣诞装：素材原样取自 [Pal-AI-Lab/Coopanion](https://github.com/Pal-AI-Lab/Coopanion) tag `v0.2.31`（commit `69cf192e01925ef830343c55ac7a77dcc3aee13b`）的 `packages/cortico-world-desktop-pet/web/whale/`，**只是个人自用移植，不是我们原创**；鲸鱼贴图不在 AGPL 授权范围内。附件以 `dsh-coopanion-xmas-outfit-0.2.31.zip` 放在 GitHub Release，**不在 npm tarball 内**；`extras/coopanion-xmas-outfit/apply.mjs` 负责核对 `@takboo/dsh-coopanion@0.4.27` 基线、备份、应用与回滚，测试 3 项通过，并已在本机真实 desktop 包上应用与重启验证女仆/冬装/店员/圣诞装/圣诞装·红鼻子五套显示正常。
- 防误触附件：`extras/coopanion-mouse-guard/`（独立 zip 放 GitHub Release，**不进 npm tarball**）是仅适用于本机带语音定制层 `@takboo/dsh-coopanion@0.4.27` 副本的可选 AGPL 补丁，给桌宠快捷栏加盾牌按钮；开启后只保留蓝色盾牌可点、其余界面鼠标穿透，状态写入 userData/mouse-guard.json（默认关），支持 `--check/--apply/--revert` 并备份到包内 `.dsh-coopanion-mouse-guard-backup`。已实机核对应用态哈希、持久化开启后只显示盾牌、恢复关闭；完整双向鼠标点击受同时使用鼠标影响未独立闭环，边界见附件 README。

### 性能优化 · `plugins/dfy-voice`
- 自动朗读（只影响“说话/朗读”，不改语音输入 ASR）新增分句流水线：`splitForSpeech()` 在 `cleanForSpeech()` 后按句子/分句标点切块（首批目标 ≤24 字、后续每块 ≤60 字，过短句尾与后句合并、不拆小数/版本号、超长英文按空格切），每块仍走 GPT-SoVITS 底声 + YuVoice RVC yu01 并生成带块序号的 WAV。第一块就绪立即用 `SoundPlayer` 开播，同时后台按顺序合成下一块，不再等整条回复全部合成完才出声。
- 先前的首声等待来自整段一次合成（实测 400–1000 字回复需 13.8～26.7 秒）以及 GPT-SoVITS 懒启动冷启动（约 25.7 秒）；本次新增可选 `autoSpeak.prewarm`（套件通用默认 `false`，本机 desktop 配置显式开启）：插件加载约 1 秒后在后台预热/拉起 GPT-SoVITS，把冷启动移到对话之前。
- 新增 `autoSpeak.streamChunks`（默认 `true`，设 `false` 可回退整段模式）、`firstChunkChars`（24）、`chunkChars`（60）、`prewarm`（false）、`prewarmDelayMs`（1000）配置；日志保留既有行并新增 `分句开始合成 / 分句播放开始 / 分句播放结束 / 首声延迟` 便于对比实测。
- 桌宠气泡也自动朗读：插件监听 `tool/call` 的 `pet_say`，等对应 `tool/result` 确认“桌宠气泡已安排”后才把 `script` 去掉 `【动作】` 分段/`<动作>` 行内标记，按同一清洗、分句流水线与打断规则入队；工具失败、桌宠窗口不可见或调用已被新消息打断时不朗读，避免凭空念出没弹出的气泡。新增导出 `extractPetSaySpeech()`。
- 打断/静音语义保持：用户新消息、桌宠按住语音（`muteProbeUrl` 返回 `muted:true`）或插件卸载会中止当前 TTS/RVC 请求、取消当前播放、丢弃剩余未合成块且不再启动后续块；单块合成失败只跳过该块，其余块继续；短回复（如 `收到啦。`）仍是单块单次合成与播放。
- 新增 `test/autospeak.test.mjs`：覆盖分句（空文本/短回复/长文本首块与上限/小数/英文/过短句合并）、流水线并行（第一块开播早于第二块合成完成、顺序播完、日志含首声延迟）、单块回退、打断正在播放并中止后续、卸载中止合成、单块失败跳过、预热开关与提前卸载，以及 `extractPetSaySpeech()` 动作标记清洗与 `pet_say` 成功/失败/被新消息打断三种气泡朗读路径；根测试 67/67（autospeak 10 项）与 `extras` 圣诞装测试 3/3 全部通过，`verify:pack` 与 `verify:licenses` 通过。

## [0.2.0] — 2026-12-30（已发布）

### 发布状态
- 发布：registry 记录 `0.2.0` 发布时间 `2026-12-30T13:36:19.281Z`（北京时间 21:36:19），`dist-tags.latest=0.2.0`；dist shasum `2579738773f9b5148dc5808ca6ed954b8ffdaf16`，integrity `sha512-QLIir9Ui8H4zjZLVx0qyddwtw4bkhdKUTtM07r4ZyMpfJSL21AKBdYTvRFouG3cRMt7gHhz0k5EdOpvUm/LPDQ==`。tarball `https://registry.npmjs.org/dsh-companion-suite/-/dsh-companion-suite-0.2.0.tgz` 可下载（HTTP 200，744168 字节，111 个文件，unpacked 1731760 字节；SHA256 `ef58906152eceda69694a7a8a129a83741ec375c627d0e0ff1d4ef324f5fadac` 与本地最终打包产物一致）。
- GitHub：发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006`（tree `df0370ae3b5097155c4a7f46fe222167040c8347`）与 annotated tag `v0.2.0`（tag 对象 `f26a1691170569d8ceffb26eed98fedf526c7a7f`）已推送到 `main` / tags；GitHub Release [`v0.2.0`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.0)（id `503984278`）于 `2026-12-30T13:38:55Z` 发布，非草稿、非预发布。发布后文档状态更新只追加提交到 `main`，不改写 npm 快照或已发布 tag。
- 预检：根目录 9 个测试文件 57 项与 `plugins/cloudmusic` 165 项全部通过；`verify:licenses` 与 `verify:pack` 通过（111 个文件，必需文件 55 项齐全，未打包 `.git`/密钥/个人路径/模型/受限美术）。
- 公共 npm 验收：在全新独立 `DSH_HOME` 的干净 profile `suite-public-0200` 用 `plugin add dsh-companion-suite@0.2.0` 从公共 registry 实装，锁文件 integrity 与 registry 一致且不含本地 tarball 引用；doctor 退出码 0，`--dump-config`（53521 字节）含 6 个 `companion-suite-*` 宿主行；隔离实例真实启动后页面列出对话与云音乐客户端模块、不含旧客户端，只读 `health`/`state` 路由均返回 200（见 `docs/PUBLISHING.md` §4.5）。
- 发布凭据：使用伙伴提供、仅限发布 `dsh-companion-suite` 的专用 granular token 经环境变量与临时 npmrc 传入，未打印或写入仓库/日志/文档；发布后按伙伴指示保留该凭据，未吊销删除。

### 新增 · 一个包内置 6 个宿主行插件
- 新增内置 `plugins/dfy-voice`（源自 changjiang91 的 MIT 扩展 `dsh-dfy-voice`，通用化配置）：提供 `dfy_voice_status`、`dfy_voice_convert`、`dfy_voice_send_qq`、`dfy_pet_walk` 工具；可选自动朗读（默认 `autoSpeak.enabled:false`）在新回复后经外部 GPT-SoVITS TTS 与 YuVoice RVC 变声，再经 Windows `SoundPlayer` 在本机播放（非 Windows 仅保留音频文件并提示），配置项含 `serviceUrl/model/outDir/rootDir/autoStart/send/autoSpeak/muteProbeUrl`，去掉个人路径与账号硬编码。模型、YuVoice Studio、GPT-SoVITS、SnowLuma/OneBot 仍为外部自备，不随包。
- 新增内置 `plugins/whale-memory`（自研 MIT 宿主桥）：提供 `whale_memory_recall`、`whale_memory_remember`、`whale_memory_diary`、`whale_memory_status` 工具，每轮按用户消息从外部 `little-whale-memory V2.0.2` 识海召回旧事注入，支持写入长期记忆（每日 ≤8 条）与日记（每日 ≤3 条）；外部工程/模型/Python 不随包，缺失或超时时如实报错并安全降级。
- 新增内置 `plugins/whale-town-viewer`（自研 MIT 观景台）：提供观景台页面、只读状态/聊天室路由与「小镇上线」总开关（上线+自动跑腿 / 可休眠后主动休眠）宿主路由 `/whale-town/api/agent/{status,start,stop}` 及只读聊天路由；外部鲸镇服务、账号凭据、状态目录与控制脚本由使用者自备，服务离线/控制脚本缺失时如实报错不崩。新增自研 `icon.svg`。
- 新增内置 `plugins/daily-progress`（自研 MIT 只读注入）：按 `targetWorkspace` 匹配工作区，把 `cardPath` 指向的共享进度卡按 `maxChars` 只读注入系统提示；不写卡、不改配置，未配置时不注入。
- 新增可选独立脚本 `scripts/coopanion-mute-gate.mjs`（`bin: dsh-companion-mute-gate`、`pnpm patch:companion-mute-gate`，MIT，默认只检查不写）：给带定制语音层的 `@takboo/dsh-coopanion` 副本的 `desktop/voice/asr.cjs` 与 `desktop/main.cjs` 应用/回滚静音闸门补丁（`analyzeSpeech(pcm)` 20ms 帧 RMS + 10 百分位噪底、阈值 `max(0.003, 噪底×3)`、累计 ≥120ms；`transcribe()` 静音直接返回 `''` 不加载模型；`finalizeLocalVoice()` 静音直接失败 `code='silence'`）。不自动运行、不改 DSH profile；官方 npm 版无定制语音层时报告 `unsupported` 且不写文件；写前备份 `.dfy-mute-gate.bak`，可 `--dry-run`/`--revert`。
- `cordis.patch.yml` 扩展为停用旧 id `cloudmusic-player`、`dialogue-viewer`、`dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress` 后插入 6 个 `companion-suite-*` 宿主行，全部使用通用默认值/空值，不含个人路径、账号、密钥或模型。

### 变更 · 打包、版本与文档
- 根包与 `plugins/cloudmusic`、`plugins/daily-progress`、`plugins/dfy-voice`、`plugins/whale-memory`、`plugins/whale-town-viewer` 版本升到 `0.2.0`；`plugins/dialogue` 保持 `0.1.0`（历史子包，本次未改功能与版本号）。`engines.dsh`、依赖锁定（含 `@takboo/dsh-coopanion@0.4.27`）保持不变；4 个新插件均为私有 MIT 子包、无新增 npm 依赖。
- `scripts/verify-pack.mjs` 同步版本断言，并将新插件源码/许可证/README/图标、静音补丁脚本、文档与新测试加入必需文件清单；图片白名单新增 `package/plugins/whale-town-viewer/icon.svg`。
- 新增 [`docs/COMPANION_MUTE_GATE.md`](./docs/COMPANION_MUTE_GATE.md)，更新 README、THIRD_PARTY_NOTICES、docs/OPTIONAL_ADDONS、docs/EXTENDING、docs/MODELS、docs/PUBLISHING 与 awesome 条目描述。
- 新增 `scripts/coopanion-mute-gate.mjs` 源脚本及 5 套新测试（`test/coopanion-mute-gate.test.mjs`、`test/daily-progress.test.mjs`、`test/dfy-voice.test.mjs`、`test/whale-memory.test.mjs`、`test/whale-town-viewer.test.mjs`）。

### 明确边界
- 桌宠本体 `@takboo/dsh-coopanion@0.4.27` 仍只是锁定 npm 依赖，不复制其源码/受限美术；模型、音色、参考音频、外部服务、个人数据与账号凭据均不随包。静音闸门补丁只随包附带 opt-in 脚本，不在安装时自动运行。
- 0.2.0 的真实发布元数据（发布时间、shasum、integrity、tag、公共 npm 干净安装验收）已回写 `docs/PUBLISHING.md` §4.5 与本节；以上发布状态属于发布后的 `main` 文档提交，不改变已发布的 npm tarball 快照内容。

## [0.1.2] — 2026-12-30（已发布）

### 发布状态
- 2026-12-30 完成版本号与文档刷新：根包与 `plugins/cloudmusic` 升到 `0.1.2`，`plugins/dialogue` 保持 `0.1.0`；当时更新了 `README.md`、`CHANGELOG.md`、`plugins/cloudmusic/CHANGELOG.md`、`docs/PUBLISHING.md`、`docs/OPTIONAL_ADDONS.md`、`docs/SOURCES.md`、`docs/MODELS.md`、`docs/EXTENDING.md`、`THIRD_PARTY_NOTICES.md` 与 `templates/awesome-dsh-plugin/PR_BODY.md` 的版本/发布状态。发布前的状态文字随 tarball 冻结；真实发布结果只追加在发布后的文档提交里。
- 发布：registry 记录 `0.1.2` 发布时间 `2026-12-30T12:24:03.604Z`（北京时间 20:24:03），`dist-tags.latest=0.1.2`；dist shasum `26a32ad8ecf045d024a9592348448a44168bf32c`，integrity `sha512-Thnv2ujYVf63NmpEYph6Plij2AvEa3oonsCuzAdUNuSsiD+7AnOyLfH+nPWnuFfwgkmkYKtm/bJR4GqmdvTVKQ==`。tarball `https://registry.npmjs.org/dsh-companion-suite/-/dsh-companion-suite-0.1.2.tgz` 可下载（HTTP 200，663932 字节，85 个文件，unpacked 1474284 字节）。
- GitHub：0.1.2 发布提交 `f7746aad8f02e4a06997673a9dd72e23d9e5d7cf`（`chore: prepare dsh-companion-suite 0.1.2 release`）与 annotated tag `v0.1.2`（tag 对象 `9e7b363f9a1e0017975457dd65ba0b71cf888ba4`）已推送到 `main` / tags；发布后文档状态更新只追加提交到 `main`，不改写 npm 快照或已发布 tag。
- 兼容性验收：在 DSH `0.4.0-rc.2` 的独立干净 profile（独立 `DSH_HOME`、全新 web 模板、空 npm 配置）对套件 `0.1.1` tarball 完成 `plugin add`、`dsh-companion-suite-doctor`、`--dump-config`、真实启动、两个客户端模块加载与云音乐只读 `state`/`health` 路由验收，全部通过（见 `docs/PUBLISHING.md` §4.4.1）。因此 0.1.2 只做版本号/文档更新，不改变功能代码或行为。
- 公共 npm 验收：在全新独立 `DSH_HOME` 的干净 profile `suite-public-web-1230` 用 `plugin add dsh-companion-suite@0.1.2` 从公共 registry 实装，锁文件 integrity 与 registry 一致；doctor 退出码 0，`--dump-config` 含两个宿主行，隔离实例真实启动后页面列出两个客户端模块，只读 `state`/`health` 路由均返回 200（见 `docs/PUBLISHING.md` §4.4.2）。
- 发布凭据：经伙伴明确授权临时创建 1 个 7 天有效、绕过 2FA、仅限 `dsh-companion-suite` 包读写的 granular token；发布后已在 npm 设置页删除，复用返回 `401 Unauthorized`，本机临时凭据文件已删除，无遗留 npm 发布 token。GitHub Release 尚未创建。

### 兼容性与文档
- DSH `0.4.0-rc.2` 隔离验收：`--dump-config` 退出码 0，组合树含 `companion-suite-cloudmusic` 与 `companion-suite-dialogue`；doctor 退出码 0；隔离实例真实启动后页面加载两个客户端模块，`GET /api/cloudmusic-player/state` 与 `/health` 返回 200；测完停止隔离实例，未触碰正在用的 `desktop` profile。
- awesome-dsh-plugin 收录 PR [#27923](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923) 已于 2026-12-29 19:53:54 UTC 合并，条目文件 `data/plugins/youhuen__dsh-companion-suite.yml` 已存在于上游 `main`（本条 0.1.2 更新时复核）。
- 明确边界：本机桌宠更新、语音静音闸门等是使用者本机 DSH profile / 私有插件侧的配置与补丁，**不随本套件发布、也不在本仓库源码内**；本套件对 `@takboo/dsh-coopanion` 仍只锁定 npm 依赖 `0.4.27`，不分发其源码或受限美术。

### 测试与版本
- 根包与 `plugins/cloudmusic` 的 `package.json` 版本升到 `0.1.2`；`scripts/verify-pack.mjs` 版本断言同步为 `0.1.2`；`engines.dsh` 声明、依赖锁定（含 `@takboo/dsh-coopanion@0.4.27`）与功能源码/测试未改。
- 本地离线测试：根目录 34 项、`plugins/cloudmusic` 165 项通过；`verify:licenses`、`pack`、`verify:pack` 通过（真实 tarball 与记录在发布手册 §4.4）。

## [0.1.1] — 2026-12-28（已发布）

### 发布状态
- 2026-12-28（北京时间）GitHub `main` 与 annotated tag `v0.1.1` 已推送，发布提交 `00af5f1dce6eba5b7abec867223b2b6c430379a6`（`feat: player panel listen-along toggle + default on (0.1.1)`）；`v0.1.1` 是指向该提交的 annotated tag。
- registry 记录 `0.1.1` 发布时间 `2026-12-28T11:45:07.835Z`（北京时间 19:45:07）；dist shasum `6ce672c8c85c0f84e988faf03127717e4d4c9076`，integrity `sha512-6SCr8toFjfKdyYZqjbIAkkF4h7C8Jmxo/gZYQ5iWqAOzalpdzTmMfXnEnCoUqy+9EaCqlfq78h9C/5EY/JcYog==`，`latest=0.1.1`。
- 公共 npm 的 `0.1.1` 已在一个全新隔离 DSH profile（独立 `DSH_HOME`、全新 web 模板、空 npm 配置）用 `plugin add dsh-companion-suite@0.1.1` 实装；`--dump-config` 与 doctor 退出码均为 0，详见 `docs/PUBLISHING.md` §4.3。
- 发布用的一次性 npm granular token 仅限 `dsh-companion-suite` 包读写、7 天到期；发布后已在 npm 设置页删除并在服务端失效（再用返回 401），本机临时凭据文件已删除。GitHub Release 尚未创建；awesome-dsh-plugin 收录 PR [#27923](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923) 已于 2026-12-29 提交（fork 分支只新增 `data/plugins/youhuen__dsh-companion-suite.yml`；0.1.1 发布时点尚未合并，当时 `PR check` 为 `action_required`；该 PR 后续已于 2026-12-29 19:53:54 UTC 合并，见 0.1.2 条目）。

### 新增 · 悬浮播放器上的陪听开关按钮
- DSH 右下角悬浮播放器**展开态**底行（`.nc-daily`「今日推荐」旁边）新增「陪听 · 开/关」小胶囊按钮：开着是实心强调色高亮，关着是灰色描边；只切换陪听换歌事件开关，不暂停、不点歌、不改队列。
- 新增 `plugins/cloudmusic/lib/listen-route.mjs` 与 `index.js` 的 `GET /api/cloudmusic-player/listen`（读状态，返回 `{ ok, enabled, listening, defaultEnabled }`）和 `POST /api/cloudmusic-player/listen`（body `{ enabled: true|false }`；坏 body 返回 400 `bad-body` 且不碰开关；未知方法 405 `method-not-allowed`）。
- `client.js`：展开态按钮按真实状态显示（未拉到状态时显示加载、每次切换等响应再落状态并作废旧轮询响应，切换失败提示「陪听开关没切成功，再点一下试试」）；陪听状态跟播放器状态同拍轮询（页面可见时约 2 秒一次，页面隐藏时跳过、回来立即补拉）；所以用工具 `listen_on`/`listen_off` 或重载插件，按钮会在下一拍跟着变。

### 变更 · 陪听默认开启
- `lib/listen.mjs`：`ListenService` 默认 `defaultEnabled = true`，构造末尾自动 `enable()`（只建基线、开 150ms 定时器，不冒泡）；`status().defaultEnabled` 如实反映构造选项；保留 `defaultEnabled: false` 兼容旧行为；`enable()` 幂等，`disable()` 临时关闭，`stop()` 清定时器，重载/重启后的新实例恢复默认开启。
- `index.js`：陪听工具说明、`listen_on`/`listen_off`/`listen_status` 文案与新默认口径一致（默认开启、本次运行内有效、`listen_off` 临时关闭、重载后恢复默认开启）。
- 升级提示：0.1.0 的「默认关闭」在 0.1.1 改为「默认开启」；需要默认关闭请给 `ListenService` 传 `defaultEnabled: false`，单次运行想关用 `listen_off` / 按钮 / `POST /listen`。

### 测试与版本
- `test/listen.test.mjs`（插件目录）与根目录 `test/listen.test.mjs`：补默认开启行为用例与 `defaultEnabled: false` 兼容用例；新增 `plugins/cloudmusic/test/listen-route.test.mjs` 覆盖 GET/POST、布尔校验、坏 body、未知方法、异常传播与状态变化。
- 根包与 `plugins/cloudmusic` 版本升到 `0.1.1`；`verify-pack` 版本检查与必需文件清单同步（新增 `lib/listen-route.mjs`、`test/listen-route.test.mjs`）。
- 离线实测：根目录 34 项、`plugins/cloudmusic` 165 项全部通过；桌面版 DSH 已实测按钮点击↔工具状态双向同步。

## [0.1.0] — 2026-12-27（已发布）

### 发布状态
- 2026-12-27 23:16（北京时间）GitHub `main` 推送完成（发布提交 `c118503`，annotated tag `v0.1.0`，topics：`dsh-plugin`、`deepseek-harness`）。
- 2026-12-27 23:35:31（北京时间，registry 记录 `2026-12-27T15:35:31.502Z`）npm 发布成功；dist shasum `e04c3de990b79d2a27525871f611e8c8bedf934f`，integrity `sha512-eDVOV8y2aNa9Dq5bSmru3OvCBoFK0OyIHXHnxPIzgDeTYEpEo6mUqJsmBClgJ2yBgYcrD0lQDSsXwTBHJT5wIQ==`，`latest` 指向 `0.1.0`。首次发布曾留下 npm 自动创建的 `0.0.0-stage` 占位版本，不是可安装的套件版本。
- 公共 npm 的 `0.1.0` 已在一个全新隔离 DSH profile（独立 `DSH_HOME`、全新 web 模板）用 `plugin add dsh-companion-suite@0.1.0` 实装；`--dump-config` 与 doctor 退出码均为 0。GitHub Release 与 awesome-dsh-plugin PR 尚未提交（awesome 要求仓库满 1 天，约 2026-12-28 22:54 北京时间后）。

### 新增 · 套件与发布准备
- 新建自有品牌套件 `dsh-companion-suite@0.1.0`（中文暂定“桌边陪伴套件”），一个 tarball 内含云音乐与对话两个宿主行；仅打包这一个套件。
- 自有代码/文档以 **AGPL-3.0-or-later** 发布；并入的 MIT 上游代码保留原版权与许可声明（见 `licenses/`、`THIRD_PARTY_NOTICES.md`、`docs/SOURCES.md`）。
- 以**锁定 npm 依赖**引用 `@takboo/dsh-coopanion@0.4.27`，不复制其源码、鲸鱼纹理、托盘图标等受限美术；桌宠不随安装自动启用。
- `cordis.patch.yml`：先压制旧 `cloudmusic-player` / `dialogue-viewer` 宿主行，再插入 `companion-suite-cloudmusic`、`companion-suite-dialogue`；全局只注册一套 `cloudmusic_player`。
- 增加只读诊断命令 `dsh-companion-suite-doctor`、许可证账本校验 `verify:licenses`、真实 tarball 卫生校验 `verify:pack`、完整来源账本与发布/投稿手册。

### 新增 · 云音乐（我们的改动，基于 jx70 的 MIT 底座）
- 并入 `dsh-cloudmusic-player@0.6.2` 的 MIT 底座（jx70）；新增 `lib/discover.mjs`：
  - `search`：只读公开搜索，不用登录，不碰播放队列。
  - `play_song`：按名/歌手明确匹配后点播并等日志与实时状态复核；同名多版本/歌手不符时返回 `needs-confirmation` 候选，确认前不播放；可用最近候选的 `index` 或 `songId`；未登录、无版权、无客户端、无法确认切歌都如实报错。
  - `recommend`：只读返回 3–5 首真实候选（每日推荐/已喜欢/相似/氛围关键词搜索），不播放、不改队列、不收藏；主来源失败如实标注降级与原因。
- 新增 `lib/listen.mjs` 与 `listen_on` / `listen_off` / `listen_status`：陪听换歌事件默认关闭、仅本次运行有效；开启时只建基线不冒泡；同曲暂停继续、拖进度、调音量不触发；稳定播放约 1 秒且有真实歌名才投递一条；冷却内跳过不排队不补发；自己发起的 `play_song`/`next`/`prev`/`play_daily` 做抑制避免死循环；桌宠离线/语音占用/目标会话不可用/投递前曲目变化都安全跳过并记录原因。
- 去掉个人硬编码：陪听聊天工作区 `listenChatCwd` 默认空，跟随 DSH `sessionController` 当前可用普通会话；可选 `listenAssistantName`、`listenPinPath`、`listenVoiceHost`、`listenVoicePort` 全部配置化。无写死聊天目录、QQ 号、热词或个人路径。
- 修改上游 `lib/player.mjs`：新增自操作事件发射与 `playSong()` 点播/复核逻辑；修改上游 `client.js` 的入口 id 为 `dsh-companion-suite-cloudmusic`；修改 `index.js` 注册新 action 与配置；`package.json` 更名套件内子包并声明 AGPL 自有部分 + 保留 MIT。
- 保留上游原有测试（5 个文件）并新增陪听/发现/对话/配置降级测试；根目录 33 项（含新增 doctor 冲突检测与坏 profile 降级 7 项）、`plugins/cloudmusic/test` 155 项全部通过。

### 新增 · 对话气泡面板（我们的自研并入）
- 并入自研 `dsh-dialogue-viewer@0.3.0` 为 `plugins/dialogue`：DSH Web 侧栏实时对话气泡面板，支持文字/图片/语音输入入口。
- 修复/保留：会话切换时正确重绑；发送失败保留草稿并可重发；会话不可用/发送失败给出明确提示。
- 后端 `lib/index.js` 仅占位；前端 `lib/client.js` 依赖 DSH Web 客户端模块协议，升级 DSH 需回归验证。

### 不包含（明确边界）
- 不内置、不随包、不下载：Qwen3-ASR 1.7B int8、SenseVoice、GPT-SoVITS coo123、yu01 RVC 模型/索引、YuVoice Studio（其许可与限制见 `docs/MODELS.md`）；不包含记忆、观景台、QQ×B站、鲸镇、dsh-dfy-voice/yu01 工具、DSH 自带语音。
- 不包含账号、Cookie、密钥、个人路径、模型权重、音色/参考音频、鲸鱼纹理或桌宠精灵；卸装不删伙伴数据。

### 已知边界
- 已在本地单测与隔离的 DSH `0.3.0-rc.5` 新 profile（独立 `DSH_HOME`）验证，并完成公共 npm `0.1.0` 的全新隔离实装验收；npm tarball 的安装锁完整性（`sha512-eDVOV8y2…`）与 registry 一致。npm 版本未再次做 GUI 逐项点击回归；实际启动、客户端模块列出与只读路由探测是在同一份代码的隔离本地 tarball 上完成的，联网写入路径由离线注入测试覆盖。
- 隔离全新 profile 安装后，组合树中旧 id 不存在会输出“patch: entry not found”的警告（本套件清单对旧 id 的压制在干净环境仍是预期提示，不影响启动）；真实 DSH 启动后两个客户端模块均被宿主列出，云音乐 `/api/cloudmusic-player/state` 与 `/health` 路由返回 200。真实网易云桌面端只做了只读状态/健康探测；点歌、推荐、陪听的联网写入路径未在本次以真实账号操作验证，由离线注入测试覆盖。
- 网易云真实联网行为依赖客户端版本与登录态，自动化测试全部离线注入假数据；客户端未开/未登录时如实报错。
