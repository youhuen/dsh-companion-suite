# 第三方声明与来源总账 / Third-Party Notices

- 套件：`dsh-companion-suite@0.2.0`（中文暂用名「桌边陪伴套件」；0.1.0、0.1.1、0.1.2、0.2.0 均已发布，当前 `latest=0.2.0`）
- 本文件对应源码快照日期：2026-12-30
- 自有部分（根配置、安装/诊断脚本、文档、`dsh-dialogue-viewer` 的改名与修复、`dsh-cloudmusic-player` 中的新增与修改，以及源自 `dsh-dfy-voice` 的修改）按 **AGPL-3.0-or-later** 发布；完整文本见根 `LICENSE`。自研并内置的 `dsh-whale-memory`、`dsh-whale-town-viewer`、`dsh-daily-progress` 与静音闸门补丁脚本按 **MIT** 发布（各自 `LICENSE`）；源自 `dsh-dfy-voice`（MIT）的原声明保留。
- 并入的 MIT 上游代码**不改变其原作者**。我们只是整合已有成果并附加自己的改动，不把别人的代码、模型、美术或文档写成原创。
- 机器可读版本：`licenses/dependencies.json`（生产依赖及其许可证）；逐文件来源见 `docs/SOURCES.md`；模型与外部可选组件见 `docs/MODELS.md`。

---

## 1. 并入本包源码/配置的插件与代码

### 1.1 `dsh-dialogue-viewer@0.3.0` → 套件内 `plugins/dialogue`（自有）

| 项目 | 内容 |
|---|---|
| 来源 | 本套件作者自研的原 `dsh-dialogue-viewer@0.3.0`，从 Coopanion 工作区迁出并并入；不是第三方下载包 |
| 原作者/维护者 | 套件作者（大肥鱼 / Coopanion 项目伙伴自行开发） |
| 许可证 | 原快照附带 MIT 声明；并入套件后按 AGPL-3.0-or-later 发布。原元数据保存在 `plugins/dialogue/package.upstream.json` |
| 我们改了什么 | 包名改为 `dsh-companion-suite-dialogue`、版本 0.1.0、私有子包；去掉个人名字与个人路径；工具/界面文案使用可配置的助手名；保留会话重绑与失败草稿重发修复；移除旧的个人 README |
| 对应文件 | `plugins/dialogue/*` |

### 1.2 `dsh-cloudmusic-player@0.6.2` → 套件内 `plugins/cloudmusic`（MIT 底座 + 本地修改）

| 项目 | 内容 |
|---|---|
| 来源 | npm 包 `dsh-cloudmusic-player@0.6.2`；上游作者/维护者 **jx70**；仓库 `https://github.com/jx70/dsh-cloudmusic-player`；上游包元数据保存在 `plugins/cloudmusic/package.upstream.json` |
| 许可证 | 上游 **MIT**，原文保留在 `plugins/cloudmusic/LICENSE` 与 `licenses/dsh-cloudmusic-player-MIT.txt`（Copyright (c) 2026 dsh-cloudmusic-player contributors） |
| 上游原生能力 | 本机网易云客户端控制：播放/暂停/切歌/进度/音量/歌词/每日推荐/播放模式/收藏等 |
| 我们的改动/新增 | `lib/discover.mjs`（**新增**）：真实网易云搜索、按名点歌、同名/多版本候选确认、只读推荐（每日/已喜欢/相似/关键词）、失败降级与如实报错；`lib/listen.mjs`（**新增**）：陪听开关（0.1.1 起默认开启，构造即 `enable()`，`defaultEnabled:false` 可关；`listen_off` 临时关闭、重载恢复默认开）、曲目稳定判定、去重/冷却/不补发/自触发抑制、按 DSH 当前可用会话投递、可选语音占用跳过；`lib/listen-route.mjs`（**新增**，0.1.1）：陪听开关路由处理 `GET/POST /api/cloudmusic-player/listen`（GET 读状态、POST 按布尔 `enabled` 切换、坏 body 400、未知方法 405）；`index.js`（**修改**）：注册 `search/play_song/recommend/listen_on/listen_off/listen_status`、配置项、从个人路径改配置化、会话与语音地址可配，0.1.1 注册 `GET/POST /listen` 路由并同步默认开启口径文案；`client.js`（**修改**）：入口 id 改为 `dsh-companion-suite-cloudmusic`，0.1.1 新增悬浮播放器展开态「陪听 · 开/关」小胶囊按钮（读/写 `/listen`，只切开关、不改队列；与播放器状态同拍轮询，切换在途防旧响应）；`package.json`（**修改**）：子包改名/私有化/许可证改为 AGPL-3.0-or-later 并保留上游 MIT；新增并运行 `test/*.test.mjs`（含 0.1.1 的 `test/listen-route.test.mjs`）；新增本套件编写的 README 与 CHANGELOG；原 `CHANGELOG.upstream.md` 保留为上游历史 |
| 许可证关系 | 我们的新增与修改按 AGPL-3.0-or-later 发布；MIT 允许这一点，但原作者版权与 MIT 许可声明继续保留。上游原有的纯 MIT 版本仍可在 npm 获取 |
| 对应文件 | `plugins/cloudmusic/index.js`、`client.js`、`lib/discover.mjs`、`lib/listen.mjs`、`lib/listen-route.mjs`、`test/*`、`CHANGELOG.upstream.md`、`LICENSE` |

