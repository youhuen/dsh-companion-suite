# dsh-companion-suite-setup

## 它做什么

- 在大肥鱼套件的「插件详情 → 设置」里显示 **运行环境与语音试听** 面板（通过 DSH 官方客户端插槽 `plugins.bundle.settings` 注册）。
- 体检核心插件、开场问候素材、可选语音补充包、YuVoice Studio（RVC）与 GPT-SoVITS 服务：
  - 自带组件直接标为已就绪。
  - 能公开下载的自制语音素材显示「一键下载」，下载后校验 SHA256、解压、复检。
  - 上游大引擎（不随本套件重发）如实显示是否检测到本机服务，并提供来源说明，不伪装成一键安装。
- 试听：内置两句 yu01 预合成开场语，可点击播放；输入框中的文本会映射到内置示例语音（真实自定义语音由套件现有 `dfy-voice` 的 TTS/RVC 链路负责）。

## 路由

- `GET /api/companion-suite-setup/status`
- `POST /api/companion-suite-setup/install` `{id}`
- `GET /api/companion-suite-setup/job?id=...`
- `POST /api/companion-suite-setup/cancel` `{id}`
- `POST /api/companion-suite-setup/speak` `{text}`
- `GET /api/companion-suite-setup/audio?name=opener-1.wav`

所有路由都需要 DSH 登录态；不读取或上传账号凭据、聊天记录。
