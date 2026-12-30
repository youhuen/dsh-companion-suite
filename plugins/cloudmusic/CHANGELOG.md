# 本目录变更记录（套件内云音乐模块）

> 底座：`dsh-cloudmusic-player@0.6.2`（jx70，MIT）。上游历史见 `CHANGELOG.upstream.md`；原 MIT 许可见 `LICENSE`。以下是套件 0.1.0 起相对该上游底座的差异。

## [0.1.2] — 2026-12-30（已发布，随 dsh-companion-suite 0.1.2；npm registry 发布时间 `2026-12-30T12:24:03.604Z`）

- 仅同步版本号：`package.json` 版本 `0.1.1` → `0.1.2`；本模块功能代码、行为、测试与依赖不变（与 0.1.1 相同）。
- 套件 0.1.2 已在 DSH `0.4.0-rc.2` 完成隔离兼容验收，并从公共 npm 在全新独立 `DSH_HOME` 的干净 profile 实装、doctor、真实启动、客户端模块与只读路由验收通过；详见套件根 `CHANGELOG.md` 与 `docs/PUBLISHING.md` §4.4。发布用临时 token 已删除并失效。

## [0.1.1] — 2026-12-28（已发布，随 dsh-companion-suite 0.1.1 发布；npm registry 发布时间 `2026-12-28T11:45:07.835Z`）

### 新增
- `lib/listen-route.mjs`（**新增**，零第三方依赖）：`handleListenRequest(request, { listen, jsonResponse })`；`GET` 读 `status()` 只返回 `{ ok, enabled, listening, defaultEnabled }`；`POST` 要求 body `{ enabled: boolean }`，true 走 `enable()`、false 走 `disable()`；坏 body/非布尔 400 `bad-body` 不碰开关；未知方法 405 `method-not-allowed`；异常交给 `index.js` 的 guard 统一处理。
- `test/listen-route.test.mjs`（**新增**）：9 项离线用例覆盖 GET/POST、开关变化、坏 body、未知方法、status 抛错。
- `client.js`：DSH 右下角悬浮播放器**展开态**底行新增「陪听 · 开/关」小胶囊按钮（在「今日推荐」旁）——开着是实心强调色、关着是灰色描边；点击后等 POST `/listen` 结果再落状态，在途时不会被旧轮询拽回，失败提示「陪听开关没切成功，再点一下试试」；陪听状态跟播放器状态同拍轮询（可见约 2 秒一次、页面隐藏时跳过，切回可见立即补拉）。按钮只切开关，不影响播放/队列。中英文文案与样式同步。

### 修改
- `lib/listen.mjs`：构造选项 `defaultEnabled`（默认 true，非 false 即开）；构造末尾 `if (this.defaultEnabled) this.enable()`；`status().defaultEnabled` 改为如实反映构造选项；`enable()` 文案改为「默认开启；listen_off 可临时关闭」；`defaultEnabled: false` 保持 0.1.0 的默认关行为。
- `index.js`：import `handleListenRequest`；ROUTES 新增 `listen: \`${NS}/listen\``；路由表新增 `GET/POST /listen` 条目（经 guard 包装）；陪听配置注释、工具说明与 `listen_on`/`listen_off`/`listen_status` 返回文案改为默认开启口径。
- `test/listen.test.mjs`：harness 透传 `defaultEnabled`；默认行为用例改为「默认开启：构造即 enable、150ms 定时器、首次 tick 只建基线不冒泡、enable 幂等、disable/stop 清理」；新增 `defaultEnabled: false` 兼容用例。
- `package.json`：版本 `0.1.0` → `0.1.1`。
- 根目录：`package.json` 版本 `0.1.1`；`test/listen.test.mjs` 补默认开启与 `defaultEnabled: false` 兼容用例；`scripts/verify-pack.mjs` 版本检查同步 0.1.1 并把 `lib/listen-route.mjs`、`test/listen-route.test.mjs` 纳入必需文件清单。

### 测试
- 离线：本目录 165 项全过，套件根目录 34 项全过（便携 Node 24.22.3 `--test`）。
- 桌面版 DSH 真实环境：悬浮播放器展开态显示「陪听 · 开/关」按钮；点按钮→工具 `listen_status` 变「已关闭」，再点→「已开启」；工具 `listen_off`/`listen_on` → 按钮 2 秒内跟着变。

## [0.1.0] — 2026-12-27（随 dsh-companion-suite 0.1.0 发布）

### 我们的新增
- `lib/discover.mjs`：`DiscoveryService` 实现 `search`（公开只读）、`play_song`（明确匹配/候选确认后点播并复核）、`recommend`（只读真实候选；来源/降级如实标注；不改队列/不播放/不收藏）。
- `lib/listen.mjs`：`ListenService` 陪听换歌事件状态机（默认关、仅内存；基线、稳定播放、去重、冷却不补发、自操作抑制、桌宠/语音/会话检查、投递前复核）。
- `test/listen.test.mjs`：陪听离线单测（来自伙伴先前的本地改版，本套件继续保留并运行）。

### 我们的修改
- `index.js`：引入 `DiscoveryService`/`ListenService`；新增 `listenChatCwd`/`listenAssistantName`/`listenPinPath`/`listenVoiceHost`/`listenVoicePort` 配置（默认值去个人化）；扩展 `cloudmusic_player` 的 action、参数与说明（`search`/`play_song`/`recommend`/`listen_on`/`listen_off`/`listen_status`）。
- `lib/player.mjs`：新增 `self-action`/`self-action-result` 事件发射（`play_daily`、`next`/`prev`、`play_song`），新增 `playSong(song)` 与 `#playSong()` 原生点播/日志认领/实时状态复核。
- `client.js`：仅将客户端入口 id 改为 `dsh-companion-suite-cloudmusic`。
- `package.json`：套件内版本/名称/许可声明（我们的部分 AGPL-3.0-or-later，原 MIT 保留）。上游原始 `package.json` 留档为 `package.upstream.json`；上游 `CHANGELOG.md` 留档为 `CHANGELOG.upstream.md`。
- 未保留上游个人开发用的 `scripts/`（CDP 验收/快捷方式/同步 GitHub 脚本）、上游根 `README.md` 与本目录 `cordis.patch.yml`；本目录 `README.md` 为套件重写，注册由套件根 `cordis.patch.yml` 统一完成。

### 原样保留（MIT）
- `lib/backend.mjs`、`lib/cache.mjs`、`lib/cdp.mjs`、`lib/cookies.mjs`、`lib/daily.mjs`、`lib/elog.mjs`、`lib/helper.ps1`、`lib/like.mjs`、`lib/lyrics.mjs`、`lib/transport.mjs`、`locale/*`、`docs/*`、`icon.svg`、上游原有测试 `daily/elog/like/lyrics/transport.test.mjs` 与 `LICENSE`；除上面列出的文件外与真上游 0.6.2 哈希一致。
