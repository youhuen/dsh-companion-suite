# 来源账本 / Sources

本文件回答：**包里的每一块东西是谁做的、从哪来、什么版本/提交、什么许可、我们改了什么。** 机器可读依赖表在 `licenses/dependencies.json`；许可证全文在 `licenses/`；模型与外部可选组件在 [`MODELS.md`](./MODELS.md) 与 [`OPTIONAL_ADDONS.md`](./OPTIONAL_ADDONS.md)；总声明见根 `THIRD_PARTY_NOTICES.md`。

> 口径：**我们的贡献** = 把现有成果组装成可发布套件、配置化去个人化、对话面板的会话重绑/失败草稿重发修复、网易云插件的 `discover`/`listen`/`listen-route` 新模块、悬浮播放器的陪听开关入口与测试；0.2.0 新增 `whale-memory` 宿主桥、`whale-town-viewer` 观景台、`daily-progress` 只读进度卡注入与 `coopanion-mute-gate` 静音闸门补丁脚本，并将 changjiang91 的 MIT `dsh-dfy-voice` 通用化并入（工具与自动朗读配置化、自动朗读默认关）。上游原作者保留其署名；本套件不把任何上游成果写成原创。

## 1. 上游来源总表

| 编号 | 名称 | 原作者/维护者 | 版本或提交 | 许可证 | 来源地址 | 在本包中的形态 | 我们的改动 |
|---|---|---|---|---|---|---|---|
| S1 | `dsh-dialogue-viewer` | 套件作者自研（Coopanion 项目） | 0.3.0（原元数据快照）→ 套件内 0.1.0 | 原快照 MIT；套件版 AGPL-3.0-or-later | 原为工作区本地自研插件，无公开上游仓库 | `plugins/dialogue/` 源码 | 改名/去个人化/配置助手名/保留重绑与草稿重发修复；见 §2 |
| S2 | `dsh-cloudmusic-player` | **jx70** | **0.6.2**（`package.upstream.json`）；无 git commit 信息，按 npm 发布版本归档 | **MIT**（原文保留） | npm `dsh-cloudmusic-player@0.6.2`；`https://github.com/jx70/dsh-cloudmusic-player` | `plugins/cloudmusic/` 源码（fork） | 新增 `lib/discover.mjs`、`lib/listen.mjs`、`lib/listen-route.mjs`、`test/listen.test.mjs`、`test/listen-route.test.mjs`；修改 `index.js`、`lib/player.mjs`、`client.js`、`package.json`、`README.md`、`CHANGELOG.md`；见 §3 |
| S3 | `@takboo/dsh-coopanion` | **takboo**（npm publisher `@takboo`） | **0.4.27**，`pnpm-lock.yaml` 精确锁定 | **AGPL-3.0-or-later**（其内第三方美术不受 AGPL 覆盖） | npm `@takboo/dsh-coopanion@0.4.27`；`https://github.com/takboo/dsh-coopanion` | **仅 npm 依赖**，不复制源码/美术/纹理/托盘图标 | 无代码改动；只调用其服务 |
| S4 | DSH 宿主与开源库 | DeepSeek Harness 及各自作者 | 见 `licenses/dependencies.json` 与 lockfile | MIT / ISC / Apache-2.0 / MPL-2.0 OR Apache-2.0 / BlueOak-1.0.0 / AGPL-3.0-or-later | npm 包名；见 `THIRD_PARTY_NOTICES.md` §2 | npm 生产传递依赖（22 包） | 无改动；仅使用 |
| S5 | 开源模型/外部可选组件 | Qwen Team、FunAudioLLM、RVC-Boss、@铭言sir 等 | 见 `MODELS.md` | Apache-2.0 / MIT / 上游模型协议 / CC BY-NC-SA 4.0 等 | 见 `MODELS.md` | **均不随包** | 套件不打包、不分发；仅文档说明与可选接入 |
| S6 | `dsh-dfy-voice` | **changjiang91** | 本地插件快照（原工作区本地插件的通用化副本；上游仓库 `https://github.com/changjiang91/dsh-dfy-voice`，未记录 git commit） | **MIT**（Copyright (c) 2026 changjiang91，原文见 `plugins/dfy-voice/LICENSE`；保留原声明） | 上游仓库；本地原插件快照 | `plugins/dfy-voice/`（`index.js`、`autospeak.js`、`README.md`、`LICENSE`；版本 0.2.0） | 通用化去个人化配置（`serviceUrl`/`rootDir`/`outDir`/`send.*`/`autoSpeak.*` 等）；自动朗读默认关；工具接口与行为保留；不打包引擎/模型/参考音频；详见 §4.1 |
| S7 | `dsh-whale-memory` | 套件作者自研（原工作区本地插件） | 本地快照 → 套件内 0.2.0 | 套件版 **MIT**（`plugins/whale-memory/LICENSE`） | 无公开上游仓库；后端为独立外部工程 little-whale-memory V2.0.2（LiuFeng2026） | `plugins/whale-memory/` 宿主桥源码 | 改写为通用 MIT 宿主桥：可配置 Python/框架目录/状态目录/注入参数/每日上限；不复制 little-whale-memory 源码，不内嵌个人记忆数据；详见 §4.2 |
| S8 | `dsh-whale-town-viewer` | 套件作者自研（原工作区本地插件） | 本地快照 → 套件内 0.2.0 | 套件版 **MIT**（`plugins/whale-town-viewer/LICENSE`）；`icon.svg` 自研 | 无公开上游仓库；外部鲸镇服务/控制脚本由使用者自备 | `plugins/whale-town-viewer/`（`lib/index.js`、`lib/client.js`、`icon.svg`、`README.md`、`LICENSE`） | 通用化配置（`viewerPort`/`blockId`/`credentialsFile`/`viewerDir`/`pythonPath`/`agentCtlScript`）；不打包外部服务、凭据或状态数据；只保留自研图标；详见 §4.3 |
| S9 | `dsh-daily-progress` | 套件作者自研（原工作区本地插件） | 本地快照 → 套件内 0.2.0 | 套件版 **MIT**（`plugins/daily-progress/LICENSE`） | 无公开上游仓库 | `plugins/daily-progress/index.js`、`README.md`、`LICENSE` | 通用化配置（`enabled`/`targetWorkspace`/`cardPath`/`maxChars`/`order`/`statusFile`）；只读注入，不写卡、不内嵌个人路径/卡片内容；详见 §4.4 |
| S10 | `coopanion-mute-gate.mjs`（静音闸门补丁） | 套件作者自研 | 0.2.0 新增 | **MIT**（随包脚本） | 无公开上游；目标 `@takboo/dsh-coopanion` 为第三方，不随包复制 | `scripts/coopanion-mute-gate.mjs` + `docs/COMPANION_MUTE_GATE.md` | 默认只检查不写；`--apply` 仅对带定制 `desktop/voice` 的 coopanion 副本写 `asr.cjs`/`main.cjs` 补丁并备份 `.dfy-mute-gate.bak`；`--revert` 回滚；官方 npm 版报告 `unsupported` 不写；详见 §4.5 |

