# 架构与扩展指南 / Extending

本文说明 `dsh-companion-suite@0.1.1` 的实际结构、哪些接口已在本次施工中验证、哪些只是保留位置/未验证的设想，并给出最小“加一个工具”的示例。

## 1. 总览

```text
DSH 宿主（DeepSeek Harness Web / 插件管理器 / cron? 不涉及）
│  读取本套件 package.json 的 dsh.bundle.patch → cordis.patch.yml
├─ companion-suite-cloudmusic  (plugins/cloudmusic/index.js, NS = cloudmusic)
│   ├─ PlayerService（上游 MIT 底座）：本机网易云控制、Cookie、歌词、每日推荐、播放事件
│   ├─ DiscoveryService（新增 lib/discover.mjs）：search / play_song / recommend
│   ├─ ListenService（新增 lib/listen.mjs）：陪听稳定判定、过滤、投递（默认开启）
│   ├─ 陪听开关路由（新增 lib/listen-route.mjs）：GET/POST /api/cloudmusic-player/listen
│   ├─ DSH 工具 cloudmusic_player（唯一注册，action 分发）
│   ├─ DSH 路由（上游，供播放控制面板；0.1.1 新增 /listen 供陪听按钮）
│   └─ 可选运行时服务：coopanion（桌宠可见性）、sessionController（可用会话）、语音占用探测 HTTP
└─ companion-suite-dialogue  (plugins/dialogue)
    ├─ lib/index.js：后端占位入口（name 导出）
    └─ lib/client.js：DSH Web 客户端模块（dsh.client.platform=web，注入 @deepseek-ai/dsh-client-modules）
        侧栏对话气泡面板、会话切换重绑、失败草稿保留重发、文字/图片/语音入口
```

锁定依赖 `@takboo/dsh-coopanion@0.4.27` 由 npm 安装到依赖树；本套件**不**自动把它注册进 DSH 配置，桌宠需使用者另行启用（见 `OPTIONAL_ADDONS.md`）。`@takboo/dsh-coopanion` 的源码/美术不复制进本仓库。

## 2. 目录

| 路径 | 作用 |
|---|---|
| `cordis.patch.yml` | DSH 套件补丁清单：停用旧 `cloudmusic-player` / `dialogue-viewer` id（安全兜底），`insert` 注册 `companion-suite-cloudmusic`、`companion-suite-dialogue`，并给前者默认配置 |
| `plugins/cloudmusic/index.js` | 云音乐插件入口：导出 `name`、`inject`、`apply(ctx, config)`；挂路由、注册工具、创建服务 |
| `plugins/cloudmusic/lib/player.mjs` | 上游播放器助手（CDP/进程/音量/歌词等） |
| `plugins/cloudmusic/lib/discover.mjs` | 只读发现、点歌确认逻辑 |
| `plugins/cloudmusic/lib/listen.mjs` | 陪听状态机（纯函数判定 + 可注入依赖，便于测试） |
| `plugins/cloudmusic/lib/listen-route.mjs` | 陪听开关路由处理：`GET/POST /listen` 读写同一个 `ListenService`（0.1.1 新增，零第三方依赖） |
| `plugins/dialogue/lib/index.js` | 对话后端占位，前端在 `client.js` |
| `bin/doctor.mjs` | 只读诊断旧插件残留/配置/依赖，不删数据 |
| `scripts/` | 许可证收集/校验、打包卫生校验、上游准备等维护脚本（非运行时） |
| `test/` | 根测试：`dialogue`/`discover`/`listen`/`doctor`；`plugins/cloudmusic/test/` 为云音乐（上游 5 个 + 新增 listen / listen-route 测试） |

## 3. 云音乐插件配置（经 `cordis.patch.yml` 注入）

| 键 | 默认 | 含义 |
|---|---|---|
| `listenChatCwd` | `''` | 留空：跟随 DSH 当前可用普通会话（不按目录限制，优先最近活跃）；填写：仅向规范化后路径相同的聊天工作区投递 |
| `listenAssistantName` | `'助手'` | 仅用于文案，不再写死个人称呼 |
| `listenPinPath` | `''` | 陪听会话 pin 文件；留空用用户目录下 `.dsh-companion-suite/chat-pin.json`；环境变量 `DSH_COMPANION_PIN_PATH` 可覆盖 |
| `listenVoiceHost` / `listenVoicePort` | `127.0.0.1` / `17897` | 可选语音占用探测地址（`GET /voice-mute`）；不是 YuVoice 的 7801 端口，按你的语音桥接实际配置；探测不可用只会安全跳过陪听投递 |