> 说明：`lib/player.mjs` 等文件来自上游 MIT 包；我们在其中未做修改的文件仍是上游代码。详细逐文件“改了/没改”见 `docs/SOURCES.md`。

### 1.3 `@takboo/dsh-coopanion@0.4.27`（锁定依赖，不复制源码）

| 项目 | 内容 |
|---|---|
| 包名/版本 | `@takboo/dsh-coopanion@0.4.27`（`dependencies` 精确锁定 `0.4.27`，不写 `^`） |
| 作者/维护者 | npm scope 与仓库所有者 **`takboo`**；仓库 `https://github.com/takboo/dsh-coopanion`；npm 包无单独 `author` 字段，publisher 为 `@takboo` |
| 许可证 | **AGPL-3.0-or-later**（见 `licenses/deps/takboo__dsh-coopanion@0.4.27/` 与其 `THIRD_PARTY_NOTICES.md`） |
| 我们是否复制 | **不复制**它的源码、美术、鲸鱼纹理、缩略图、托盘图标到本 tarball；只作为 npm 依赖安装。桌宠功能为本套件**可选/由使用者自备** |
| 美术限制 | coopanion 的第三方美术（含鲸鱼纹理/托盘图标等）不受其 AGPL 覆盖，权利归原作者/原画师；文档见 `licenses/takboo-dsh-coopanion-THIRD_PARTY_NOTICES.md`。本套件不包含任何受限美术，不暗示原作者背书 |
| 我们的改动 | 不改其上游源码；仅随包提供 opt-in 静音闸门补丁脚本（见 §1.8），另在陪听投递前调用它的 `coopanion` 服务做“桌宠是否可见”检测 |

### 1.4 `dsh-dfy-voice`（源自 changjiang91 的 MIT 扩展）→ 套件内 `plugins/dfy-voice`

| 项目 | 内容 |
|---|---|
| 来源 | 原作者 **changjiang91** 的 MIT 扩展 `dsh-dfy-voice`（原为个人可选扩展）；原版权与许可见 `plugins/dfy-voice/LICENSE` |
| 许可证 | 原 **MIT** 原文保留在 `plugins/dfy-voice/LICENSE`；本套件的修改部分按 AGPL-3.0-or-later 发布 |
| 我们改了什么 | 去掉个人绝对路径/账号/配置硬编码，配置通用化（`serviceUrl/model/outDir/rootDir/autoStart/send/autoSpeak/muteProbeUrl` 等可配）；保留 `dfy_voice_status`、`dfy_voice_convert`、`dfy_voice_send_qq`、`dfy_pet_walk` 工具与可选自动朗读能力；并入套件宿主行 `companion-suite-dfy-voice`（默认 `autoSpeak.enabled:false`） |
| 对应文件 | `plugins/dfy-voice/index.js`、`plugins/dfy-voice/autospeak.js`、`plugins/dfy-voice/package.json`、`plugins/dfy-voice/LICENSE`、`plugins/dfy-voice/README.md`、`test/dfy-voice.test.mjs` |

