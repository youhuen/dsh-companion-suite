# 云音乐模块 · plugins/cloudmusic

本目录是 `dsh-companion-suite` 内置的**唯一一套** `cloudmusic_player` 工具实现，来自 **jx70** 的 MIT 项目 `dsh-cloudmusic-player@0.6.2`，并在其上加入我们自己的搜歌/点歌/推荐/陪听改动。它不是独立发布的 npm 包；随套件一起安装、升级、卸载。

- 原作者/底座：**jx70**（`dsh-cloudmusic-player@0.6.2`，MIT；原许可全文见本目录 `LICENSE`）。
- 我们的新增/修改：同样以 **AGPL-3.0-or-later** 发布，原版权声明不变；逐文件对照见套件根目录 [`docs/SOURCES.md`](../../docs/SOURCES.md)。
- 上游历史变更见 [`CHANGELOG.upstream.md`](./CHANGELOG.upstream.md)；本套件版本变更见 [`CHANGELOG.md`](./CHANGELOG.md)。

## 能做什么

| action | 说明 | 是否改播放 |
|---|---|---|
| `status` / `health` / `lyrics` | 当前状态、健康检查、带时间轴歌词（只读） | 否 |
| `play` / `pause` / `toggle` / `next` / `prev` / `seek` / `volume` / `mute` / `set_mode` / `like` / `play_daily` | 上游播放器控制 | 是（按 action） |
| `search` | 公开只读搜歌，返回真实候选与 `songId`；不需登录 | 否 |
| `play_song` | 按 `query`/`query+artist` 明确匹配点播，或选最近候选的 `index`/`songId`；同名歧义返回 `needs-confirmation`，确认前不播 | 是 |
| `recommend` | 只读推荐 3–5 首（`daily`/`liked`/`similar`/氛围 `mood`），如实标注来源/降级；不播放、不改队列、不收藏 | 否 |
| `listen_on` / `listen_off` / `listen_status` | 陪听换歌事件开关与状态；默认开、仅本次运行有效（`listen_off` 临时关闭，重启/重载恢复默认开）；悬浮播放器展开态有「陪听 · 开/关」小胶囊按钮，走 `GET/POST /api/cloudmusic-player/listen` | 否（只读播放日志） |

## 安全与降级口径

- **客户端未开/未登录**：`search` 仍可只读公开搜索；`play_song`、需要登录的 `recommend` 来源如实返回 `ok:false`（如 `needs-login`/`play-no-client`），不假称成功。
- **点播复核**：投递指令成功不等于已切歌；等待日志认领目标 `songId` 并读实时状态，只有确认是目标曲才 `ok:true`，否则 `play-unconfirmed`。
- **同名歧义**：返回候选让人选，不猜着放；失败的新搜索会作废旧候选，避免“放第几首”落到上一次列表。
- **陪听**：首次只建基线；同曲暂停恢复/拖进度/调音量/重复日志不触发；连续切歌冷却内只记跳过、不补发；自己的 `play_song`/`next`/`prev`/`play_daily` 做自触发抑制；桌宠离线、语音占用、目标会话不可用、投递前曲目又变了都跳过并记录原因，不编造事件。0.2.2 起新歌稳定判定更稳：起播前或切歌短暂非播放状态只要在 `maxWaitMs`（默认 3500ms）窗口内恢复，就不算放弃；投递要求从**恢复播放的时刻**起连续播放满 `settleMs`（默认 1000ms），避免预告后瞬间暂停把这首歌永久吞掉；若窗口到期仍未起播才记一次 `skippedNotPlaying` 并放弃，之后同曲恢复不补发。
- **陪听开关**：默认开启（构造即 `enable()`）；`listen_off` / 面板按钮只是临时关闭，重载或重启后新实例仍默认开；要默认关给 `ListenService` 传 `defaultEnabled: false`。面板按钮只用 `GET /listen` 读状态、`POST /listen { enabled }` 切换，不改播放队列。
- **0.3.4 陪听提示**：换歌事件只带真实播放进度与歌名/歌手，但事件文字会明确要求助手每首歌先用 `web_search` / `web_fetch` 查歌曲、歌手、歌词或背景，并看网友评论/热评/评价，再结合自己的立场与感受多聊几句，不只报歌名进度；查不到资料或评论就如实说明，不得编造。
- 工具说明里明确：不能只靠嘴说已播放/已切歌；本模块只操作本机网易云客户端，不提供其他点歌平台。

## 配置（套件 `cordis.patch.yml` 的 `companion-suite-cloudmusic.config`）

| 键 | 默认 | 说明 |
|---|---|---|
| `listenChatCwd` | `''` | 空=跟随 DSH 当前可用普通会话；填写=只投递到该聊天工作区 |
| `listenAssistantName` | `'助手'` | 仅事件文案里的称呼 |
| `listenPinPath` | `''` | 可选会话 pin 文件；空=用户目录 `.dsh-companion-suite/chat-pin.json`（可由 `DSH_COMPANION_PIN_PATH` 覆盖） |
| `listenVoiceHost` / `listenVoicePort` | `127.0.0.1` / `17897` | 可选语音占用探测 `GET /voice-mute`；连不上按拿不准安全跳过 |

其它上游配置项以 `index.js` 的配置 schema 为准。

## 测试

```powershell
# 在套件根目录
pnpm run test:upstream                  # 本目录全部测试：上游原有 5 个文件 + 新增 listen/listen-route 测试
node --test plugins/cloudmusic/test/*.test.mjs
```

本目录测试全部离线注入 fake 网易云数据/假播放器，不连真实客户端、不发真实请求、不写真实会话。测试数量随改动变化，以实际运行输出为准（0.1.2 发布时为 165 项全过）。

## 来源与限制

- 上游作者：jx70；上游包名 `dsh-cloudmusic-player@0.6.2`（MIT）。完整仓库地址与来源以套件根目录 `docs/SOURCES.md`、`licenses/dsh-cloudmusic-player-MIT.txt` 为准。
- 不包含 `dsh-coopanion` 源码或任何受限美术；不包含账号、Cookie、个人路径。
- `icon.svg` 与 `docs/subtitle-clean.png`、`docs/theme-compare.png` 为上游 MIT 资源；其它图片一律不随包。
