# 本目录变更记录（套件内云音乐模块）

> 底座：`dsh-cloudmusic-player@0.6.2`（jx70，MIT）。上游历史见 `CHANGELOG.upstream.md`；原 MIT 许可见 `LICENSE`。以下是套件 0.1.0 候选相对该上游底座的差异。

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