### 1.5 `dsh-whale-memory`（套件自研 MIT 宿主桥）→ 套件内 `plugins/whale-memory`

| 项目 | 内容 |
|---|---|
| 来源 | 本套件作者自研的 DSH 宿主桥（MIT）；对接的外部记忆框架 **little-whale-memory V2.0.2** 由 **LiuFeng2026** 维护，是独立外部工程，不随包、不复制其代码 |
| 许可证 | **MIT**（`plugins/whale-memory/LICENSE`）；外部框架遵循其自身许可 |
| 能力 | 提供 `whale_memory_recall`、`whale_memory_remember`、`whale_memory_diary`、`whale_memory_status` 工具；每轮按用户消息召回少量旧事注入（`inject:true`），写入上限 remember ≤8/日、diary ≤3/日；外部框架/Python/状态目录可配置，缺失或超时的错误如实返回 |
| 对应文件 | `plugins/whale-memory/index.js`、`plugins/whale-memory/package.json`、`plugins/whale-memory/LICENSE`、`plugins/whale-memory/README.md`、`test/whale-memory.test.mjs` |

### 1.6 `dsh-whale-town-viewer`（套件自研 MIT 观景台）→ 套件内 `plugins/whale-town-viewer`

| 项目 | 内容 |
|---|---|
| 来源 | 本套件作者自研的观景台前端与宿主桥（MIT）；不含外部鲸镇服务、账号凭据或状态目录 |
| 许可证 | **MIT**（`plugins/whale-town-viewer/LICENSE`）；`icon.svg` 为自研图标 |
| 能力 | 观景台 Web 页面、只读状态/聊天室、`/whale-town/api/agent/{status,start,stop}` 总开关（上线+自动跑腿 / 可休眠后主动休眠）；服务未运行/控制脚本缺失/进行中操作互斥时如实报错（如 `online:false`、`ctl_missing`、`409 busy`），外部服务地址/目录可配置 |
| 对应文件 | `plugins/whale-town-viewer/lib/index.js`、`plugins/whale-town-viewer/lib/client.js`、`plugins/whale-town-viewer/icon.svg`、`plugins/whale-town-viewer/package.json`、`plugins/whale-town-viewer/LICENSE`、`plugins/whale-town-viewer/README.md`、`test/whale-town-viewer.test.mjs` |

### 1.7 `dsh-daily-progress`（套件自研 MIT 只读注入）→ 套件内 `plugins/daily-progress`

| 项目 | 内容 |
|---|---|
| 来源 | 本套件作者自研（MIT）；不写共享进度卡、不改任何个人配置 |
| 许可证 | **MIT**（`plugins/daily-progress/LICENSE`） |
| 能力 | 按 `targetWorkspace` 匹配会话工作区，将 `cardPath` 指向的 Markdown 进度卡按 `maxChars` 截断后只读注入系统提示；`targetWorkspace` 或 `cardPath` 为空时不注入 |
| 对应文件 | `plugins/daily-progress/index.js`、`plugins/daily-progress/package.json`、`plugins/daily-progress/LICENSE`、`plugins/daily-progress/README.md`、`test/daily-progress.test.mjs` |

### 1.8 桌宠静音闸门补丁脚本（套件自研 MIT，opt-in）→ `scripts/coopanion-mute-gate.mjs`

| 项目 | 内容 |
|---|---|
| 来源 | 本套件作者自研（MIT）；只服务带定制 `desktop/voice` 语音层的 `@takboo/dsh-coopanion` 副本 |
| 许可证 | **MIT**（脚本头部声明）；被修改的外部桌宠包仍遵循其原许可（`@takboo/dsh-coopanion` 为 AGPL-3.0-or-later） |
| 行为 | 默认只检查不写；`--package <目录> --apply` 才在目标目录写入静音闸门并保留 `.dfy-mute-gate.bak`；`--revert` 回滚；官方 npm 版 `@takboo/dsh-coopanion@0.4.27` 无定制语音层，报告 `unsupported` 且不写文件；不自动运行、不改 DSH profile |
| 对应文件 | `scripts/coopanion-mute-gate.mjs`、`docs/COMPANION_MUTE_GATE.md`、`test/coopanion-mute-gate.test.mjs` |

