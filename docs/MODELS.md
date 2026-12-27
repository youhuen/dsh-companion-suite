# 模型、语音与外部可选组件账本 / Models & Optional Components

> 结论先说：**本套件 `dsh-companion-suite@0.1.0` 不随包分发任何模型权重、索引、推理引擎、个人音色或参考音频。** 下面这些是本机/使用者自备的可选组件，本套件不内置、不声称已集成；只有在 DSH 或使用者另外安装并配置好时，对应功能才存在。未装时 `search/play_song/recommend` 仍可用（只读联网、需登录网易云），桌宠/语音相关能力安全降级。
>
> 核对日期：2026-12-27。核对方式：本地模型目录/许可证/校验值 + 上游公开信息。**离线核对受限的地方在每项“核对状态”中明确标出**，不把没查到的写成已核实。

## 1. 总表

| 组件 | 版本/参数/量化 | 作者/发布方 | 许可证/使用限制 | 来源/下载地址 | 是否随包 | 在套件中的接入方式 | 核对状态 |
|---|---|---|---|---|---|---|---|
| Qwen3-ASR 1.7B int8（本地 ASR） | Qwen3-ASR 1.7B；ONNX int8（CPU 本地推理） | Qwen Team, Alibaba Cloud（上游）；ONNX/sherpa-onnx 部署格式来自 k2-fsa 生态 | 上游模型卡：**Apache-2.0**；转换/推理组件 sherpa-onnx：Apache-2.0（其 LICENSE 原文已核对）。Apache-2.0 仍需保留版权/许可/NOTICE、标明修改 | 上游 `https://huggingface.co/Qwen/Qwen3-ASR-1.7B`、`https://modelscope.cn/models/Qwen/Qwen3-ASR-1.7B`；sherpa-onnx `https://github.com/k2-fsa/sherpa-onnx` | **否** | DSH/桌宠语音链路可选升级：`@takboo/dsh-coopanion` 的 `desktop/voice/asr.cjs` 走 sherpa-onnx 本地 Qwen3-ASR（见 `OPTIONAL_ADDONS.md`）；与本套件同一台机器上若不装/配置，套件自身不调用 ASR | 上游许可已核对；**本地 int8 ONNX 转换产物的确切发布 URL/转换提交未逐字节溯源**，部署时以模型来源页为准 |
| SenseVoiceSmall（ONNX int8） | SenseVoiceSmall；int8 ONNX；FunASR/SenseVoice 系列 | FunAudioLLM / 阿里通义（现 QwenAudio / SenseVoice 仓库） | 仓库代码：**MIT**；模型权重：按上游模型卡/模型许可（含署名与使用条款，不是纯代码 MIT）；需保留上游声明 | 上游 `https://github.com/FunAudioLLM/SenseVoice`（现 `https://github.com/QwenAudio/SenseVoice`）；权重 `https://huggingface.co/FunAudioLLM/SenseVoiceSmall`；ONNX 部署 `https://github.com/k2-fsa/sherpa-onnx` | **否** | DSH 自带语音/桌宠自动回退 SenseVoice（若本地已装）；ASR 链路故障时 Qwen3-ASR → SenseVoice 回退由 DSH/桌宠侧实现，套件不打包也不修改它 | 软件 MIT 已核对；**模型权重许可条款本次未从官方模型卡逐字重新抓取**，以官方页为准 |
| GPT-SoVITS（TTS 运行时可执行代码/权重） | 本地 runtime `gpt-sovits@e91506f-1`；上游提交 `e91506f1fba265e1841617c3042a1573206a7351`；tier `cuda` | RVC-Boss 与 GPT-SoVITS 贡献者 | **MIT**（本地 `LICENSE`：Copyright (c) 2024 RVC-Boss，已核对）；其预训练底模/第三方组件各有上游许可 | `https://github.com/RVC-Boss/GPT-SoVITS`；参考安装位置 `<个人 runtime 目录>\gpt-sovits\e91506f-1\cuda`（仅示意，不写死进套件） | **否** | 外部 TTS/语音桥接自行调用；套件不内置语音引擎 | 软件许可已核对；预训练底模/第三方资产清单未逐项审计 |
| coo123（GPT-SoVITS 权重） | 本地自训权重：`GPT_weights_v5turbo/coo123-e15.ckpt`、`SoVITS_weights_v5turbo/coo123_e4_s380_l32.pth`（另存 e1–e5/e10 与 `coo123-ref.wav`） | **伙伴自用素材训练**（非公开发布的模型仓库） | **自备权重**：软件 MIT 不自动覆盖训练素材/音色权；许可取决于训练素材与本人安排，**未单独核实为开源**，不应宣称开源模型或公开再分发 | 仅本地个人目录；本套件不含下载地址 | **否** | 只在伙伴本机由外部 GPT-SoVITS 运行时加载；与套件无关 | 文件存在性已核对；**授权范围未核实，按“自备/未公开”处理** |
| yu01 RVC 模型 `yu01.pth` | RVC v2 40k，f0=1，epochs 300，speakers 109（推理仅用 sid 0）；55,193,472 字节；SHA256 `736CF9B393E3BD98E1829D443DEBC678A23C527E18C87104964917E7D790B391` | @铭言sir（B站 386992101）/ YuVoice；模型来源 `seed200/MYSIR_DFY_YU1` | **CC BY-NC-SA 4.0**：必须署名、**禁止商业使用**、衍生相同方式共享；引擎文档另明确**禁止冒充他人**；音色授权以原发布为准 | ModelScope `https://modelscope.cn/models/seed200/MYSIR_DFY_YU1` | **否** | 只由本机外部 YuVoice Studio 加载；套件不含推理代码/权重 | 本地 `MODEL_README`/`LICENSE`/`NOTICE` 原文与校验值已核对；训练素材与授权在原文中写“待作者补充”，此处不编造 |
| yu01 检索索引 | `yu01_added_IVF902_Flat_nprobe_4_yu01_v2.index`；111,206,619 字节；SHA256 `BE36478D2E4E6F821F5E72AA4BAA4D09FAAE2378B7DFCEBF52B90F87407BF9E6` | 同上 | 同上（CC BY-NC-SA 4.0） | 同上 | **否** | 仅 YuVoice Studio 加载 | 本地文件与校验值已核对 |
| YuVoice Studio | 1.3.0（Windows 桌面变声引擎/本地 HTTP API） | @铭言sir（B站 386992101），版权 2026 | **CC BY-NC-SA 4.0**：署名、非商业、相同方式共享；禁止冒充他人；保留原 LICENSE/NOTICE | 作者发布页或使用者自备的本地安装目录（本套件不提供安装包/下载镜像）；本机 API `http://127.0.0.1:7801` | **否** | 外部可选语音服务；DSH 侧可用可选 `dsh-dfy-voice` 包装（本套件不随包）。套件本身只做**可选语音占用检测**（`GET /voice-mute`，由使用者配置 `listenVoiceHost/listenVoicePort`；默认端口 `17897` 是语音桥接侧约定，不等于 YuVoice 的 7801，均需按实际部署配置） | 本地 LICENSE/MODEL_README 原文已核对；未随包 |
| FFmpeg、UVR5（HP2/HP3/HP5 权重）、PyTorch、fairseq、faiss、RMVPE、librosa、soundfile、FastAPI、Uvicorn、Pydantic、Starlette、HuBERT 等 | YuVoice Studio 的推理上游组件，参数/版本随其发行包 | 各上游社区：RVC-Project、Anjok07、PyTorch、Meta、facebookresearch、kk17 等 | 分别为 MIT / BSD-3-Clause / ISC / LGPL / Apache-2.0 等；UVR5 模型权重按其发布页；FFmpeg 为 LGPL/GPL 依构建 | 见 YuVoice 安装目录 `NOTICE` 与各上游仓库（RVC-WebUI、UVR5、PyTorch、fairseq、RMVPE 等） | **否** | 仅 YuVoice Studio 内部/外部，本套件不调用不打包 | 依 YuVoice 本地 NOTICE 抄录组件名与归属；未逐包重新抓取许可原文 |
| DSH 自带语音/其他记忆/观景台等 | DSH 宿主自带功能，不属本套件；版本随 DSH | DeepSeek / 各可选插件作者 | 各自许可 | 由 DSH 安装包提供 | **否**（名义上“DSH 自带”，不是本套件内置） | 本套件不依赖、不注册、不打包 | 仅界限说明 |
| QQ×B站、鲸镇、观景台、记忆等个人扩展 | 各自项目 | 各作者/伙伴自研 | 各自许可 | 伙伴个人环境 | **否** | 不随包、不假装内置；见 `OPTIONAL_ADDONS.md` | 不在本套件范围内 |