### 关于 jx70 与 changjiang91

- 本套件网易云部分的上游是 **jx70** 的 `dsh-cloudmusic-player@0.6.2`（MIT）。
- 0.2.0 起，`plugins/dfy-voice/` 合并自 **changjiang91** 的 `dsh-dfy-voice`（MIT，原文 LICENSE 与署名保留在 `plugins/dfy-voice/LICENSE`、`README.md`）；我们的修改（配置通用化、默认关闭自动朗读、补齐测试等）在修改文件上声明，原 MIT 声明保留。本包仍**未**从 changjiang91 账号发布、未使用其包名/账号，也不宣称代表其观点或获得其背书。
- 套件自有仓库已发布在伙伴本人账号 `youhuen` 下：公开仓库 https://github.com/youhuen/dsh-companion-suite （`main` 与 `v0.1.0`、`v0.1.1`、`v0.1.2`、`v0.2.0` 已推送，发布后文档提交只追加到 `main`；Release [`v0.2.0`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.0) 已创建）；npm 正式包名 `dsh-companion-suite`，`0.1.0` 已于 2026-12-27 发布、`0.1.1` 已于 2026-12-28 发布、`0.1.2` 已于 2026-12-30 发布、`0.2.0` 已于 2026-12-30 发布到公共 registry（当前 `latest=0.2.0`）。不会发到 jx70、changjiang91、takboo 的账号或原包名下。