### 1.9 仅参考、未并入的 DSH 本体与官方插件

- **DeepSeek Harness（DSH）**：宿主程序，由 DeepSeek 提供；本套件不复制 DSH 源码，只按其插件/工具/服务接口编写扩展。DSH 自身语音、Queen3-ASR 集成、记忆、观景台等**不随包**，见 `docs/MODELS.md` 与 `docs/OPTIONAL_ADDONS.md`。
- DSH 官方 `@deepseek-ai/schemastery@3.20.1`、`@deepseek-ai/cosmokit@1.10.1`：以 npm 开源依赖形式进入生产依赖树（MIT），见第 2 节；未复制其源码。

---

## 2. 随包 / 运行时传递的开源依赖（以实际 lockfile 为准）

本套件运行时 npm 依赖树（`pnpm-lock.yaml` importers → snapshots，`pnpm install --prod` 后为 22 个包，包含可选/类型包）。许可证原文副本在 `licenses/deps/<name>@<version>/`，元数据在 `licenses/dependencies.json`。这些依赖由 npm 在安装时拉取，不把源码手工拷入 tarball（`@takboo/dsh-coopanion` 的许可证文件另存 `licenses/` 作声明）。

| 名称 | 版本 | 许可证 | 用途 | 来源 / 作者 |
|---|---|---|---|---|
| `@deepseek-ai/cosmokit` | 1.10.1 | MIT | 工具库（schemastery 依赖） | npm `@deepseek-ai/cosmokit`；Shigma；`https://github.com/deepseek-ai/deepseek-harness` |
| `@deepseek-ai/schemastery` | 3.20.1 | MIT | 插件配置模式校验/DSH 插件配置 | npm `@deepseek-ai/schemastery`；Shigma |
| `@electron-internal/extract-zip` | 1.0.11 | MIT | Electron 安装包解压（运行时传递） | npm；Electron 维护；`https://github.com/electron/extract-zip` |
| `@electron/get` | 5.1.1 | MIT | 下载 Electron 产物 | npm；Samuel Attard；`https://github.com/electron/get` |
| `@standard-schema/spec` | 1.1.0 | MIT | Standard Schema 规范类型 | npm；Colin McDonnell |
| `@takboo/dsh-coopanion` | 0.4.27 | AGPL-3.0-or-later | 可选桌宠与 `coopanion` 服务；美术不随包 | npm `@takboo/dsh-coopanion`；takboo；`https://github.com/takboo/dsh-coopanion` |
| `@types/node` | 24.19.5 | MIT | Node 类型定义（类型） | npm；DefinitelyTyped 贡献者 |
| `@types/trusted-types` | 2.0.7 | MIT | DOMPurify 可选类型 | npm；DefinitelyTyped 贡献者 |
| `debug` | 4.4.3 | MIT | 调试日志库（@electron/get、sumchecker 依赖） | npm；Josh Junon（qix） |
| `dompurify` | 3.4.17 | MPL-2.0 OR Apache-2.0 | coopanion 的 HTML 消毒；按其声明实际按 Apache-2.0 使用，两个许可原文都保留 | npm；Cure53 / DOMPurify 贡献者；`https://github.com/cure53/DOMPurify` |
| `electron` | 44.7.0 | MIT | coopanion 桌宠运行时（由 npm 安装，下载 Electron 二进制） | npm；Electron Community；`https://github.com/electron/electron` |
| `env-paths` | 3.0.0 | MIT | 跨平台用户数据目录名 | npm；Sindre Sorhus |
| `fflate` | 0.8.3 | MIT | 压缩/解压 | npm；Arjun Barrett（101arrowz） |
| `graceful-fs` | 4.2.12 | BlueOak-1.0.0 | 文件系统兼容层 | npm；Isaac Z. Schlueter / Node.js contributors |
| `marked` | 18.1.1 | MIT | Markdown 解析 | npm；Christopher Jeffrey / marked contributors |
| `ms` | 2.1.3 | MIT | 毫秒时间格式化（debug 依赖） | npm；Vercel / Josh Junon |
| `progress` | 2.0.3 | MIT | 终端进度条（@electron/get 依赖） | npm；TJ Holowaychuk / contributors |
| `semver` | 7.8.6 | ISC | 语义化版本（@electron/get 依赖） | npm；GitHub Inc. / Isaac Z. Schlueter |
| `sumchecker` | 3.0.1 | Apache-2.0 | Electron 下载校验和 | npm；Mark Lee |
| `undici` | 7.30.5 | MIT | HTTP 客户端（@electron/get 可选依赖） | npm；Node.js contributors |
| `undici-types` | 7.24.6 | MIT | undici 类型 | npm；Node.js contributors |
| `zod` | 4.6.5 | MIT | 模式校验 | npm；Colin McDonnell / Zod contributors |

