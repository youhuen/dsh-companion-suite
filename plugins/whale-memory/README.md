# dsh-whale-memory · 四层记忆宿主桥（MIT）

把小鲸鱼记忆工程 **little-whale-memory V2.0.2**（原作者 **LiuFeng2026**，<https://github.com/LiuFeng2026/little-whale-memory>）接到 DeepSeek Harness 的一个薄桥插件。**本仓库只包含桥接代码（MIT），不包含 little-whale-memory 的源码、模型、词表、记忆数据或日记。** 需要使用者另行安装外部工程，并通过配置指向它。

## 四层

- **L0 人设**：沿用 DSH 现有 soul / 人格卡，桥不做重写、不覆盖。
- **L1 识海**：以上游 `scripts/memory.py` 为 CLI 读写；默认状态位于 `~/.dsh/little-whale-memory/runtime/state/`（`mind_graph.json` 等）。
- **L2 日记/周结**：`whale_memory_diary` 追加到 `<frameworkDir>/data/diaries.jsonl`；周蒸由上游 `weekly_digest.py` 负责（本桥不挂定时任务）。
- **L3 宿主**：插件在 `agent/pre-step` 第 1 步取用户本轮原话调用 `memory.py render`，仅当上游命中且返回以 `【你想到的旧事】` 开头的提示时，才追加一条 `source.kind='memory'`、`form='recall'` 的用户消息；没命中不注入、不占上下文。

## 工具

| 工具 | 行为 |
| --- | --- |
| `whale_memory_recall` | 主动搜索旧事：`query` 必填，`top` 1–10（默认 5）；走 `memory.py recall`，返回真实条目 |
| `whale_memory_remember` | 记一条事实：`text`（≤500 字）、`level`（`normal` / `important`）、`source`（`owner`/`self`/`group`/`web`）、`tags`（≤5）、可选 `raw`（原始上下文短句）；每天最多 8 条，不直接写 core |
| `whale_memory_diary` | 写今日日记：`content`（≤1000 字）、可选 `mood` / `decision` / `basis` / `hesitation`（每个≤1000 字）；每天最多 3 条 |
| `whale_memory_status` | 返回上游 `stats`、当日用量、本进程注入/空命中/错误统计，以及外部工程是否就绪 |

## 配置（套件根 `cordis.patch.yml` 的 `companion-suite-whale-memory` 行 config）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关 |
| `pythonExe` | `python` | 运行上游 CLI 的 Python；不会自动下载或安装任何包 |
| `frameworkDir` | 空 → `~/.dsh/little-whale-memory/runtime` | little-whale-memory 运行目录（其下需有 `scripts/memory.py`、`data/` 等） |
| `stateDir` | 空 → `<frameworkDir>/state` | 上游 `--state-dir`；桥自己的用量账本 `whale-bridge-usage.json` 也在这里 |
| `inject` | `true` | 是否在每轮开头做识海召回注入 |
| `top` / `maxChars` | `5` / `400` | 注入给上游 `render` 的条数与正文总字数上限 |
| `maxQueryChars` | `4000` | 取用户本轮原话的最大长度 |
| `timeoutMs` | `8000` | 召回子进程超时 |
| `maxRememberPerDay` / `maxDiaryPerDay` | `8` / `3` | 每日写入上限，计数日期按 `timeZone` |
| `prompt` | `true` | 是否追加能力提示到系统提示（给模型说明何时用记忆工具） |
| `timeZone` | `Asia/Shanghai` | 日记时间与每日上限的时区 |

## 降级与边界

- **未配置 / 未安装 little-whale-memory**：插件加载不报错；不注入旧事；四个工具调用返回统一的中文「未就绪」说明（指出缺失的 `memory.py` 或配置项），不拖垮 DSH。
- **上游执行失败/超时/坏输出**：静默跳过本轮注入并累计到 `whale_memory_status` 的错误统计，不打断当前回合。
- 上游是独立 CLI，**不会自己从聊天中抽事实**；由模型在“值得记”时显式调用工具。记忆写入是否真正成功以上游回执为准。
- 旧 `@restregular/dsh-memory` 之类第三方记忆插件不会被本桥删除或改写；如同时开启，两者可能各自注入，请自行决定是否停用另一个。
- 周结/衰减/巩固不由本桥自动运行；使用者可按上游文档手动执行。
- 上游 little-whale-memory 的许可证、模型与依赖以 LiuFeng2026 的工程为准；本桥不宣称拥有其代码与数据。

## 许可证

本桥代码：**MIT**（`LICENSE`，`dsh-companion-suite contributors`）。外部 little-whale-memory V2.0.2：原作者 **LiuFeng2026**，来源见上，不随本包分发。
