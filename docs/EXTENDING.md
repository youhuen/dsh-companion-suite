# 架构与扩展指南 / Extending

本文说明 `dsh-companion-suite@0.2.0` 的实际结构、哪些接口已验证、哪些只是保留位置/未验证的设想，并给出最小“加一个工具”的示例。0.1.x 的云音乐/对话描述仍然有效；0.2.0 新增了 4 个宿主行插件和一个 opt-in 静音闸门脚本。

## 1. 总览

```text
DSH 宿主（读取 package.json 的 dsh.bundle.patch → cordis.patch.yml）
├─ companion-suite-cloudmusic    (plugins/cloudmusic/index.js, NS = cloudmusic)   —— 云音乐工具+路由
│   ├─ PlayerService（上游 MIT 底座）：本机网易云控制、Cookie、歌词、每日推荐、播放事件
│   ├─ DiscoveryService（lib/discover.mjs）：search / play_song / recommend
│   ├─ ListenService（lib/listen.mjs）：陪听稳定判定、过滤、投递（默认开启）
│   ├─ 陪听路由（lib/listen-route.mjs）：GET/POST /api/cloudmusic-player/listen
│   └─ 可选运行时服务：coopanion（桌宠可见性）、sessionController（可用会话）、语音占用探测 HTTP
├─ companion-suite-dialogue      (plugins/dialogue)          —— 后端空壳 + DSH Web 客户端侧栏面板
├─ companion-suite-dfy-voice     (plugins/dfy-voice/index.js) —— 语音桥接工具 + 可选自动朗读
│   ├─ autospeak.js：听 DSH 回复 → 外部 GPT-SoVITS 合成干声 → 外部 YuVoice 变声 → 本机 SoundPlayer 播放（需显式开启）
│   └─ 外部自备：YuVoice Studio HTTP、GPT-SoVITS/coo123、SnowLuma/QQ、coopanion 走路
├─ companion-suite-whale-memory  (plugins/whale-memory/index.js) —— 四层记忆 DSH 宿主桥
│   └─ 外部自备：little-whale-memory V2.0.2（Python/CLI/状态目录）
├─ companion-suite-whale-town-viewer (plugins/whale-town-viewer/lib/index.js) —— 鲸镇观景台
│   ├─ lib/index.js：Host 路由 /whale-town/api/...（status/chat/agent ctl）
│   ├─ lib/client.js：DSH Web 客户端观景台与总开关 UI（icon.svg 自研）
│   └─ 外部自备：鲸镇服务/状态目录/控制脚本/凭据
└─ companion-suite-daily-progress (plugins/daily-progress/index.js) —— 只读进度卡注入
    └─ 外部自备：共享进度 Markdown 卡片
scripts/coopanion-mute-gate.mjs（bin: dsh-companion-mute-gate）—— opt-in 桌宠语音静音补丁（默认只检查）
```

锁定依赖 `@takboo/dsh-coopanion@0.4.27` 由 npm 安装到依赖树；本套件**不**自动把它注册进 DSH 配置、不复制其源码/美术。所有外部模型、引擎、服务、凭据、个人目录/记忆数据均不随包，用户须自行准备；缺失时如实降级（见 `OPTIONAL_ADDONS.md` §4）。

## 2. 目录

| 路径 | 作用 |
|---|---|
| `cordis.patch.yml` | 先停用 6 个旧独立插件 id（`cloudmusic-player`/`dialogue-viewer`/`dfy-voice`/`whale-memory`/`whale-town-viewer`/`daily-progress`），再 `insert` 6 个 `companion-suite-*` 行并给通用默认配置 |
| `plugins/cloudmusic/` | 云音乐插件（0.2.0；`index.js`、`lib/player.mjs`、`discover.mjs`、`listen.mjs`、`listen-route.mjs`、自带 LICENSE/README） |
| `plugins/dialogue/` | 对话面板：`lib/index.js` 后端空壳，`lib/client.js` Web 客户端模块（`dsh.client.platform=web`） |
| `plugins/dfy-voice/` | 语音桥接：`index.js`（4 个工具与路由）、`autospeak.js`、`LICENSE`（MIT 上游声明 + 修改说明）、`README.md` |
| `plugins/whale-memory/` | 记忆宿主桥：`index.js`、`LICENSE`、`README.md` |
| `plugins/whale-town-viewer/` | 观景台：`lib/index.js`、`lib/client.js`、`icon.svg`、`LICENSE`、`README.md` |
| `plugins/daily-progress/` | 只读进度卡注入：`index.js`、`LICENSE`、`README.md` |
| `bin/doctor.mjs` | 只读诊断旧插件残留/配置/依赖，不删数据 |
| `scripts/` | `verify-licenses`、`verify-pack`、`coopanion-mute-gate.mjs` 等维护/可选脚本（非自动运行） |
| `test/` | 根测试 9 个文件：`dialogue`/`discover`/`listen`/`doctor`/`coopanion-mute-gate`/`daily-progress`/`dfy-voice`/`whale-memory`/`whale-town-viewer`；`plugins/cloudmusic/test/` 为上游 5 个+`listen`/`listen-route` |
| `docs/` | `OPTIONAL_ADDONS`（可选附件/功能边界）、`MODELS`、`SOURCES`、`EXTENDING`、`COMPANION_MUTE_GATE`、`PUBLISHING` |
| `licenses/` | 上游许可证与 `dependencies.json` 依赖清单（`verify:licenses` 维护/校验） |