其他上游配置（如音量作用域等）由上游 `index.js` 读取；以 `cordis.patch.yml` 为准。不要把个人 QQ 号、热词、聊天目录写进代码；需要固定聊天工作区时写 `listenChatCwd`。

## 4. 工具接口（已实现且被测试覆盖）

唯一工具名 `cloudmusic_player`，`action` 枚举：
`status/play/pause/toggle/next/prev/seek/volume/mute/lyrics/health/play_daily/set_mode/like/search/play_song/recommend/listen_on/listen_off/listen_status`。

返回文本以工具 `execute()` 的 `{ text }` 形式；只读/失败语义见 README 与 `docs/OPTIONAL_ADDONS.md` §4。`cloudmusic_player` 与路由共享同一 `PlayerService`，不存在两份播放实现。

与陪听按钮相关的 HTTP 路由（0.1.1 新增，`lib/listen-route.mjs`）：`GET /api/cloudmusic-player/listen` 读 `{ ok, enabled, listening, defaultEnabled }`；`POST /api/cloudmusic-player/listen` 要求 JSON body `{ enabled: boolean }`（`true` 调 `enable()`、`false` 调 `disable()`，返回同形载荷）；坏 body/非布尔返回 400 `{ ok:false, error:'bad-body' }` 且不碰开关；未知方法 405。DSH 右下角悬浮播放器展开态的「陪听 · 开/关」按钮就调这两个方法，与工具 `listen_on`/`listen_off`/`listen_status` 共享同一个 `ListenService`。

## 5. 扩展点核对：已验证 vs 仅预留

| 项 | 状态 | 说明 |
|---|---|---|
| 在 `plugins/cloudmusic/index.js` 的 `mountTool` 里给 `execute` 增加一个 `action` 分支 | **已验证的模式** | 现有 `search/listen_on/...` 就是这样接入并由 `node --test plugins/cloudmusic/test/*.test.mjs` 覆盖；新增 action 应同步改 `enum`、`description`、`execute`、README 与测试 |
| 通过 `ctx.inject(['tools'], mountTool)` 向 DSH 注册工具 | **已验证（当前宿主版本）** | 套件代码实际使用；若宿主无 `tools` 服务会记录日志并跳过，不崩 |
| `ctx.inject(['connection'], mountRoutes)` 挂 HTTP 路由 | **上游已验证，套件沿用** | 路由主要服务播放面板；0.1.1 在同一路由表新增 `GET/POST /listen` 给陪听按钮；新增 action 不必新增路由 |
| `lib/discover.mjs` 注入 `fetchImpl`/`cookieLoader`/`player`/`daily` 做替换或测试 | **已验证（单测注入 fake）** | 真实联网行为依赖网易云接口与登录状态，测试不假装真联网成功 |
| `lib/listen.mjs` 依赖注入（状态、会话、桌宠、语音探测、时钟）与 `defaultEnabled` 选项 | **已验证（单测 fake）** | 生产由 `index.js` 装配；默认 `defaultEnabled:true`，构造末尾自动 `enable()`；传 `false` 保留旧的默认关行为；`listen.stop()` 清理定时器并关闭内存开关 |
| 自定义监听钩子/事件总线供第三方插件订阅 | **仅预留/未实现** | 当前没有对外事件 API；不要依赖未公开内部结构。想集成请在 `ListenService` 增加注入回调并自行测试，或提 feature request |
| 让套件自动安装/启用 coopanion、语音模型或 YuVoice | **明确不做** | 可选附件由使用者自行配置；本套件不写它们的配置、不下载模型 |
| `dsh-companion-suite-dialogue` 的 `lib/index.js` 后端扩展 | **未作为扩展面验证** | 仅空壳导出；对话逻辑在 `lib/client.js`，依赖 DSH Web 客户端模块协议，升级 DSH 后需回归验证 |
| 独立第三方插件复用 `companion-suite-*` id 或 `cloudmusic_player` 名 | **不支持/冲突** | 全局只注册一套；重名由 DSH/doctor 检测提示 |
| 桌面端原生/Electron 主进程扩展 | **不涉及** | 本套件是 DSH 插件，不包含 Electron 主进程补丁、托盘或系统级安装器 |