## 2. `plugins/dialogue` 逐项

| 文件 | 来源 | 归属/许可 | 我们做了什么 |
|---|---|---|---|
| `lib/client.js` | S1 自研快照 | 套件自有，AGPL-3.0-or-later | 改名 `dsh-companion-suite-dialogue`；移除个人称呼/个人路径，助手显示名走配置；**保留已有功能**：在侧栏展示对话气泡、选择会话时正确重绑、发送失败后保留草稿并可重发、语音/文字/图片入口 |
| `lib/index.js` | S1 自研快照 | 套件自有，AGPL-3.0-or-later | 导出名改为套件子包名；空后端入口仅作为宿主占位（真正逻辑在 client 导出） |
| `package.json` | S1 自研快照改写 | 套件自有，AGPL-3.0-or-later | 名称 `dsh-companion-suite-dialogue`、版本 0.1.0、`private: true`、许可证 AGPL；`dsh.client.platform/inject` 保持真实宿主清单 |
| `package.upstream.json` | S1 原元数据 | 原快照 MIT 声明留档 | 仅存档，不参与运行 |
| `README.upstream.md` | S1 旧版 | — | **已删除**（含个人路径/旧昵称，不再随包） |

上游自研功能（会话重绑、失败草稿重发）属于**我们自己的原项目**，并非第三方下载；但最初为 Coopanion 个人自用，故在本账本单列为 S1。

## 3. `plugins/cloudmusic` 逐文件对照（fork 自 S2 `0.6.2`）

### 3.1 原样保留（未改动）的上游文件

| 文件 | 说明 |
|---|---|
| `lib/backend.mjs`、`lib/cache.mjs`、`lib/cdp.mjs`、`lib/cookies.mjs`、`lib/daily.mjs`、`lib/elog.mjs`、`lib/helper.ps1`、`lib/like.mjs`、`lib/lyrics.mjs`、`lib/transport.mjs` | 上游网易云后端、缓存、CDP、Cookie、每日推荐、播放事件日志、PowerShell 助手、喜欢、歌词、传输等；原样保留 |
| `locale/en.json`、`locale/zh.json`、`icon.svg`、`docs/DESIGN.md`、`docs/subtitle-clean.png`、`docs/theme-compare.png` | 上游原样保留（上游文档/截图） |
| `LICENSE` | 上游 MIT 原文（保留） |
| `package.upstream.json` | 上游 `package.json` 快照（archive only，非运行清单） |
| `test/daily.test.mjs`、`test/elog.test.mjs`、`test/like.test.mjs`、`test/lyrics.test.mjs`、`test/transport.test.mjs` | 上游原有测试，保留并运行 |
| `CHANGELOG.upstream.md` | 上游历史 changelog 原文；从原 `CHANGELOG.md` 改名以区别于套件自己的 `CHANGELOG.md` |

### 3.2 我们修改/新增的文件