## 3. 各插件配置（均经 `cordis.patch.yml` 注入通用默认，使用者在 profile 覆盖个人项）

### 3.1 cloudmusic（0.2.0）

| 键 | 默认 | 含义 |
|---|---|---|
| `listenChatCwd` | `''` | 留空：跟随 DSH 当前可用普通会话（不按目录限制，优先最近活跃）；填写：仅向规范化后路径相同的聊天工作区投递 |
| `listenAssistantName` | `'助手'` | 仅用于文案，不写死个人称呼 |
| `listenPinPath` | `''` | 陪听会话 pin 文件；留空用用户目录下 `.dsh-companion-suite/chat-pin.json`；环境变量 `DSH_COMPANION_PIN_PATH` 可覆盖 |
| `listenVoiceHost` / `listenVoicePort` | `127.0.0.1` / `17897` | 可选语音占用探测地址（`GET /voice-mute`）；不是 YuVoice 的 7801 端口，按实际语音桥接配置；探测不可用只安全跳过投递 |

### 3.2 dfy-voice（0.2.0）

| 键 | 默认 | 含义 |
|---|---|---|
| `serviceUrl` | `http://127.0.0.1:7801` | 外部 YuVoice Studio HTTP 地址（模型/引擎不内置） |
| `model` / `outDir` / `rootDir` / `autoStart` | `'yu01'` / `''` / `''` / `true` | 音色、输出目录、引擎根目录、是否尝试自动启动引擎 |
| `send.enabled` / `send.snowlumaConfig` / `send.defaultUserId` | `true` / `''` / `''` | `dfy_voice_send_qq` 经外部 SnowLuma/OneBot 发送；配置由使用者提供，不内置账号 |
| `autoSpeak.enabled` | `false` | 自动朗读开关（默认关；显式开启后才调外部 GPT-SoVITS 合成干声、外部 YuVoice 变声并在本机播放） |
| `autoSpeak.ttsUrl` / `maxChars` / `pythonExe` / `apiDir` / `ttsConfig` / `refAudio` / `promptText` / `muteProbeUrl` | 见 `cordis.patch.yml` | 外部 GPT-SoVITS 参数、参考音频、静音探测地址；参考音频/模型不随包 |

### 3.3 whale-memory（0.2.0）

| 键 | 默认 | 含义 |
|---|---|---|
| `pythonExe` | `'python'` | 外部 little-whale-memory 使用的 Python |
| `frameworkDir` / `stateDir` | `''` | 外部工程目录/状态目录；留空走外部工程默认位置 |
| `inject` / `top` / `maxChars` / `timeoutMs` | `true` / `5` / `400` / `8000` | 每轮按用户消息从识海召回少量旧事注入；超时/缺失时跳过，不编造 |
| `maxRememberPerDay` / `maxDiaryPerDay` | `8` / `3` | 每日写入上限 |
| `prompt` / `timeZone` | `true` / `'Asia/Shanghai'` | 工具使用提示与日期归属时区 |

### 3.4 whale-town-viewer（0.2.0）

| 键 | 默认 | 含义 |
|---|---|---|
| `viewerPort` | `8799` | 观景台前端/鉴权相关端口配置 |
| `blockId` | `'3,3'` | 观景台布局块位置（给宿主 UI 用） |
| `credentialsFile` / `viewerDir` / `pythonPath` / `agentCtlScript` | `''` | 外部鲸镇服务凭据/目录/Python/总开关控制脚本路径；留空时如实报 `ctl_missing` 等，不拖垮 DSH |

