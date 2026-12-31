# dsh-dfy-voice · 变声、QQ 语音与回复自动朗读

> 原插件 `dsh-dfy-voice` 由 **changjiang91** 编写（MIT，<https://github.com/changjiang91/dsh-dfy-voice>）；本套件在保留原作者 LICENSE 与来源的前提下做了通用化整理。引擎、模型、参考音频都不随包分发。

把任意人声转成「yu01」音色的 DSH 插件（外壳式，不重写 RVC）。底层调用本机 **YuVoice Studio** 的本地 HTTP 接口（默认 `http://127.0.0.1:7801`）；YuVoice Studio 自带 Python/RVC 推理运行时、模型权重与检索索引，插件本身不安装 torch/fairseq/faiss。

## 工具

| 工具 | 用途 |
| --- | --- |
| `dfy_voice_status` | 看变声引擎是否在线、yu01 模型是否就绪，并给出配置路径提示 |
| `dfy_voice_convert` | 本地音频 → yu01 音色（异步任务 `/api/v1/jobs` + 进度轮询），返回输出文件路径 |
| `dfy_voice_send_qq` | 用 SnowLuma 的 OneBot HTTP 把音频作为 QQ 语音发出；`convert_first=true` 时先变声再发。私聊 `user_id` 或 `group_id` 二选一，未传私聊号时用 `send.defaultUserId` |
| `dfy_pet_walk` | 若已安装并接入桌宠 `coopanion` 服务，可让桌宠向左/向右走几步（1–10 步）；服务不在时返回说明而不是崩溃 |

## 配置（套件 `cordis.patch.yml` 的同名 config 下覆盖）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 关闭后工具与自动朗读都不工作 |
| `serviceUrl` | `http://127.0.0.1:7801` | YuVoice Studio HTTP 地址，可按本机端口改 |
| `rootDir` | 空 → `~/.dsh/models/yuvoice/YuVoice-Studio-1.3.0-win64` | YuVoice Studio 解压目录；自动拉起引擎时用其 `rvc/runtime/python.exe` 与 `run.py` |
| `model` | `yu01` | RVC 模型 id |
| `outDir` | 空 → `~/.dsh/dfy-voice` | 输出音频与日志目录 |
| `autoStart` / `startupTimeoutMs` | `true` / `150000` | 引擎不在线时是否自动拉起；CPU 首次加载可能需要几十秒 |
| `pollMs` / `maxJobMs` | `2500` / `2700000` | 异步任务轮询间隔与超时 |
| `defaultF0` / `defaultIndexRate` | `0` / `0.75` | 工具默认变调半音与检索索引混合度 |
| `send.enabled` | `true` | 是否允许 `dfy_voice_send_qq` |
| `send.snowlumaConfig` | 空 | SnowLuma 配置文件路径，插件从其 OneBot HTTP 服务读取 host/port/access token |
| `send.defaultUserId` | 空 | 默认私聊 QQ 号；留空时调用方必须显式传 `user_id` 或 `group_id` |

> 注意：QQ 号、SnowLuma 配置路径、模型目录、参考音频都属于使用者个人配置，不写进本仓库；套件默认行把自动朗读设为关闭，配好外部引擎后再显式开启。

### 自动朗读 `autoSpeak`

插件监听 DSH `session/event`，在根对话一轮正常完成（`turn/end` 且 `reason.kind === 'completed'`）后，把该轮最后一条正式助手文本清洗（去代码块/Markdown/链接/emoji，超长截断）后依次：

1. 把清洗后的文本按句子/分句标点切成朗读块（首批目标 ≤24 字，后续每块目标 ≤60 字；短回复仍是单块）；
2. 逐块调本机 **GPT-SoVITS** HTTP 接口合成干声（默认 `http://127.0.0.1:9882`），经 YuVoice RVC 转成 yu01 音色；**第一块就绪即开始播放，同时后台继续合成下一块**（边说边合成），按原顺序播完；
3. 用 Windows `SoundPlayer` 在本机默认输出设备播放（非 Windows 会保留音频文件并返回提示）。

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `autoSpeak.enabled` | 插件默认 `true`；**套件根配置行设为 `false`** | 未配置外部引擎时请保持关闭 |
| `autoSpeak.ttsUrl` | `http://127.0.0.1:9882` | GPT-SoVITS `api_v2.py` HTTP 地址 |
| `autoSpeak.maxChars` | `1200` | 送入合成的最大字数 |
| `autoSpeak.model` / `f0` / `speed` | `yu01` / `0` / `1` | RVC 参数 |
| `autoSpeak.pythonExe` | 空 | 用于自动拉起 GPT-SoVITS 的 Python 可执行文件 |
| `autoSpeak.apiDir` | 空 | GPT-SoVITS 目录（需含 `api_v2.py`） |
| `autoSpeak.ttsConfig` | 空 | GPT-SoVITS 配置文件（`tts_infer.yaml` 等） |
| `autoSpeak.refAudio` / `autoSpeak.promptText` | 空 | 参考音频绝对路径与参考文本（授權自备） |
| `autoSpeak.startupTimeoutMs` / `ttsTimeoutMs` / `playTimeoutMs` | `120000` / `180000` / `600000` | 启动、合成、播放超时 |
| `autoSpeak.outDir` / `ttsLogDir` | 空 → 套件输出目录下 `auto-voice/` / `tts-logs/` | 自动朗读产物与日志 |
| `autoSpeak.muteProbeUrl` | `http://127.0.0.1:17897/voice-mute` | 探针地址：桌宠按住本地语音输入时返回 `{muted:true}`，插件暂停自动朗读避免抢麦；设成空字符串关闭轮询。它是可配置的本机默认探测地址，不是内置服务 |
| `autoSpeak.streamChunks` | `true` | 分句流水线开关：第一块合成完立即播放、下一块在后台合成；设为 `false` 回退整段合成完再播 |
| `autoSpeak.firstChunkChars` / `chunkChars` | `24` / `60` | 首块与后续块的目标字数（≥8；在标点/空格处尽量不超过上限），调小首块可更快出声 |
| `autoSpeak.prewarm` / `prewarmDelayMs` | `false` / `1000` | 开启后插件加载延迟约 1 秒在后台预热 GPT-SoVITS（必要时拉起并等就绪），避免第一条回复等冷启动；套件通用默认关闭，本机配置里显式开启 |