**依赖边（来自 lockfile）**：`schemastery → cosmokit, @standard-schema/spec`；`coopanion → schemastery, dompurify, electron, fflate, marked, zod`；`electron → @electron-internal/extract-zip, @electron/get, @types/node`；`@types/node → undici-types`；`@electron/get → debug, env-paths, graceful-fs, progress, semver, sumchecker, (optional) undici`；`debug → ms`；`sumchecker → debug`；`dompurify → (optional) @types/trusted-types`。`undici`、`@types/trusted-types` 为可选依赖；没有随包的模型文件或原生二进制。

**开发/测试依赖**：仓库本身只用 Node.js 22+ 内置 `node --test` 与 `node:assert`，未引入额外开发依赖；`node_modules` 不进入 tarball。上游 `dsh-cloudmusic-player` 历史 package 的 devDependencies 不从旧包继承。

**`dompurify` 双许可说明**：SPDX 为 `MPL-2.0 OR Apache-2.0`。coopanion 的 `THIRD_PARTY_NOTICES.md` 声明按 Apache-2.0 使用；本套件保留其 `LICENSE` 与 `LICENSE-MPL` 文本，不对其做修改。

**`@takboo/dsh-coopanion` 传递依赖的第三方美术/字体等**：见 `licenses/takboo-dsh-coopanion-THIRD_PARTY_NOTICES.md` 原文；其中受限美术不在本 tarball 内，使用者须自备并遵守其条款。

---

## 3. 开源模型与外部可选组件（不随包）

完整核对表（名称、参数/量化、作者/发布方、许可证/限制、来源、是否随包、接入方式）见 **`docs/MODELS.md`**。摘要：

| 组件 | 发布方/作者 | 许可证/限制（已核对口径） | 随包 | 备注 |
|---|---|---|---|---|
| Qwen3-ASR 1.7B（本地 ONNX int8） | Qwen Team, Alibaba Cloud（上游 `Qwen/Qwen3-ASR-1.7B`）；ONNX/sherpa-onnx 部署格式由 k2-fsa/sherpa-onnx 生态提供 | 上游模型卡标注 **Apache-2.0**；sherpa-onnx 代码 Apache-2.0；**本地 int8 转换产物具体发布页未能离线逐字节核验** | 否 | 本地语音转录可选；DSH 自带语音或自备模型，不假装内置 |
| SenseVoiceSmall（ONNX int8） | FunAudioLLM / 阿里通义（现 QwenAudio/SenseVoice） | 仓库代码 **MIT**；模型权重按上游模型卡/模型开源许可协议（含署名等要求；本次未能重新逐字核验许可证版本） | 否 | DSH 自带语音回退模型/可选用，本套件不打包 |
| GPT-SoVITS（软件） | RVC-Boss 等贡献者 | **MIT**（本地安装目录 LICENSE 已核对） | 否 | 外部可选 TTS 运行时；套件内置的 `dfy-voice` 自动朗读仅在配置开启后经本机地址调用它，软件本身不随包 |
| coo123（GPT-SoVITS 权重） | 伙伴使用本地素材**自训**，非公开开源模型 | 软件 MIT；**自备权重许可取决于训练素材与作者安排，未单独核实**，不作为开源模型再分发 | 否 | 个人音色权重与参考音频，本套件不附带、不公开下载 |
| yu01 RVC 模型与索引 | @铭言sir（B站 386992101）/ YuVoice；模型来源 modelscope `seed200/MYSIR_DFY_YU1` | **CC BY-NC-SA 4.0**：署名、**禁止商用**、相同方式共享；**禁止冒充他人**；模型与引擎索引校验值见 MODELS | 否 | 需用户自行合法取得并同意许可；本套件不含权重/索引 |
| YuVoice Studio 1.3.0（变声引擎/API） | @铭言sir（B站 386992101） | **CC BY-NC-SA 4.0**（本地 LICENSE/MODEL_README 已核对）；原创代码/界面/文档与 yu1 模型同一许可 | 否 | 外部 HTTP 服务（本机默认 `127.0.0.1:7801`）；套件内置的 `dfy-voice` 工具/自动朗读会调用外部 YuVoice 服务做变声，引擎与模型不随包；陪听语音互斥检测另靠外部 `/voice-mute`，不是内置 |
| little-whale-memory V2.0.2 | **LiuFeng2026**（独立外部工程） | 外部工程自身许可（未随包，以原仓库为准） | 否 | 四层记忆的后端；套件只随包提供 MIT 宿主桥 `whale-memory`，不复制其代码/数据；未装或不可用时如实报错 |
| 鲸镇服务与总开关控制脚本 | 使用者自备的本地服务/脚本 | 由使用者自备 | 否 | 观景台 `whale-town-viewer` 的内置前端/宿主路由依赖它读取状态与执行上线/休眠；服务/凭据/状态目录不随包 |
| FFmpeg / UVR5 / PyTorch / fairseq / faiss / RMVPE / librosa / soundfile / FastAPI / Uvicorn / Pydantic 等推理组件 | 各自社区 | 分别 MIT / BSD / ISC / LGPL / Apache 等 | 否 | YuVoice 上游推理组件，本套件不调用也不打包；细节见 MODELS 与 YuVoice 本地 NOTICE |