| 文件 | 类别 | 归属/许可 | 具体内容 |
|---|---|---|---|
| `index.js` | 修改自上游 | 上游基础 MIT；我们的修改 AGPL-3.0-or-later | ① 注册工具新增 `search/play_song/recommend/listen_on/listen_off/listen_status` 与对应参数；② 接入 `DiscoveryService`、`ListenService`；③ 个人硬编码改为配置：`listenChatCwd`（默认空=跟随 DSH 可用会话）、`listenAssistantName`、`listenPinPath`、`listenVoiceHost`、`listenVoicePort`；④ 注入 `coopanion`/`sessionController` 服务、`ctx.effect` 清理监听与播放器；⑤ 工具描述去掉个人称呼/个人目录，改为「DSH 当前可用会话」；⑥ 0.1.1 注册 `ROUTES.listen` 与 `GET/POST /api/cloudmusic-player/listen` 路由（`handleListenRequest` 处理），并把陪听工具/参数文案改为默认开启口径 |
| `lib/player.mjs` | 修改自上游 | 上游基础 MIT；我们的修改 AGPL-3.0-or-later | 在上游播放器助手基础上加入自操作事件（`self-action`/`self-action-result`）与 `playSong()`/`#playSong` 点歌、等待日志/实时状态复核等本地改造，供 `discover.mjs` 的点歌与 `listen.mjs` 自触发抑制使用；未新增任何外部播放器 |
| `client.js` | 修改自上游 | 上游基础 MIT；我们的修改 AGPL-3.0-or-later | 把前端注册入口 id 改为 `dsh-companion-suite-cloudmusic`，与套件子包名一致；0.1.1 新增悬浮播放器展开态底行的「陪听 · 开/关」小胶囊按钮（调 `GET/POST /listen`，只切开关、不改队列/不点歌；跟播放器状态同拍轮询；切换在途防旧响应、失败提示），补中英文文案与样式；其余上游播放面板行为不变；推荐仍通过工具返回 |
| `lib/discover.mjs` | **新增** | 套件自有，AGPL-3.0-or-later | 搜歌（真实网易云接口只读）、按名点歌（严格匹配，歧义返回 `needs-confirmation` 不播放）、`songId`/`index` 候选确认、`recommend`（每日/已喜欢/相似/氛围关键词，只读，不改队列/不自动播放/不收藏；主源失败/空可降级每日并如实标注）、Cookie/网络/限流/不可播等错误分类；详见 `docs/EXTENDING.md` |
| `lib/listen.mjs` | **新增** | 套件自有，AGPL-3.0-or-later | 陪听开关仅内存、**默认开启**（0.1.1 起：构造选项 `defaultEnabled` 默认 true，构造末尾自动 `enable()`；传 `false` 可恢复默认关；`status().defaultEnabled` 如实反映）；`listen_off`/`disable` 只是临时关闭，重载/重启后新实例恢复默认开启；首次只建基线；稳定播放 1000ms 且真实曲目信息才触发；同曲暂停/进度/音量不触发；冷却丢弃不补发；自触发抑制防“自己换歌→事件→再换歌”死循环；投递前复核并检测桌宠可见/语音占用（如实 `skippedVoiceBusy` 等不假称成功）；按 `sessionController.list()` 过滤可用普通会话并按需按 `chatCwd` 过滤；pin 失效重绑最近活跃；投递用 `followup` 并记录真实结果。**已删除原个人聊天目录硬编码及 QQ 号/热词等个人数据** |
| `lib/listen-route.mjs` | **新增** | 套件自有，AGPL-3.0-or-later | 0.1.1 新增 `handleListenRequest(request, { listen, jsonResponse })`：`GET /listen` 只吐 `{ ok, enabled, listening, defaultEnabled }`；`POST /listen` 要求 body `{ enabled: boolean }`（true→enable、false→disable，返回同形载荷）；坏 body/非布尔 400 `bad-body` 且不动开关；未知方法 405 `method-not-allowed`；异常上抛由 `index.js` guard 统一处理；不 import 任何第三方包 |
| `test/listen.test.mjs` | **新增** | 套件自有，AGPL-3.0-or-later | 覆盖搜歌/点歌/歧义/推荐只读、陪听开关/去重/不补发/自触发、会话过滤/重绑/pin 失效、桌宠不可见/语音占用/目标会话不可用等安全降级；0.1.1 起默认行为用例改为默认开启（构造即 enable、定时器、基线不冒泡、enable 幂等、stop 清理），并新增 `defaultEnabled:false` 兼容用例；测试夹具只使用通用 `C:\Workspace\ChatRoom` 等示例路径 |
| `test/listen-route.test.mjs` | **新增** | 套件自有，AGPL-3.0-or-later | 0.1.1 新增 9 项离线用例：GET 载荷、POST true/false、缺 body/坏 JSON/非对象/非布尔 400、未知方法 405、status 抛错向上传播、不改其他状态 |
| `package.json` | 修改自上游 | 包元数据；上游 MIT 声明保留于 `LICENSE` | 名称改 `dsh-companion-suite-cloudmusic`、版本 0.2.0（0.1.0/0.1.1/0.1.2 已发布；0.2.0 为套件新版本）、`private: true`、许可证 `AGPL-3.0-or-later`（上游 MIT 原文保留）；author 注明 jx70 底座与套件修改者；main/exports 指向 `index.js` |
| `README.md` | **重写**（取代上游 README） | 套件自有，AGPL-3.0-or-later | 只写套件版配置、工具 action、知情限制；不再重复上游个人化安装说明 |
| `CHANGELOG.md` | **新增** | 套件自有 | 记录套件版 0.1.0、0.1.1、0.1.2 变更；原上游历史移至 `CHANGELOG.upstream.md` |