## 2. Qwen3-ASR 1.7B int8（本机核对记录）

- 本地目录：`<个人模型目录>\qwen3-asr-1.7B-int8`（仅作核对记录；不写入套件代码/配置）。
- 组成文件与大小：
  - `model_1.7B/conv_frontend.onnx` 48,080,441 字节
  - `model_1.7B/encoder.int8.onnx` 314,222,162 字节
  - `model_1.7B/decoder.int8.onnx` 2,037,458,645 字节
  - `tokenizer/`：`chat_template.json`、`config.json`、`merges.txt`、`preprocessor_config.json`、`tokenizer_config.json`、`vocab.json`
- 参数/量化：Qwen3-ASR 1.7B 的 ONNX 导出，encoder/decoder 为 int8；运行在 CPU（sherpa-onnx，默认 8 线程）。
- 作者/发布方：模型权重上游为 Qwen Team（Alibaba Cloud）；ONNX 推理/部署格式由 k2-fsa/sherpa-onnx 提供（Apache-2.0）。
- 许可证：上游模型卡标注 `apache-2.0`；分发/再发布时保留上游版权与许可声明，并标注量化/转换修改。
- 来源：上游 HF/ModelScope（见总表）；**本机这份 int8 ONNX 的确切下载地址/转换发布页未能离线核对**，如要从零部署请从官方/可信镜像获取并自行校验。
- 是否随包：**否**。接入：DSH 桌宠语音转录或 DSH 自带语音；本套件不修改 ASR 代码、不注册 ASR 工具。
- 备注：个别旧文档或称“SenseVoice 升级为 Qwen3-ASR”等，属于本机可选增强配置，不是本套件安装后的默认行为。

