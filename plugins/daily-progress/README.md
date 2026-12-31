# dsh-daily-progress · 共享进度卡只读注入（MIT，自研）

> 本插件由 dsh-companion-suite contributors 自研，以 **MIT** 许可发布（见 `LICENSE`）。

把指定工作区的一份 Markdown 共享进度卡**只读**注入到目标会话的系统提示里，让不同工作区的会话无需翻聊天记录就能了解同一件工作的进度。

- 默认 `targetWorkspace` 与 `cardPath` 都为空：**未配置就不注入**，不产生任何提示文字。
- 只有会话 `cwd` 与 `targetWorkspace` 命中（Windows 下大小写不敏感）、文件存在且非空时才注入；其他工作区（包括干活的工作区自己）看不到注入。
- 每次组装系统提示时现读文件；进度卡更新后目标会话下一轮即可看到，无需重启。
- 0.2.2 起支持摘要区：卡片里若有 `<!-- dsh:digest:start -->` 与 `<!-- dsh:digest:end -->` 成对标记且中间非空，只注入两标记之间的摘要，不把前后完整归档带进上下文；没有标记时仍按旧行为从卡开头取。最多注入 `maxChars` 字（默认 1600，范围 200–4000），超长时截断并附提示。
- 只读：不改进度卡、不写会话记录、不触发任何动作；卡片只是资料，是否照卡片行动由目标会话自己的规则决定。

## 配置（套件根 `cordis.patch.yml` 的 `companion-suite-daily-progress` 行 config）

| 键 | 默认 | 说明 |
| --- | --- | --- |
| `enabled` | `true` | 总开关 |
| `targetWorkspace` | 空 | 要注入到哪个工作区会话的 `cwd`（绝对路径） |
| `cardPath` | 空 | 要注入的 Markdown 进度卡文件绝对路径；留空不注入 |
| `maxChars` | `1600` | 单次注入正文字符上限（200–4000） |
| `order` | `946` | 在 systemPrompt 中的排序权重 |
| `statusFile` | 空 | 可选自检 JSON 文件路径；留空不写状态文件 |

## 自检状态

配置 `statusFile` 后，每次渲染/命中/未命中会写一份 JSON（内容变化才写盘）：`renders`（渲染总次数）、`hits`（目标工作区且读到卡）、`misses`（工作区不匹配）、`lastCwd`、`lastChars`、`lastCardMtime`、`lastSourceChars`（整张卡字数）、`lastDigestChars`（摘要区字数）、`lastUsedDigest`（本次是否只用了摘要区）、`lastError`、`lastAt`。`hits` 增长说明目标会话确实读到卡；卡文件缺失或为空不会抛错，只在状态里记 `lastError`。

## 安全与边界

- 插件不包含任何个人路径、聊天记录或进度卡内容；配置全部由使用者在自己的 profile 里填写。
- 不会读取 `targetWorkspace` 下的其他文件，也不会读取任何聊天记录目录；只读取 `cardPath` 这一个文件做显示。
- 文件异常（不存在、为空、超过 `maxChars`）只会导致不注入或截断，不会拖垮 DSH。

## 许可证

MIT，版权 (c) 2026 dsh-companion-suite contributors。
