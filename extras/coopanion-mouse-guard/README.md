# 防误触鼠标盾牌 · @takboo/dsh-coopanion 可选附件（个人定制副本）

给全屏游戏时容易误触桌宠的桌面，加一个悬浮窗里的开关：快捷栏最后一个**盾牌按钮**。

- 关（默认）：桌宠和普通快捷栏照旧响应鼠标，并额外多一个盾牌按钮供开启。
- 开：桌宠和其他快捷图标都不再拦截鼠标，只保留**一个蓝色盾牌圆钮**可点；点盾牌即可关闭恢复。
- 状态写入 Electron `userData/mouse-guard.json`（Windows 默认 `%APPDATA%\DeepSeek Whale\mouse-guard.json`，`{"enabled":true/false}`），桌宠重启后保留；默认关闭。
- 开启后全屏游戏下的桌宠不会接受点击/拖动/右键/捏等；工具 `pet_say` 气泡仍可显示（透明窗口不接收鼠标不等于不绘制）。语音输入/自动朗读等主进程功能不变。

> 这个附件**不在 npm `dsh-companion-suite` tarball 里**，也不会自动安装。它只作为 GitHub Release 的独立可选附件或仓库 `extras/` 目录提供。

## 来源、署名与边界

- 上游项目：`@takboo/dsh-coopanion@0.4.27`（AGPL-3.0；官方包未修改）。本附件修改其 5 个文件：`desktop/main.cjs`、`desktop/preload.cjs`、`web/pet.js`、`web/locale.js`、`web/style.css`，改动由 dsh-companion-suite contributors 添加，同样按 AGPL-3.0-or-later。
- **仅适用于带本地语音定制层的 0.4.27 副本**。`manifest.json` 的 `baseline` 哈希来自本机修改前的定制副本；从 npm 直接安装的官方 `@takboo/dsh-coopanion@0.4.27` 或其它版本会因哈希/版本不匹配被 `apply.mjs` 拒绝，一个文件都不会动。
- 不包含模型、音色、账号或其它个人数据；不修改 DSH profile、鲸鱼贴图或记忆。无图像素材。

## 内容

- `apply.mjs`：检查 / 应用 / 回滚脚本，`--check` 默认只读；`--apply` 先核对全部基线哈希、备份到 `<包>\.dsh-coopanion-mouse-guard-backup\`，再写入；`--revert` 从备份还原并删除备份目录。
- `payload/`：修改后的 5 个文件。
- `manifest.json`：每个文件的 `baseline` 与 `patched` SHA-256。

## 用法

```powershell
$pkg = 'C:\Users\<你>\.dsh\profiles\desktop\node_modules\@takboo\dsh-coopanion'
node apply.mjs --package $pkg --check
node apply.mjs --package $pkg --apply
# 应用或回滚后重启桌宠：让 DSH 重新拉起桌宠（不要在自己单独启动 Electron，否则插件桥接会断）
node apply.mjs --package $pkg --revert
```

## 验证记录（2026-12-31）

- 已在本机 desktop 定制副本应用；重启桌宠后 5 个文件的哈希与 `patched` 一致。
- 把 `mouse-guard.json` 设为 `true` 并重启桌宠：截图显示只剩蓝色盾牌圆钮，其余快捷栏图标全部隐藏；恢复 `false` 并重启后回到普通显示。
- 防误触开启/关闭按钮逻辑（`runQuickAction('guard')`、`mouse-guard` IPC、`hit` 守卫矩形、`pointerdown/move` 放行）已实现；真实鼠标点击时因桌面鼠标被同时移动，自动化点击未能独立完成双向点击验证，请以实际使用为准；`--revert` 可随时还原。