## 3. SenseVoiceSmall（本机核对记录）

- DSH 自带语音本地目录示例：`<DSH_HOME>\speech-to-text\sensevoice\models\sensevoice-onnx\`（仅示意，不写死进套件）：
  - `model.int8.onnx` 239,233,841 字节
  - `tokens.txt` 315,894 字节
  - 同目录 VAD：`silero_vad.onnx` 1,807,522 字节（Silero VAD 的许可/来源在 DSH/sherpa-onnx 侧，本套件未单独核对，列为“未核实”）
- 参数/量化：SenseVoiceSmall ONNX int8；支持语种/情感/事件等由上游定义。
- 作者/发布方：FunAudioLLM（阿里通义实验室/现 QwenAudio 团队）。
- 许可证：软件仓库 MIT；模型权重按上游模型卡/模型开源许可协议（需保留署名与声明，具体版本本次未逐字抓取）。不要把它写成“纯 MIT 权重”。
- 是否随包：**否**。接入：DSH 自带语音 / 桌宠 ASR 回退；本套件不打包不调用。
- 未核对：权重模型卡最新版本条款、Silero VAD 许可原文。

## 4. GPT-SoVITS 与 coo123

- **GPT-SoVITS 软件**：外部开源 TTS 项目（RVC-Boss 及贡献者），本机安装 runtime 版本 `gpt-sovits@e91506f-1`，上游短提交 `e91506f1fba265e1841617c3042a1573206a7351`，`cortico-runtime.json` 记录 `tier: cuda`。本地 LICENSE 为 **MIT License, Copyright (c) 2024 RVC-Boss**。来源：`https://github.com/RVC-Boss/GPT-SoVITS`。**不随包**；本套件不调用 TTS，也不内置语音输出。
- **coo123**：伙伴使用自己的素材/参考音频在本机训练出的 GPT-SoVITS v5turbo 音色权重（`GPT_weights_v5turbo/coo123-e15.ckpt`、`SoVITS_weights_v5turbo/coo123_e4_s380_l32.pth`；e15/e4_s380_l32 为常用，另有 e1–e5/e10；参考音频 `coo123-ref.wav` 363,564 字节）。它**不是公开发布的开源模型**：软件 MIT 不等于音色权重/训练素材可自由再分发；授权范围未单独核实，按“自备、未公开、仅本人使用”处理。**不随包、不提供下载、不写成开源模型**。
- 同目录另有 `qixuan-ref-bpm140.wav` 等参考音频，属于唱歌/其他音色实验，不在 coo123 权重组内，也不随包。
- “coo123 / GPT-SoVITS”如需开源声明，只能写清软件上游，不要暗示模型权重来自 RVC-Boss 官方。