**没有随 tarball 分发任何模型权重、推理二进制、Electron 固化二进制或受限美术资源。** tarball 内仅含 cloudmusic 上游 MIT 图标/截图与本套件自研的 `whale-town-viewer/icon.svg`。`@takboo/dsh-coopanion` 与 `electron` 由 npm 依赖在安装时获取，其自带/要求的资源由各自许可约束。

---

## 4. 许可证文件索引

| 文件 | 内容 |
|---|---|
| `LICENSE` | 套件自有部分 AGPL-3.0-or-later 全文 |
| `plugins/cloudmusic/LICENSE`、`licenses/dsh-cloudmusic-player-MIT.txt` | 上游网易云插件 MIT 原文 |
| `plugins/dfy-voice/LICENSE` | 源自 changjiang91 的 `dsh-dfy-voice` MIT 原文（修改部分 AGPL-3.0-or-later） |
| `plugins/whale-memory/LICENSE`、`plugins/whale-town-viewer/LICENSE`、`plugins/daily-progress/LICENSE` | 三个自研子插件的 MIT 原文 |
| `licenses/takboo-dsh-coopanion-LICENSE-MIT.txt`、`licenses/takboo-dsh-coopanion-THIRD_PARTY_NOTICES.md` | 锁定依赖 coopanion 的 MIT 组件声明/通知副本 |
| `licenses/deps/<name>@<version>/` | 22 个生产传递依赖的许可证文本（由 pnpm store 拷贝，脚本 `scripts/collect-licenses.mjs` 生成） |
| `plugins/dialogue/package.upstream.json`、`plugins/cloudmusic/package.upstream.json` | 上游元数据快照（版本、作者、原许可） |
| `docs/SOURCES.md`、`docs/MODELS.md`、`docs/OPTIONAL_ADDONS.md` | 本套件编写的来源账本 |

## 5. 修改与维护说明

- 本套件不是 jx70、changjiang91、takboo 或任何原作者的官方发行版；所有问题请提到本套件自己的仓库：https://github.com/youhuen/dsh-companion-suite 。
- 若后续升级 `@takboo/dsh-coopanion` 或其他依赖，必须重新运行 `pnpm run verify:licenses` 与 `scripts/collect-licenses.mjs` 并复核本文件。
- 本文件如有遗漏或与上游最新声明不一致，以各上游仓库/模型卡的原始许可证为准；并请在本套件仓库提 issue 更正。