### 3.3 上游有但 fork 未保留的项

| 项 | 处理 | 原因 |
|---|---|---|
| 上游 `scripts/` 目录 | 未复制 | 上游发布/构建辅助脚本，运行不依赖；根 `scripts/` 只有套件自己的 `verify-licenses.mjs`、`verify-pack.mjs` 两个开发校验脚本 |
| 上游 `cordis.patch.yml` | 未直接复制；由根 `cordis.patch.yml` 统一注册两个插件 | 避免个人化旧注册 id/配置 |
| 上游 `README.md` | 由套件版重写取代 | 去个人化、补全套件配置说明 |
| 上游 `CHANGELOG.md` | 重命名为 `CHANGELOG.upstream.md` 原文保留 | 与套件 CHANGELOG 区分 |
| `node_modules/`、`.git/` | 不进 tarball | 发布卫生 |

> 未逐行 diff 核对上游 `index.js` 与保留文件是否 100% 字节一致以外的细节；`CHANGELOG.upstream.md` 可查上游 0.6.2 的功能历史。若上游作者认为某处归属标注不准确，请提 issue 更正。

## 4. 套件自有文件（根目录，非上游）

| 路径 | 说明 | 许可 |
|---|---|---|
| `package.json`、`pnpm-lock.yaml`、`pnpm-workspace.yaml`、`.npmrc` | 套件元数据、工作区与锁文件（pnpm 生成，锁定 S2 fork 与 S3） | 配置/自有 AGPL-3.0-or-later；lockfile 为工具生成 |
| `cordis.patch.yml` | DSH 套件清单：禁用 6 个旧插件 id 的安全兜底 + 注册 `companion-suite-{cloudmusic,dialogue,dfy-voice,whale-memory,whale-town-viewer,daily-progress}`（0.2.0） | AGPL-3.0-or-later |
| `bin/doctor.mjs` | 安装后/安装前体检：旧插件残留提示、冲突检测、配置/依赖提示；只读诊断不删数据 | AGPL-3.0-or-later |
| `scripts/verify-licenses.mjs`、`scripts/verify-pack.mjs` | 校验 lockfile 依赖许可证账本与原文目录、解包核对 tarball 卫生与白名单/版本断言（仅开发用，不随运行时加载） | AGPL-3.0-or-later |
| `scripts/coopanion-mute-gate.mjs` | opt-in 桌宠语音静音补丁脚本（`dsh-companion-mute-gate`），默认只检查，详见 §4.5 | MIT |
| `test/dialogue.test.mjs`、`test/discover.test.mjs`、`test/listen.test.mjs`、`test/doctor.test.mjs` | 套件根测试：对话重绑/草稿重发等、搜歌/点歌/推荐纯逻辑、陪听与配置降级、doctor 冲突检测与坏 profile 降级（`plugins/cloudmusic/test/` 另有云音乐测试） | AGPL-3.0-or-later |
| `test/coopanion-mute-gate.test.mjs`、`test/daily-progress.test.mjs`、`test/dfy-voice.test.mjs`、`test/whale-memory.test.mjs`、`test/whale-town-viewer.test.mjs` | 0.2.0 新增根测试：静音补丁、只读进度卡注入、语音桥接、记忆宿主桥、观景台路由与客户端（离线 fake） | AGPL-3.0-or-later（其中静音补丁测试对应脚本为 MIT） |
| `README.md`、`CHANGELOG.md`、`THIRD_PARTY_NOTICES.md`、`LICENSE` | 文档与许可 | 文档 AGPL-3.0-or-later；`LICENSE` 为 AGPL 全文 |
| `docs/SOURCES.md`、`docs/MODELS.md`、`docs/OPTIONAL_ADDONS.md`、`docs/EXTENDING.md`、`docs/PUBLISHING.md` | 来源、模型、可选附件、扩展开发、发布步骤 | AGPL-3.0-or-later |
| `licenses/*` | 依赖许可证副本与元数据 | 各原许可证 |

