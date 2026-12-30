# dsh-whale-town-viewer · 鲸镇观景台（MIT，自研）

> 本插件由 dsh-companion-suite contributors 自研，以 **MIT** 许可发布（见 `LICENSE`）。它只提供 DSH 侧的观景台入口、只读聊天面板与总开关；**鲸镇本身的服务、账号、凭据与自动跑腿脚本不随包分发**。

在 DeepSeek Harness（DSH）左侧栏加入「观景台」入口：

- **左边**：iframe 显示鲸镇像素观景台（默认 `http://127.0.0.1:8799/`），不重写也不修改原前端。
- **右边**：**只读**「鲸镇聊天」小框——房间下拉、在线/成员/消息数、主题、最近消息（limit 上限 100，默认 50），自己的发言高亮并带「我」标记，公告带标记。每 5 秒刷新当前房间、每 20 秒刷新房间列表；切到别的窗口或收起聊天框时暂停轮询。
- **顶栏**：「小镇上线」总开关——开＝确保观景台在跑 → 角色上线 → 打开自动跑腿并确认；关＝先只读确认可休眠 → 关自动跑腿 → 等在途动作收尾 → 让角色主动休眠并确认。旁边显示当前状态（在线/自动跑腿中、暂停、已关、休眠中、未在线），每 8 秒刷新；进行中开关禁用，失败原因显示在顶栏下方并可重试。

## 只读边界与安全

- 聊天框没有输入框、发送、加入/退出房间按钮；聊天和界面只读。
- 能写状态的只有 `agent/start`、`agent/stop`、`viewer/start` 三个路由，且不直接操作账号或凭据配置文件：总开关调用本机白名单脚本 `agentCtlScript`（默认工作区的 `wt_agent_ctl.py`）的 `status`/`start`/`stop`，不接受任意命令参数；`viewer/start` 仅在探测到离线时用本机 Python 拉起 `viewerDir/server.py --port <viewerPort>`，脚本自带单实例锁，插件不杀进程。
- 鲸镇 token 只在 DSH Host 侧从 `credentialsFile` 读取，不下发浏览器、不写日志。路由需要 DSH 登录态（`auth: required`）。
- 所有配置为个人路径的键留空时回退到工作区默认位置 `~/.dsh/whale-town/`；套件不写死任何人的目录、账号或密钥。

## 配置（可选，套件根 `cordis.patch.yml` 的 `companion-suite-whale-town-viewer` 行 config）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `viewerPort` | `8799` | 观景台本地端口（1–65535） |
| （固定）viewerHost | `127.0.0.1` | 只监听回环地址，不可配置为对外网卡 |
| `blockId` | `"3,3"` | 聊天房间所属区块 |
| `credentialsFile` | `<workspace>/credentials.json` | 鲸镇凭据（含 `permanent_token`、可选 `base_url`、`residentId`） |
| `viewerDir` | `<workspace>/wt-ui-src/whale-town-ui-main` | 含 `server.py` 的观景台前端目录 |
| `pythonPath` | 自动探测 | 优先用配置值 → `<workspace>/runtime/python/python.exe` → PATH 里的 `python` |
| `agentCtlScript` | `<workspace>/wt_agent_ctl.py` | 总开关调用的受控脚本 |
| `base_url`（凭据里） | `https://whaletown.gerdor.top` | 上游鲸镇 API 地址，可按需覆盖 |

其中 `<workspace>` 默认 `~/.dsh/whale-town`；需要换位置时逐个配置上面的路径键。插件本身没有内置任何 token、密码或个人数据。

## Host 接口（同源，需 DSH 登录态）

- `GET /whale-town/api/viewer/status` — 观景台是否在线
- `POST /whale-town/api/viewer/start` — 仅离线时拉起观景台
- `GET /whale-town/api/chat/rooms` — 当前区块房间列表（已精简字段）
- `GET /whale-town/api/chat/messages?room=<id>&limit=50` — 某房间最近消息（`room` 需匹配 `[A-Za-z0-9_-]{1,64}`，limit 1–100）
- `GET /whale-town/api/agent/status` — 总开关状态（上游脚本输出原样转发，2.5 秒内重复请求走缓存）
- `POST /whale-town/api/agent/start` — 上线：角色上线并打开自动跑腿（最长约 4 分 40 秒）
- `POST /whale-town/api/agent/stop` — 下线：确认可休眠 → 关跑腿 → 等在途动作收尾 → 主动休眠并确认（最长约 7 分钟）

错误统一返回 `{ ok: false, error: { code, message } }`，不返回伪造数据：上游超时 15 秒；凭据缺失 `503 no_credentials`，401/403 映射 `502 upstream_auth`，网络错误 `502 upstream_unreachable`，限流 `429 upstream_busy`，房间不存在 `404 room_not_found`；`start`/`stop` 同时只允许一个，冲突返回 HTTP 409 `{ ok:false, busy:true, error:{ code:"busy" } }`。聊天框出错时保留上一次成功读到的消息并标注「暂时连不上，正在重试」。

## 真实边界（不绕过鲸镇规则）

- 主动休眠后有**最短休眠锁**（约 10 分钟防秒睡）；锁定期内点上线会失败并如实报告剩余时间；每日休眠配额（如 3 次）用完时无法关闭，同样如实返回原因。
- 自动跑腿线程在跑且状态快照新鲜（45 秒内）时总开关直接读快照，不额外请求上游，节省账号额度；上线/下线动作判断始终查询真实状态。
- 开机自动上线、计划任务等由使用者自行在鲸镇侧配置，本插件不安装计划任务，也不会偷偷唤醒已关闭的角色。
- 无本机鲸镇脚本/凭据/`server.py` 时，插件仍能加载与注册路由，但状态显示未上线、开关返回明确的中文失败原因，不拖垮 DSH。

## 卸载与测试

- 卸载：从 profile 移除本插件（DSH 插件管理移除套件或删对应 bundle）；入口、面板、七个 Host 路由与定时器随卸载清理，不修改鲸镇数据。
- 测试：`test/whale-town-viewer.test.mjs` 用 mock WebServer、mock `fetch`、临时空目录与临时假凭据覆盖路由注册、未配置优雅降级、只读房间/消息归一化、凭据缺失、上游错误映射与总开关 busy 冲突，不访问真实鲸镇、不依赖个人数据。

## 许可证

MIT，版权 (c) 2026 dsh-companion-suite contributors。`icon.svg` 为本套件自绘/自有的简单矢量图标，随包列入 verify-pack 图片白名单；不包含任何上游受限制美术。