### 3.5 daily-progress（0.2.0）

| 键 | 默认 | 含义 |
|---|---|---|
| `enabled` | `true` | 是否启用只读注入 |
| `targetWorkspace` | `''` | 仅当规范化后的工作区路径等于此值才注入；留空 = 不注入任何工作区 |
| `cardPath` | `''` | 进度卡 Markdown 绝对路径；留空 = 不注入 |
| `maxChars` / `order` / `statusFile` | `1600` / `946` / `''` | 注入长度上限、提示段排序、可选状态文件（只读） |

## 4. 工具接口

- `cloudmusic_player`：`action` 枚举 `status/play/pause/toggle/next/prev/seek/volume/mute/lyrics/health/play_daily/set_mode/like/search/play_song/recommend/listen_on/listen_off/listen_status`；与路由共享同一 `PlayerService`。陪听 HTTP 路由 `GET/POST /api/cloudmusic-player/listen`（详情见 0.1.x 说明保留在历史版本/README）。
- `dfy_voice_status`、`dfy_voice_convert`、`dfy_voice_send_qq`、`dfy_pet_walk`：见 `plugins/dfy-voice/README.md` 与 `docs/OPTIONAL_ADDONS.md` §1–2。
- `whale_memory_recall`、`whale_memory_remember`、`whale_memory_diary`、`whale_memory_status`：见 `plugins/whale-memory/README.md`；后端是外部 little-whale-memory，套件只做宿主桥。
- 观景台 Host 路由：`/whale-town/api/...`（status/chat/agent status/start/stop），保持只读与 409 busy 互斥；见 `plugins/whale-town-viewer/README.md` 与 `lib/index.js`。
- `daily-progress` 无工具，只做每轮只读注入。

## 5. 扩展点核对：已验证 vs 仅预留

| 项 | 状态 | 说明 |
|---|---|---|
| 在 `plugins/cloudmusic/index.js` 的 `mountTool` 给 `execute` 增加 `action` 分支 | **已验证的模式** | 现有 `search/listen_on/...` 就这样接入并由 `node --test plugins/cloudmusic/test/*.test.mjs` 覆盖；新增 action 应同步改 `enum`/描述/`execute`/README/测试 |
| 通过 `ctx.inject(['tools'], mountTool)` 向 DSH 注册工具 | **已验证（当前宿主版本）** | 云音乐、dfy-voice、whale-memory 实际使用；若宿主无 `tools` 服务安全跳过/降级，不崩 |
| 通过 `ctx.inject(['connection'], mountRoutes)` 挂 HTTP 路由 | **已验证（云音乐上游沿用；观景台/dfy-voice 自研实现）** | 云音乐陪听路由 `GET/POST /listen`；观景台 `/whale-town/api/...`；框架路由由宿主鉴权 |
| 注入依赖/时钟/fetch 做单测 | **已验证（单测 fake）** | `discover`/`listen` 注入 `fetchImpl`/`cookieLoader`/`player`/clock；`dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress` 均以 fake 外部进程/HTTP/宿主测试 |
| 外部组件可替换配置 | **已验证（配置层）** | `serviceUrl`/`ttsUrl`/`send.snowlumaConfig`/`pythonExe`/`frameworkDir`/`stateDir`/`credentialsFile`/`agentCtlScript` 等均可配置；外部组件本身不随包、未逐一做跨环境兼容保证 |
| 自定义事件总线/对外订阅 API | **仅预留/未实现** | 目前没有对外事件 API；不要依赖未公开内部结构，想集成请在 `ListenService` 增加注入回调并自行测试 |
| 让套件自动安装/启用 coopanion、模型、YuVoice、little-whale-memory、鲸镇服务 | **明确不做** | 可选附件由使用者自行配置；套件不写它们的配置、不下载模型、不复制代码；静音补丁脚本也默认只检查、不自动改 profile |
| `dsh-companion-suite-dialogue` 后端扩展 | **未作为扩展面验证** | 后端空壳；对话逻辑在 `lib/client.js`，依赖 DSH Web 客户端模块协议，升级 DSH 后需回归验证 |
| 第三方插件复用 `companion-suite-*` id 或工具名 | **不支持/冲突** | 全局只注册一套；重名由 DSH/doctor 检测提示 |
| 静音闸门脚本支持任意 coopanion 版本 | **仅支持带定制 `desktop/voice/asr.cjs` 的副本** | 官方 npm 版/锚点不符报告 `unsupported`/`incompatible` 且不写文件；详见 `docs/COMPANION_MUTE_GATE.md` |
| 桌面端原生/Electron 主进程扩展 | **不涉及** | 本套件是 DSH 插件；静音闸门补丁是一个显式 opt-in、可回滚的文件修改脚本，不是自动行为 |