## 5. 维护规则

1. 新增/升级任何依赖或并入代码：先更新本文件、`THIRD_PARTY_NOTICES.md`、`licenses/`，再重新打包。
2. 不得把 `@takboo/dsh-coopanion` 的源码、受限于其 NOTICE 的美术（鲸鱼纹理、缩略图、托盘图标等）拷入仓库或 tarball；美术由使用者合规自备。
3. 模型权重、推理二进制、个人音色/参考音频、个人聊天记录、密钥、`.env` 一律不得进入仓库或 tarball。
4. 修改上游 MIT 代码时保留原 `LICENSE` 与版权声明；自有新增按 AGPL-3.0-or-later。
5. 0.2.0 新并入的 `plugins/dfy-voice/` 保留 MIT；`plugins/whale-memory`、`plugins/whale-town-viewer`、`plugins/daily-progress` 与静音补丁脚本为 MIT；不复制外部 little-whale-memory / 鲸镇服务源码或数据。

## 4.1 `plugins/dfy-voice` 逐项（fork 自 S6 `dsh-dfy-voice`）

| 文件 | 来源 | 归属/许可 | 我们做了什么 |
|---|---|---|---|
| `index.js` | 修改自 changjiang91 原插件 | 上游 MIT；修改部分按套件 AGPL-3.0-or-later 声明 | 通用化配置（`serviceUrl`/`rootDir`/`outDir`/`autoStart`/`send.*`/`autoSpeak.*`），去除个人目录/账号/引擎路径硬编码；工具 `dfy_voice_status`、`dfy_voice_convert`、`dfy_voice_send_qq`、`dfy_pet_walk` 保留；外部引擎/模型/QQ 发送端由使用者自备并配置 |
| `autospeak.js` | 修改自 changjiang91 原插件 | 上游 MIT；修改部分按套件 AGPL-3.0-or-later 声明 | 会话事件驱动的自动朗读；只在根对话正常完成时触发、清洗文本、串行播放，外部引擎缺失只记日志不影响回复；套件根配置行默认 `autoSpeak.enabled:false`，配好外部 GPT-SoVITS/YuVoice 后由使用者显式开启 |
| `README.md`、`LICENSE` | 上游文档/许可 + 套件修改 | MIT（LICENSE 原文保留） | 写清配置、外部前提、音色许可（CC BY-NC-SA 4.0，禁商用/冒充）与不随包边界 |

