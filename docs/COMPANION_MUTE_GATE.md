# 桌宠语音静音闸门补丁（可选，opt-in）

套件内附带一个**独立、默认只读**的补丁脚本 [`scripts/coopanion-mute-gate.mjs`](../scripts/coopanion-mute-gate.mjs)（`bin` 名 `dsh-companion-mute-gate`，MIT）。它**不会**在安装或启动时自动运行，也**不会**修改 DSH profile、配置、模型或伙伴数据；只在你明确给出 `--package <目录>` 并加上 `--apply` 时，才会修改那个外部桌宠包目录里的两个文件。

## 解决什么问题

带定制语音输入层的 `@takboo/dsh-coopanion` 在静音或稳态底噪下仍可能把整段 PCM 交给带热词偏置的本地识别器（Qwen3-ASR），模型可能照着热词编出一整串话并误发送。静音闸门把「是否真的有人声」放到识别之前判断：

- `desktop/voice/asr.cjs` 增加 `analyzeSpeech(pcm)`：20ms 帧 RMS、10 百分位噪底、阈值 `max(0.003, 噪底×3)`，超过阈值的累计时长 ≥120ms 才算有人声；`transcribe()` 对未通过闸门的音频直接返回 `''`，不加载模型。
- `desktop/main.cjs` 的 `finalizeLocalVoice()` 在提交识别前先跑同一闸门，判定静音直接语音失败（`code='silence'`），不再进入 submitting/识别/发送链路。

## 用法

```powershell
# 1) 默认：只检查并报告状态，不写任何文件
node scripts/coopanion-mute-gate.mjs --package <@takboo/dsh-coopanion 包目录>

# 2) 预览会改什么
node scripts/coopanion-mute-gate.mjs --package <目录> --apply --dry-run

# 3) 应用补丁（每个文件写前备份为 <文件名>.dfy-mute-gate.bak）
node scripts/coopanion-mute-gate.mjs --package <目录> --apply

# 4) 从备份回滚并移除备份
node scripts/coopanion-mute-gate.mjs --package <目录> --revert
```

也可用 npm script：`pnpm patch:companion-mute-gate -- --package <目录> [--apply] [--revert] [--dry-run] [--json]`；`--json` 输出机器可读结果。

## 适用边界与安全说明

- 仅适用于**带有定制 `desktop/voice/asr.cjs` 与 `desktop/main.cjs` 的桌宠副本**。官方 npm 版 `@takboo/dsh-coopanion@0.4.27` 并不含 `desktop/voice` 自制语音层，脚本会如实报告 `unsupported` 并**不写任何文件**；它不是通用补丁器。
- 写入是幂等锚点替换；若目标文件已被其他方式改过、锚点不匹配或版本不符，脚本会报错并保持原文件不动。
- 重装/升级外部桌宠包会覆盖补丁，需要重新检查并按需再次应用；`--revert` 只从 `.dfy-mute-gate.bak` 还原，若备份不存在会如实报告。
- 本补丁只影响桌宠的语音输入识别链路，不改变 DSH 自身、模型或套件其它插件；它与 DSH profile 的「静音即关闭语音输入」是两回事，不替代系统/应用级静音控制。
- 许可证：脚本本身 MIT；被修改的外部桌宠包仍遵循其原许可（`@takboo/dsh-coopanion` 为 AGPL-3.0-or-later 锁定依赖），原声明不受影响。
