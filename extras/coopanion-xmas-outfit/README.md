# 圣诞装 · @takboo/dsh-coopanion 可选附件

给 `@takboo/dsh-coopanion@0.4.27` 的鲸鱼形象加回原版 `Coopanion v0.2.31` 新增的 **圣诞装** 与 **圣诞装·红鼻子** 两套服装（共 129 个贴图/缩略图文件，并更新 `model.json`、`figure.json`、`figure.js` 三个核心文件）。

> 这个附件**不在 npm `dsh-companion-suite` 的 tarball 里**，也不随套件自动安装。它是单独的 GitHub Release 附件，只给本机自用；鲸鱼贴图不按 AGPL 授权，权利说明见下。

## 详细来源与署名

- 上游项目：[Pal-AI-Lab/Coopanion](https://github.com/Pal-AI-Lab/Coopanion)
- 采用的版本：tag [`v0.2.31`](https://github.com/Pal-AI-Lab/Coopanion/releases/tag/v0.2.31)，commit `69cf192e01925ef830343c55ac7a77dcc3aee13b`
- 取材路径：`packages/cortico-world-desktop-pet/web/whale/`
- 上游原始通知：本目录的 [`THIRD_PARTY_NOTICES.upstream.md`](./THIRD_PARTY_NOTICES.upstream.md) 与 [`LICENSE.upstream.txt`](./LICENSE.upstream.txt) 原样取自该 commit；[`UPSTREAM_SOURCE.txt`](./UPSTREAM_SOURCE.txt) 记录下载地址、tag 与 commit。
- 这一步我们只是把原版 v0.2.31 已经做好的圣诞装资源原样移植到 DSH 桌宠的鲸鱼包里，**没有自己绘制这些贴图，也不声称是原创**；我们只写了安装/备份/回滚脚本 `apply.mjs`，并做了适配核对。
- 鲸鱼贴图与形象的许可（摘自上游第三方声明）：
  - 贴图由 ChatGPT（OpenAI 图像模型）按参考图生成后拆件；角色原设为「溟月」（上善无形），DeepSeek 女仆装二创参考 ZipZipPipe。围裙上出现的各家标志归各公司所有，仅用于标明配色对应哪家，与这些公司无关联、也不代表其认可。
  - **这些贴图不在上游本项目 AGPL 授权范围内**；它们随 Coopanion 分发，在别处使用请自行确认原设与各家标志的权利。本附件只是个人自用移植，不用于商业用途，也不代表原作者、上游项目或原设作者认可。
  - 套件自有辅助脚本 `apply.mjs` 按 AGPL-3.0-or-later；搬运的 `model.json`/`figure.json`/`figure.js` 与贴图仍按上游 v0.2.31 的许可与声明（AGPL-3.0-or-later，鲸鱼贴图除外）。

## 内容清单

- `apply.mjs`：安装/检查/回滚脚本。只有显式 `--apply`/`--revert` 才写文件，默认 `--check` 只读。
- `payload/`：来自 Coopanion v0.2.31 的 132 个改动/新增文件（3 个核心文件 + 129 个新增文件）：
  - `model.json`、`figure.json`、`figure.js`（已为我们 DSH 0.4.27 基线验证并可应用，见 SHA-256）；
  - `outfits/xmas/{classic,frost,ginger,pine,eve,candy}/` 各 21 张 PNG、`outfits/xmas/nose.png`、`thumbs/xmas.png`、`thumbs/xmasnose.png`。
- `manifest.json`：`payload/` 每个文件的字节数与 SHA-256 清单。
- `THIRD_PARTY_NOTICES.upstream.md`、`LICENSE.upstream.txt`、`UPSTREAM_SOURCE.txt`：上游声明与出处。

## 要求

- 已安装 `@takboo/dsh-coopanion@0.4.27`（例如 DSH desktop profile 的 `node_modules\@takboo\dsh-coopanion`）。
- 不支持其他版本：脚本会用包名/版本 + 三个核心文件 SHA-256 检查，不匹配就拒绝修改、一个文件都不动。
- Node.js ≥ 22。

## 用法（Windows PowerShell 示例）

把 `--package` 换成你的实际目录：

```powershell
$pkg = 'C:\Users\<你>\.dsh\profiles\desktop\node_modules\@takboo\dsh-coopanion'

# 1) 只检查，不写任何东西
node apply.mjs --package $pkg --check

# 2) 应用（先把原版三个核心文件备份到 <包>\.dsh-coopanion-xmas-backup，再写入圣诞装）
node apply.mjs --package $pkg --apply

# 3) 如果需要回滚
node apply.mjs --package $pkg --revert
```

应用或回滚后请重启桌宠（或重启 DSH）让形象重新加载，然后在服装里选「圣诞装」或「圣诞装·红鼻子」。

- 幂等：已应用会返回 `changed:false`，不会重复复制。
- 安全：只接受原始受支持状态；应用失败会自动回滚本次改动；不会碰模型、记忆、进度卡或其它文件。
- 卸载：先 `--revert` 再删除本附件目录即可；不会自动删除你的其它数据。

## 变更边界

本附件只把圣诞装两套服装带回 0.4.27 的鲸鱼包，不修改 DSH 计划任务、不自动安装、不写个人配置。原版 `Coopanion` 的其它改动不在附件范围内。