## 5. yu01 RVC 与 YuVoice Studio

以下均来自本机 YuVoice Studio 1.3.0 安装目录的 `LICENSE`、`NOTICE`、`MODEL_README` 原文核对（路径为个人安装位置示例，不随包）：

- **YuVoice Studio 1.3.0**：作者 **@铭言sir**（B站 UID 386992101），版权 2026。原创代码、界面、文档与下表的 yu1（大肥鱼）模型均以 **CC BY-NC-SA 4.0** 发布；需保留署名、非商业、相同方式共享；文档明确不得冒充他人；音色授权以原发布为准。本机 HTTP API `/api/v1/convert`（`127.0.0.1:7801`），推理默认 rmvpe、index_rate 0.75、protect 0.33、rms 0.25，输出 40 kHz 单声道；CPU 模式约原音频 5 倍耗时（环境说明）。它是独立外部软件，**不随本套件**。
- **yu01 模型**（大肥鱼）：`yu01.pth`，RVC v2 40k，f0=1，epochs 300，speakers 109（推理只用 sid 0），55,193,472 字节，SHA256 `736CF9B393E3BD98E1829D443DEBC678A23C527E18C87104964917E7D790B391`。来源 ModelScope：`https://modelscope.cn/models/seed200/MYSIR_DFY_YU1`。许可 **CC BY-NC-SA 4.0**；禁止商用、冒充他人。
- **yu01 检索索引**：`yu01_added_IVF902_Flat_nprobe_4_yu01_v2.index`，111,206,619 字节，SHA256 `BE36478D2E4E6F821F5E72AA4BAA4D09FAAE2378B7DFCEBF52B90F87407BF9E6`。同样受 CC BY-NC-SA 4.0 约束。
- **yu01 训练素材/授权**：`MODEL_README` §四写“训练素材与授权待作者补充”——我们不知道具体训练集与额外限制，**不编造**；商用或再发布前请向原作者确认。
- **YuVoice 推理上游及许可**（据其 NOTICE 本地核对）：RVC-Project / Retrieval-based-Voice-Conversion-WebUI（@花儿不哭，MIT）、UVR5（Anjok07，MIT 及权重发布页条款）、PyTorch（BSD-3）、fairseq（MIT）、faiss（MIT）、RMVPE（MIT）、librosa（ISC）、soundfile（BSD-3，FFmpeg LGPL/GPL 视构建）、FastAPI（MIT）、Starlette（BSD）、Uvicorn（BSD）、Pydantic（MIT）；HuBERT 来自 fairseq；UVR5 HP2/HP3/HP5 权重来自 `lj1995/VoiceConversionWebUI` 发布页。均为 YuVoice 内部/外部组件，本套件**不打包、不修改、不直接调用**。
- **与套件的安全关系**：套件不调用变声 API，只可能在陪听投递前请求使用者配置的 `listenVoiceHost:listenVoicePort` 的 `/voice-mute`；若回复 `muted:true` 则标记语音占用跳过、不假称投递成功，其他无法确认的情况标记 `skippedVoiceCheckFailed` 跳过。不要将 yu01 权重、索引、变声输出打包进套件或用于商用以冒充他人。

## 6. 不包含与合规提醒

- 本仓库/本 tarball 不含：任何 `.onnx`/`.pth`/`.ckpt`/`.index`/`.wav` 模型或参考音频、YuVoice/GPT-SoVITS/Qwen/SenseVoice 安装包、DSH 本体代码、`@takboo/dsh-coopanion` 的鲸鱼纹理/受限制美术、个人聊天记录、密钥或账号 Cookie。
- 模型许可证不等于内容/声音授权：yu01 与 YuVoice 的 CC BY-NC-SA 4.0 禁止商业使用与冒充；coo123 自训权重与 SenseVoice 权重须各自核实；Qwen3-ASR Apache-2.0 仍需保留声明。
- 本文件随核对外部信息变化可能更新；如与官方模型卡/许可证冲突，以官方原文为准并请在本套件仓库提 issue 更正。