## 6. 最小加工具示例

下面示例展示**已验证的注册形态**（`ctx.inject(['tools'], …)` + `scope.tools.register({ name, description, parameters, execute })`），返回 `{ text }`。可把它加进 `plugins/cloudmusic/index.js` 的 `mountTool`（推荐扩展方式），或参考它写你自己的 DSH 插件文件。

```js
// 在已有的 mountTool(scope) 中，把下面逻辑接进 cloudmusic_player 的 execute 分支：
// if (action === 'greet') return { text: `你好，${String(args?.name ?? '朋友')}` }

// 或者作为最小独立示例（仅演示 tools.register 的已见形态；
// 独立插件的 package.json/dsh 清单与加载方式请按 DSH 官方文档补齐，本套件未把这段作为独立发布包验证）：
export const name = 'my-greet-tool'
export const inject = ['tools']

export function apply(ctx) {
  ctx.tools.register({
    name: 'my_greet', // 不要叫 cloudmusic_player，避免与套件冲突
    description: '向指定名字打一个招呼（示例工具）。',
    parameters: {
      type: 'object',
      properties: {
        name: { type: 'string', description: '要打招呼的名字' },
      },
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
1. 工具名全局唯一；不要抢 `cloudmusic_player` 或上游其他工具名。
2. `execute` 内自己 `try/catch`，失败返回明确 `{ text: '调用失败：…' }`；不要假称成功。
3. 需要异步依赖时用 `ctx.inject(['connection'], fn)` 或把服务获取放在调用时并处理不存在；缺服务要安全降级。
4. 涉及外部进程、网络、Cookie：超时、限流、未登录、空结果都是正常分支，写测试。
5. 参数 `enum`、文档、工具描述、测试四处保持一致。

## 7. 陪听状态机要点（维护者）

- 开关 `enable/disable/status`：仅内存，`stop()` 清定时器并关闭；**默认开启**（0.1.1 起：`defaultEnabled = options.defaultEnabled !== false`，构造末尾 `if (this.defaultEnabled) this.enable()`；`status().defaultEnabled` 如实反映构造选项）。`disable()`（工具 `listen_off` 或按钮 POST `{enabled:false}`）只是临时关闭；重载/重启后的新实例恢复默认开启。`enable()` 幂等。
- 首次 tick 只记录基线 `lastSeen = { songId, title }`，不投递。
- 候选变化后 `pending` 计时；连续满足 `playing`、同一 `songId`、间隔 ≥ `settleMs`（默认 1000ms）、有真实 `title` 才进入投递。同曲暂停恢复/拖进度/音量变化不触发。
- 冷却 `cooldownMs` 内不补发旧歌；助手自己的 `next/prev/play_song/play_daily` 在调用前后做 suppression（`selfTtlMs`），避免自触发死循环。
- 投递前：`#petVisible`（coopanion 运行中/可见/未挂起）→ 可选语音占用探测（必须明确 `muted:false`）→ `#eligible` 会话（排除 subagent/side/deleted/archived/hidden；可选 `chatCwd` 路径规范化过滤）→ 选最近活跃或 pin → `resolveAgent` 成功 → 投递前最终复核 `enabled`、曲目仍一致且 `playing`、未被 suppress → `followup`。任一步跳过只记 `lastSkip`，**不排队不补发**。
- 事件文本包含真实歌名/歌手/进度/songId/时间，并提示助手不要编歌词、不要操作播放器。任何字段来自真实 `elog`/播放状态，不虚构。

## 8. 测试与开发命令

```bash
pnpm install            # Node.js >= 22.19，pnpm；生成工作区链接
pnpm test               # 根测试（node --test test/*.test.mjs）
pnpm run test:upstream  # plugins/cloudmusic/test/*.test.mjs（上游 5 + listen/listen-route 新增）
pnpm run verify:licenses
pnpm pack               # 产出 dsh-companion-suite-0.1.1.tgz
```

以实际 `package.json` 的 scripts 为准。