行为边界：只读根对话，不朗读子代理/旁路会话；出错、中断或只有其它工具调用的回合不朗读；用户发新消息、按住语音输入（静音探针）或插件卸载会中止当前合成请求、取消当前播放并停止/清空剩余分块，不再合成或播放后续块；所有回复串行播放；单块合成失败只跳过该块，其余块继续；外部引擎缺失/合成失败只写日志，不影响文字回复。**桌宠 `pet_say` 气泡也会朗读**：`tool/call` 时先记下 `script`，等对应 `tool/result` 确认“桌宠气泡已安排”后才去掉 `【动作】` 分段与 `<动作>` 行内标记，按同一清洗/分句流水线立即入队（不必等整轮结束）；工具失败、桌宠窗口不可见或调用已被新消息打断时不念。分句流水线会为每块生成带序号的 WAV（`auto-<时间>-<随机>-p01-raw.wav` 等，命名以实际日志为准），日志新增 `分句开始合成 / 分句播放开始 / 分句播放结束 / 首声延迟`、`捕获气泡说话请求 / 捕获气泡朗读 / 入队气泡朗读` 行便于核对。**0.2.2 去重**：同一轮里成功入队的气泡文本会记下来，同一轮重复气泡（相似度 ≥0.85）不再入队；轮末最终回复若与本轮已入队气泡足够相似（`speechSimilarity` 忽略动作标记/空白/标点，阈值 `autospeak.duplicateThreshold`，默认 0.6），最终回复不再入队朗读，日志写 `跳过最终回复朗读（与气泡重复）`；若气泡和最终回复内容不同（例如前者只是预告“我弹出来啦”、后者是完整结果）则两者都按原逻辑播放。日志在 `<outDir>/auto-speak.log`、`<outDir>/dfy-voice.log`。

## 外部前提与限制

- **YuVoice Studio / yu01 模型**：由使用者自行安装，模型与引擎为 **CC BY-NC-SA 4.0**，禁止商用、禁止用于冒充他人；不随套件分发。
- **GPT-SoVITS**：回复自动朗读需要另行安装的 GPT-SoVITS 与其运行时、参考音频；参考声音资产由使用者合法自备，不随套件分发。
- CPU 推理较慢（本机实测 10 秒干声约 50 秒，约 5 倍实时）；长音频请先切短，或接受等待。异步任务接口避免 HTTP 超时。
- 桌宠 `dfy_pet_walk` 依赖上游 `@takboo/dsh-coopanion` 提供的 `coopanion` 服务与可见桌宠；未启用时优雅提示。

## 可选：桌宠语音静音闸门

套件另提供**显式启用的独立补丁脚本**（详见套件 `docs/COMPANION_MUTE_GATE.md`），修复“静音按住说话时 Qwen3-ASR 按热词编出整串文字并发送”。它默认只检查不写文件，需用户在装了语音层的 `@takboo/dsh-coopanion@0.4.27` 上自行执行并保留回滚；本插件不会自动改动桌宠安装。

## 手动排查

```powershell
Invoke-RestMethod http://127.0.0.1:7801/api/v1/health
Invoke-RestMethod http://127.0.0.1:7801/api/v1/models
# 如使用默认 rootDir 且已安装 YuVoice Studio：
cd $HOME\.dsh\models\yuvoice\YuVoice-Studio-1.3.0-win64
.\rvc\runtime\python.exe run.py --no-browser --port 7801
```

## 许可证与来源

- 原作者：**changjiang91**；上游仓库 <https://github.com/changjiang91/dsh-dfy-voice>；许可证 **MIT**（见同目录 `LICENSE`）。
- 本套件修改：个人绝对路径改为 `~/.dsh` 通用默认与可配置项、自动朗读外部依赖改为显式配置、`muteProbeUrl` 可关闭、增加与桌宠静音/散步工具的可选衔接与友好降级。套件修改同样以 MIT 提供。