## 4.2 `plugins/whale-memory`（自研宿主桥，S7）

`index.js` 作为 DSH 宿主工具桥，向外部 `little-whale-memory V2.0.2`（**LiuFeng2026** 的独立外部工程，不随包）调用四层记忆能力：召回（每轮按用户消息注入少量旧事）、写入长期记忆（每日 ≤8 条）、写日记（每日 ≤3 条）、状态查询。可配置 `pythonExe`/`frameworkDir`/`stateDir`/`inject`/`top`/`maxChars`/`timeoutMs`/`maxRememberPerDay`/`maxDiaryPerDay`/`prompt`/`timeZone`。套件不复制外部工程代码、不内嵌任何记忆数据；外部工程缺失/报错/超时按 `OPTIONAL_ADDONS.md` §4 如实降级。许可 MIT。

## 4.3 `plugins/whale-town-viewer`（自研观景台，S8）

`lib/index.js` 为宿主入口，注册 `/whale-town/api/...` 路由（只读状态/聊天室、总开关 `/agent/{status,start,stop}`，操作互斥、缺失控制脚本返回 `ctl_missing` 等）；`lib/client.js` 为 DSH Web 客户端观景台与总开关界面；`icon.svg` 自研。外部鲸镇服务、状态目录、控制脚本、凭据由使用者自备并通过 `viewerPort`/`blockId`/`credentialsFile`/`viewerDir`/`pythonPath`/`agentCtlScript` 配置；不打包外部服务/凭据/数据。许可 MIT。

## 4.4 `plugins/daily-progress`（自研只读进度卡注入，S9）

`index.js` 按 `targetWorkspace` 规范化匹配当前工作区，在 `enabled` 且该工作区匹配时把 `cardPath` 指向的 Markdown 进度卡按 `maxChars` 截断后只读注入系统提示；`order` 控制排序，`statusFile` 可选只读。不写卡、不改配置、不内嵌个人路径或卡片内容；未配置不注入。许可 MIT。

## 4.5 `scripts/coopanion-mute-gate.mjs`（自研 opt-in 静音补丁，S10）

默认只检查不写；`--package <目录> --apply` 才给带定制语音层（`desktop/voice/asr.cjs`、`desktop/main.cjs`）的 `@takboo/dsh-coopanion` 副本写静音闸门补丁，写前备份 `.dfy-mute-gate.bak`，`--revert` 回滚；官方 npm 版（无定制语音层）报告 `unsupported` 不写文件。不自动运行、不改 DSH profile、不随包复制上游源码。脚本及测试许可 MIT；目标 coopanion 仍为其 AGPL-3.0-or-later（不因本脚本改变）。详见 `docs/COMPANION_MUTE_GATE.md`。

## 4.6 `plugins/setup`（自研安装体检与试听面板，AGPL-3.0-or-later）

`index.js`、`client.js`、`icon.svg` 为套件自研（作者 dsh-companion-suite contributors，AGPL-3.0-or-later）；设置页挂载在 `plugins.bundle.settings`。`assets/opener-1.wav`、`assets/opener-2.wav` 是用本机 yu01 音色模型（GPT-SoVITS + YuVoice RVC）自产的预合成开场语，仅作试听/朗读兜底；音色授权为 CC BY-NC-SA 4.0（禁止商用/冒充），本套件不包含模型权重、引擎或调用账号。示例语音包下载仅指向本套件 GitHub Release 的小附件，SHA256 校验后解压到用户数据目录；YuVoice Studio / GPT-SoVITS 仅探测本机服务，不随包下载或分发，来源见 S5 与 `docs/MODELS.md`。
