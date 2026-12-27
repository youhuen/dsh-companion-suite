# 变更记录 · dsh-companion-suite

本项目遵循语义化版本；日期为本地候选整理日期。当前 **0.1.0 为待发布候选**：公开 GitHub 仓库 https://github.com/youhuen/dsh-companion-suite 已建，尚未把本地代码推上去；尚未上 npm，npm 待发布。

## [0.1.0] — 2026-12-27（本地候选，待发布）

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
- 已在本地单测与隔离的 DSH `0.3.0-rc.5` 新 profile（独立 `DSH_HOME`，用本地 tarball 实装）验证；公开仓库已由伙伴授权创建于 `youhuen/dsh-companion-suite`，但本地代码待推送；npm 发布与 awesome PR 仍**待伙伴本人登录/授权**，未发布。
- 隔离全新 profile 安装后，组合树中旧 id 不存在会输出“patch: entry not found”的警告（本套件清单对旧 id 的压制在干净环境仍是预期提示，不影响启动）；真实 DSH 启动后两个客户端模块均被宿主列出，云音乐 `/api/cloudmusic-player/state` 与 `/health` 路由返回 200。真实网易云桌面端只做了只读状态/健康探测；点歌、推荐、陪听的联网写入路径未在本次以真实账号操作验证，由离线注入测试覆盖。
- 网易云真实联网行为依赖客户端版本与登录态，自动化测试全部离线注入假数据；客户端未开/未登录时如实报错。