## 6. 最小加工具示例

```js
// 在已有的 mountTool(scope) 中，把下面逻辑接进 cloudmusic_player 的 execute 分支：
// if (action === 'greet') return { text: `你好，${String(args?.name ?? '朋友')}` }

// 或者作为最小独立示例（仅演示 tools.register 的已见形态，
// 独立插件的 package.json/dsh 清单与加载方式按 DSH 官方文档补齐）：
export const name = 'my-greet-tool'
export const inject = ['tools']

export function apply(ctx) {
  ctx.tools.register({
    name: 'my_greet', // 不要叫 cloudmusic_player / dfy_voice_* / whale_memory_*，避免冲突
    description: '向指定名字打一个招呼（示例工具）。',
    parameters: {
      type: 'object',
      properties: { name: { type: 'string', description: '要打招呼的名字' } },
      required: ['name'],
      additionalProperties: false,
    },
    async execute(args) {
      const name = String(args?.name ?? '').trim()
      if (!name) return { text: '调用失败：name 不能为空' }
      return { text: `你好，${name}！` }
    },
  })
}
```

要点：
1. 工具名全局唯一；不要抢已注册的工具名或路由。
2. `execute` 内自己 `try/catch`，失败返回明确错误；不要假称成功。
3. 依赖服务用 `ctx.inject([...], fn)` 或在调用时获取并处理不存在；缺服务要安全降级。
4. 涉及外部进程/网络/Cookie/账号：超时、未登录、空结果都是正常分支，写测试；配置由使用者提供，不写死个人值。
5. `enum`/描述/文档/测试保持一致。
6. 新增插件记得在 `cordis.patch.yml` 声明、在 `scripts/verify-pack.mjs` 要求文件、在 `test/` 写测试并在 `README/CHANGELOG/THIRD_PARTY_NOTICES/SOURCES` 更新。

## 7. 陪听状态机要点（维护者）

- 开关 `enable/disable/status`：仅内存，`stop()` 清定时器并关闭；默认开启（`defaultEnabled = options.defaultEnabled !== false`，`status().defaultEnabled` 如实反映）。`disable()`（`listen_off` 或按钮 POST `{enabled:false}`）只是临时关闭；重载/重启后的新实例恢复默认开启。`enable()` 幂等。
- 首次 tick 只记录基线 `lastSeen`，不投递；候选变化后 `pending` 计时；连续满足 `playing`、同一 `songId`、间隔 ≥ `settleMs`（默认 1000ms）、有真实 `title` 才进投递。同曲暂停恢复/拖进度/音量变化不触发。
- 冷却 `cooldownMs` 内不补发旧歌；助手自己的换歌调用前后做 suppression（`selfTtlMs`），避免自触发死循环。
- 投递前：`#petVisible`（coopanion 运行中/可见/未挂起）→ 可选语音占用探测（必须明确 `muted:false`）→ `#eligible` 会话（排除 subagent/side/deleted/archived/hidden；可选 `chatCwd` 规范化过滤）→ 选最近活跃或 pin → `resolveAgent` 成功 → 投递前最终复核 → `followup`。任一步跳过只记 `lastSkip`，不排队不补发。
- 事件文本只含真实歌名/歌手/进度等来自真实状态的数据，并提示助手不要编歌词、不要操作播放器。

## 8. 测试与开发命令

```bash
pnpm install            # Node.js >= 22.19；若 PATH 没有 node，用 DSH 自带 Electron (ELECTRON_RUN_AS_NODE=1)
pnpm test               # 根测试：node --test test/*.test.mjs（含新插件与静音补丁）
pnpm run test:upstream  # plugins/cloudmusic/test/*.test.mjs（上游 5 + listen/listen-route）
pnpm run verify:licenses
pnpm run verify:pack    # 需先 pnpm pack
pnpm run doctor -- --profile <名字>   # 可选只读诊断
node scripts/coopanion-mute-gate.mjs --dry-run --package <带定制语音层的 coopanion 目录>   # 只检查
pnpm pack               # 产出 dsh-companion-suite-0.2.0.tgz（0.2.0 发布前）
```

以实际 `package.json` 的 scripts 为准；完整发布流程见 `docs/PUBLISHING.md`。
