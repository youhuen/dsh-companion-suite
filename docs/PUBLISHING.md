# 发布与投稿手册 / Publishing

> 当前状态（2026-12-31 更新）：**`dsh-companion-suite@0.2.2` 已发布到公共 npm（registry 发布时间 `2026-12-31T13:08:23.361Z`，北京时间 21:08:23；`latest=0.2.2`），GitHub 发布提交 `8ece3f4fe28d69b15f689c6410488f31f48d528c`、annotated tag `v0.2.2`（tag 对象 `9482a42711c07fc5ae871ab737b2e6d649b9c467`）与 GitHub Release [`v0.2.2`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.2) 已创建，并完成公共 registry 隔离安装、真实启动验收与本机 desktop 副本同步（§4.7）。0.2.2 包含陪听换歌稳定判定、进度卡摘要区注入与气泡/最终回复朗读去重。
> 上一版本（2026-12-30）：`dsh-companion-suite@0.2.1` 已发布到公共 npm（`latest=0.2.1`、发布时间 `2026-12-31T12:07:34.061Z`），GitHub 发布提交 `f42f14c`、annotated tag `v0.2.1` 与 Release `v0.2.1` 已创建并完成验收（§4.6），其圣诞装与防误触盾牌附件见该 Release。更早 `0.2.0`（§4.5）、`0.1.2`（§4.4.2）、`0.1.1`（§4.3）、`0.1.0`（§4.2）均已完成公共 npm 与 GitHub 发布及隔离验收；0.2.0 新增 `dfy-voice`、`whale-memory`、`whale-town-viewer`、`daily-progress` 四个宿主行插件，套件由 2 个插件扩为 6 个。公开仓库 https://github.com/youhuen/dsh-companion-suite （owner `youhuen`，repo `dsh-companion-suite`，public）的 topics 为 `dsh-plugin`、`deepseek-harness`。收录 PR [#27923](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923) 已于 2026-12-29 19:53:54 UTC 合并；0.2.0 条目描述更新 PR [#28339](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/28339) 已提交（待上游审阅与重建）。以下保留复现步骤，真实发布与验收结果见 §4.2–§4.7。

## 0. 发布前需伙伴确认/提供

| 项目 | 当前状态 | 后续要做什么 |
|---|---|---|
| 正式包名 | **已发布**：`dsh-companion-suite@0.1.0`（2026-12-27）、`0.1.1`（2026-12-28）、`0.1.2`（2026-12-30）与 `0.2.0`（2026-12-30，时间 `2026-12-30T13:36:19.281Z`），unscoped、public；`latest=0.2.0` | 后续版本沿用 `dsh-companion-suite`；不要覆盖已发布版本号 |
| GitHub 账号（owner）与仓库名（repo） | **已确认并推送**：`youhuen/dsh-companion-suite`；`main` 含 0.1.0 发布提交 `c118503`、0.1.1 发布提交 `00af5f1`、0.1.2 发布提交 `f7746aad8f02e4a06997673a9dd72e23d9e5d7cf` 与之后的文档状态提交；annotated tag `v0.1.0`、`v0.1.1`、`v0.1.2`（tag 对象 `9e7b363f9a1e0017975457dd65ba0b71cf888ba4`）与 0.2.0 发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006`、annotated tag `v0.2.0`（tag 对象 `f26a1691170569d8ceffb26eed98fedf526c7a7f`）均已推送；发布后文档状态提交只追加到 `main`；仓库 `package.json` 的 `repository`/`homepage`/`bugs` 与 PR 模板均指向该仓库 | 后续版本沿用同一仓库、只追加 `main` 与新 tag；不要移动已发布的 `v0.1.0`/`v0.1.1`/`v0.1.2`/`v0.2.0` tag，不要使用 jx70、changjiang91、takboo 账号或原包名 |
| 仓库可见性 | **public**；默认分支 `main`；About 描述与 homepage 已更新为 0.2.0 能力；topics：`dsh-plugin`、`deepseek-harness`、`dsh-companion-suite`、`desktop-companion`、`netease-cloud-music`、`text-to-speech`、`voice-assistant`、`memory`、`ai-assistant` | 无需重复建仓 |
| 本机 git/gh 与 GitHub 凭据 | **本次用官方 Node + isomorphic-git 完成提交/推送**，并完成 GitHub CLI OAuth 设备授权（账号 `youhuen`，scope `read:user,repo`）；系统 PATH 仍无 `git`/`gh`，授权 token 仅存于本机受限文件，不在仓库/文档/聊天里 | 后续发行可继续用同一受限工具，或由伙伴配置正式 Git/gh；不得把浏览器登录当作命令行已授权 |
| npm 登录与发布凭据 | **0.1.0、0.1.1、0.1.2、0.2.0 发布均已完成；0.1.x 的临时凭据已删除失效；0.2.0 发布后其专用凭据按伙伴指示保留、未吊销删除。0.2.0 的专用凭据由伙伴 2026-12-30 创建并转交（账号 `youhuen`，名称 `dsh-companion-suite-0.2.0-20261230`，仅限 `dsh-companion-suite` 包读写、绕过 2FA、到期 2027-03-30）；全文只存于本机受限临时文件，发布时由程序从文件读取，不打印、不提交、不写进仓库/日志/文档；伙伴指示用完先留着，不吊销删除，临时文件可保留。** npm 网页登录账号 `youhuen`，`~/.npmrc` 是伙伴的网页登录会话；发布接口要求可发布的 2FA，网页会话直接调用发布返回 401。0.1.0/0.1.1/0.1.2 各临时创建过 1 个 7 天有效的 granular token，发布后均已在 npm 设置页删除并失效（复用 `pnpm whoami` 返回 401），0.1.x 的本机临时凭据文件已删除；0.1.2 发布用令牌名 `dsh-companion-suite-0.1.2-20261230`。 | 0.2.0 已仅使用伙伴给的本机临时文件凭据发布 `dsh-companion-suite@0.2.0`；按伙伴指示保留、未吊销删除，未输出明文、未写入仓库/日志/文档；0.2.0 之后如需发布由伙伴另行授权 |
| 正式发布动作 | 0.1.0 **已完成**：伙伴确认“继续发布”并授权发布凭据后执行 `npm publish`，registry 于 `2026-12-27T15:35:31.502Z` 记录 `0.1.0`。0.1.1 **已完成**：伙伴授权 GitHub 与 npm 更新后执行 `npm publish`，2026-12-28T11:45:07.835Z 记录 `0.1.1`。0.1.2 **已完成**：2026-12-30T12:24:03.604Z 记录 `0.1.2`，随后完成公共 registry 隔离安装与真实启动验收（§4.4.2）。0.2.0 **已完成**：2026-12-30 推送 GitHub 发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006` 与 annotated tag `v0.2.0`、发布 npm `0.2.0`（registry 时间 `2026-12-30T13:36:19.281Z`，`latest=0.2.0`）并创建 GitHub Release，随后完成公共 registry 隔离安装与真实启动验收（§4.5） | 后续版本沿用 §4.5 流程：先预检并复核 tarball 与版本，经伙伴授权后发布，并用 registry 实际元数据与验收输出回写 |
| 仓库创建满 1 天与投稿 | **已满足并已收录**：GitHub API 显示 `created_at=2026-12-27T14:54:00Z`；awesome-dsh-plugin PR [#27923](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923) 已于 2026-12-29 19:53:54 UTC 合并，条目已在上游 `main` 的 `data/plugins/youhuen__dsh-companion-suite.yml` | 0.2.0 条目描述的更新 PR [#28339](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/28339) 已提交（当前 open，仅改该条目 YAML，不重复开新投稿 PR）；公共市场站点重建/缓存与搜索可见性尚未单独核对 |
| npm 发布后 24 小时内可能被 pnpm 跳过 | 已知行为；0.1.0、0.1.1、0.1.2、0.2.0 验收均显式写版本号 | 文档读者安装时也建议显式写版本；`latest=0.2.0` 与 tarball 可下载已核对 |

## 1. 本地预检（已可执行，无需账号）

工作目录：套件仓库根目录（`dsh-companion-suite`，Node.js ≥ 22.19，pnpm 11.x）。

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm run test:upstream
pnpm run verify:licenses
pnpm pack --pack-destination dist   # 产出 dist/dsh-companion-suite-0.2.0.tgz
pnpm run verify:pack                # 解包核对真实 tarball：无 .git、密钥、个人路径、模型、受限美术
```

- 0.2.0 打包命令：`pnpm pack --pack-destination dist` 产出 `dist/dsh-companion-suite-0.2.0.tgz`；`pnpm pack` 的 tarball 清单、字节数与解包核对结果记录在 §4.5（最终 tarball 已发布到 npm）。
- 不要在仓库目录放 `.env`、Cookie、模型、个人音色、截图之外的私人文件；`pnpm run verify:pack` 会拦截常见项。
- 首次发布只需这一个套件包；`plugins/*` 是工作区私有子包，不单独发布。

## 2. 把本地代码推到公开仓库（0.1.0、0.1.1、0.1.2、0.2.0 发布提交与 tag 均已推送；以下为复现/后续步骤）

目标仓库：https://github.com/youhuen/dsh-companion-suite （已存在且公开，**不需要也不能再执行 `gh repo create`**）。本次环境没有 `git`/`gh`，实际用 isomorphic-git 完成下面等价操作（含 annotated tag、push、topics）；若使用标准 Git 工具，可在伙伴本人登录授权后执行：

```powershell
cd <套件目录>
git init -b main
git config user.name "youhuen"
git config user.email "<伙伴本人 GitHub 账号绑定的邮箱或 noreply 邮箱>"
git add .
git status                # 确认 node_modules、tarball、.env、个人文件未入库
git commit -m "feat: initial dsh-companion-suite 0.1.0"
git tag -a v0.1.0 -m "dsh-companion-suite 0.1.0"
git remote add origin https://github.com/youhuen/dsh-companion-suite.git
# 推之前先确认本机凭据属于本人账号：gh auth status（若用 gh）或 git push 时由 Git Credential Manager 弹出本人登录
git push -u origin main
git push origin v0.1.0
# 若已安装并登录 gh，可由伙伴本人给仓库加 topic：
gh repo edit youhuen/dsh-companion-suite --add-topic dsh-plugin --add-topic deepseek-harness
```

- 若没有 `gh`：可用 Git for Windows 自带的 Git Credential Manager 在首次 push 时选浏览器登录（必须是 `youhuen` 本人）；或在 GitHub 网页手动加 topic `dsh-plugin`。也可由伙伴本人提供已授权的本机 git 路径/环境给助手代跑本地提交，但云端推送仍需本人授权。
- `package.json` 已写入真实 `repository`/`homepage`/`bugs`，发布用 tarball 已包含这些字段；不要再用旧 tarball 覆盖发布。
- 当前状态：`refs/heads/main`、`refs/tags/v0.1.0`、`refs/tags/v0.1.1`、`refs/tags/v0.1.2`、`refs/tags/v0.2.0` 均已在 GitHub。0.1.0 发布提交 `c118503`、0.1.1 发布提交 `00af5f1dce6eba5b7abec867223b2b6c430379a6`（提交信息 `feat: player panel listen-along toggle + default on (0.1.1)`），annotated tag `v0.1.1`（tag 对象 `7412ff0368673ff38ceede90c57cd5c75098c58a`）指向该提交；0.1.2 发布提交 `f7746aad8f02e4a06997673a9dd72e23d9e5d7cf`（`chore: prepare dsh-companion-suite 0.1.2 release`），annotated tag `v0.1.2`（tag 对象 `9e7b363f9a1e0017975457dd65ba0b71cf888ba4`）已推送并经 GitHub API 核对指向该提交；0.2.0 发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006`（tree `df0370ae3b5097155c4a7f46fe222167040c8347`），annotated tag `v0.2.0`（tag 对象 `f26a1691170569d8ceffb26eed98fedf526c7a7f`）已推送并经 GitHub API 核对指向该提交；之后的文档状态更新只追加到 `main`，不改写已发布 tag。本机普通 `git push` 使用内置 libcurl 时可能无法连通 GitHub，0.2.0 发布提交/tag 通过 GitHub REST API（Git Data）创建并核对，之后 `git fetch` 成功对齐本地与远端；凭据不进仓库或文档。

## 3. 发布到 npm（0.1.0、0.1.1、0.1.2、0.2.0 均已完成；以下命令供复现/后续版本参考）

```powershell
npm whoami                          # 必须显示伙伴本人 npm 账号；不是本人就停
npm view dsh-companion-suite version # 若已存在/无权使用，停下来与伙伴确认自有 scope，不要抢占包名
npm publish .\dist\dsh-companion-suite-0.2.0.tgz --access public
```

- 发布前再次确认 tarball 是加入真实 `repository`（`youhuen/dsh-companion-suite`）后重新打的包，并核对 SHA256。本次实际用便携官方 Node/npm 运行；系统 PATH 默认仍可能没有 Node/npm。
- 首次发新包时 npm 可能先返回 `202`/`+ name@version` 并创建 `0.0.0-stage` 占位，几分钟后正式版本才出现；等待/重查：
  `npm view dsh-companion-suite@0.2.0 version dist.tarball dist.integrity`，确认 `dist-tags.latest` 指向 `0.2.0` 且 tarball URL 可下载。
- 0.1.0 发布时网页登录会话被 npm 以“需要 2FA 或带 bypass 2FA 的 granular token”拒绝；经伙伴确认，临时创建了 7 天有效、包读写权限的 granular token（当时该账号没有可发布 2FA，且未发布的新 unscoped 包只能选“所有套餐”）。发布成功后立即吊销并删除本机临时文件。**不要**把这一步当作常态；后续优先启用 2FA 或配置可信发布（Trusted Publishing）。
- 0.1.1 发布（2026-12-28）：网页会话仍被 401 拒绝；伙伴在 Edge 打开 npm 新建 granular token 页面并授权助手操控，助手用 CUA 创建了 7 天有效、绕过 2FA、仅限 `dsh-companion-suite` 软件包读写的令牌 `companion-suite-0.1.1-20261228`。用临时 npmrc（`:_authToken=${NPM_TOKEN}`，令牌只经环境变量传入）执行 `npm publish .\dist\dsh-companion-suite-0.1.1.tgz --access public`，返回 `+ dsh-companion-suite@0.1.1`；registry 随后出现 `0.1.1` 且 `latest=0.1.1`。发布后立即在 npm 设置页删除该令牌，并用其调用 `npm whoami` 得到 `E401 Unauthorized` 复核已失效；临时令牌文件与 npmrc 均已删除。
- 0.1.2 发布（2026-12-30）：发布前复核 npm 版本只有 `0.0.0-stage`、`0.1.0`、`0.1.1`（`latest=0.1.1`），尚无 `0.1.2`。伙伴在已登录的 Edge 页面重新授权创建临时凭据；助手用 CUA 填表生成 `dsh-companion-suite-0.1.2-20261230`（7 天有效、绕过 2FA、仅限 `dsh-companion-suite` 包读写、组织无权限），把令牌写入受限临时 npmrc、未在输出中打印。用随 DSH 附带的 Node/pnpm 在仓库执行 `pnpm publish dist/dsh-companion-suite-0.1.2.tgz --access public --tag latest --no-git-checks --registry https://registry.npmjs.org/`，退出码 0，输出 `+ dsh-companion-suite@0.1.2`。registry packument 随后记录 `time["0.1.2"]="2026-12-30T12:24:03.604Z"`、`dist-tags.latest="0.1.2"`。发布后在 npm 设置页删除该令牌，页面显示“删除了 1 个令牌”且列表为空；再用它调用 `pnpm whoami` 返回 `401 Unauthorized`。临时 `.npmrc` 文件已删除，验证日志无令牌残留；未触碰用户浏览器登录态或其他账号配置。
- 0.2.0 发布（2026-12-30，已完成）：凭据为伙伴 2026-12-30 创建的专用 granular token（名称 `dsh-companion-suite-0.2.0-20261230`，账号 `youhuen`，仅限 `dsh-companion-suite` 包读写、绕过 2FA、到期 2027-03-30；见 §0），由程序从本机受限临时文件读入环境变量 `NPM_TOKEN`，经临时 npmrc 占位符传给随 DSH 附带的 Node/pnpm，未打印明文。执行 `pnpm publish dist/dsh-companion-suite-0.2.0.tgz --access public --tag latest --no-git-checks --registry https://registry.npmjs.org/`（cwd 仓库），退出码 0；registry 记录发布时间 `2026-12-30T13:36:19.281Z`、`latest=0.2.0`、shasum `2579738773f9b5148dc5808ca6ed954b8ffdaf16`、integrity `sha512-QLIir9Ui8H4zjZLVx0qyddwtw4bkhdKUTtM07r4ZyMpfJSL21AKBdYTvRFouG3cRMt7gHhz0k5EdOpvUm/LPDQ==`（详见 §4.5）。发布后按伙伴指示保留该凭据与临时文件，不吊销、不删除；凭据内容未写入仓库/日志/文档。

## 4. 发布后干净安装验收（npm 版本）

```powershell
# 用独立的 DSH_HOME/测试 profile，不要动正在用的 desktop profile
$env:DSH_HOME = "<隔离目录>\dsh-verify-home"   # 示例隔离目录，按 DSH 实际支持的环境变量/参数确认
dsh plugin --profile suite-npm-verify add dsh-companion-suite@0.2.0
dsh-companion-suite-doctor --profile suite-npm-verify
dsh --profile suite-npm-verify --dump-config      # 看组合树是否含六个宿主行插件且无冲突
```

验收要点：registry 实际装的版本 = 被测版本（0.2.0 实测为 `0.2.0`）；配置中出现 `companion-suite-cloudmusic`、`companion-suite-dialogue`、`companion-suite-dfy-voice`、`companion-suite-whale-memory`、`companion-suite-whale-town-viewer`、`companion-suite-daily-progress` 六个宿主行；旧 `cloudmusic-player`/`dialogue-viewer` 等旧 id 未启用；doctor 无致命错误；真实 DSH 启动不崩；`cloudmusic_player` 工具只有一套；卸载/禁用后不删数据。把实际输出记入本手册的验收节（0.2.0 见 §4.5，0.1.2 见 §4.4.2）。

### 4.1 本地 tarball 实装记录（2026-12-27，已完成）

环境：本机 DSH `0.3.0-rc.5`、runtime Node `v24.22.3`、pnpm `11.28.5`；**没有触碰正在用的 `desktop` profile**，使用一个独立的临时 `DSH_HOME`。本机 `dsh` 不在 PATH，用 Electron 的 Node 模式执行 asar 内 CLI（普通安装环境可直接用 `dsh` 命令；下面尖括号路径请换成你本机的实际位置）：

```powershell
$env:DSH_HOME = '<隔离测试目录>'               # 临时目录，测完可整体删除
$env:ELECTRON_RUN_AS_NODE = '1'
$exe = '<DSH 安装目录>\DeepSeek Harness.exe'
$bin = '<DSH 安装目录>\resources\app.asar\dsh\node_modules\@deepseek-ai\dsh\lib\bin.js'
# 1) 从随 DSH 附带的 web 模板新建空 profile（生成 @deepseek-ai/dsh-base + @deepseek-ai/dsh-web-app）
& $exe $bin --profile suite-e2e-web --from-default-profile web --dump-config
# 2) 用本地 tarball 实装
& $exe $bin plugin --profile suite-e2e-web add <套件目录>\dist\dsh-companion-suite-0.1.0.tgz
# 3) 只读检查与组合树
& node bin\doctor.mjs --profile suite-e2e-web
& $exe $bin --profile suite-e2e-web --dump-config
# 4) 真实启动（仅绑定回环地址；测完停止该隔离进程）
& $exe $bin --profile suite-e2e-web --no-open --port <端口> --host 127.0.0.1
```

实际结果：

- `plugin add` 成功，pnpm 安装 23 个包；隔离 profile 的 `package.json` 依赖指向本地 tarball，`dsh.profile.bundles` 同时含 web 模板与 `dsh-companion-suite`。
- `--dump-config` 退出码 0，组合树含 `companion-suite-cloudmusic`（`./plugins/cloudmusic/index.js`，带配置）与 `companion-suite-dialogue`（`./plugins/dialogue/lib/index.js`）。干净环境里对旧 id 的兜底抑制会打印 `dsh: [dsh-companion-suite] patch: entry "cloudmusic-player" not found` / `"dialogue-viewer" not found` 两条非阻断警告，不影响启动；旧插件已安装时这两条由其真实条目接管。
- doctor 退出码 0：未检测到旧 `dsh-cloudmusic-player`/`dsh-dialogue-viewer`，已安装套件，未发现阻断性冲突。
- 实际启动隔离 web profile 后，本机回环端口返回 200；页面注入的两个客户端模块清单同时出现 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`；`GET /api/cloudmusic-player/state` 与 `GET /api/cloudmusic-player/health` 返回 200（只读探测本机网易云客户端当前状态，`transport: connection.fetch`）。随后停止该隔离进程。
- 卸载安全：在隔离 `suite-e2e` profile 中预置两个哨兵数据文件后执行 `plugin --profile suite-e2e remove dsh-companion-suite`，退出码 0；依赖与 bundle 项移除、profile 的 `node_modules\dsh-companion-suite` 不再存在，两个哨兵文件原样保留。没有访问或删除任何正式数据目录。
- 最终重新打包后又在一个全新的隔离 web profile 实装核对：`plugin add` 与 `--dump-config` 退出码 0，组合树同时含 `companion-suite-cloudmusic` 与 `companion-suite-dialogue`，doctor 退出码 0，无阻断性冲突。
- 边界：这轮只验证了本地 tarball 的安装/激活/只读路由与卸载保留数据；未用真实账号执行点歌/推荐/陪听写入操作（这些由离线注入测试覆盖），未进行图形界面逐项点击回归。公共 npm 版本的实装见下节。

### 4.2 公共 npm 0.1.0 干净安装验收（2026-12-27，已完成）

- 使用全新的独立 `DSH_HOME`（与正在用的 `desktop` profile 分离），通过随 DSH 附带的 web 模板新建 `suite-public-1227`，并把 npm 用户配置指向不含任何凭据的临时空配置；执行 `plugin add dsh-companion-suite@0.1.0` 从公共 `https://registry.npmjs.org/` 实装，退出码 0。profile 依赖为 `dsh-companion-suite: 0.1.0`，`dsh.profile.bundles` 包含 `dsh-companion-suite`；锁文件解析的包版本为 `0.1.0`、integrity 为 `sha512-eDVOV8y2aNa9Dq5bSmru3OvCBoFK0OyIHXHnxPIzgDeTYEpEo6mUqJsmBClgJ2yBgYcrD0lQDSsXwTBHJT5wIQ==`，与 registry 发布元数据一致。
- `--dump-config` 退出码 0，输出 51768 字节；组合树含 `companion-suite-cloudmusic`（指向隔离 profile 内 `node_modules/dsh-companion-suite/plugins/cloudmusic/index.js`）与 `companion-suite-dialogue`（指向 `.../plugins/dialogue/lib/index.js`）。stderr 仅有两条干净环境下预期的非阻断提示：`patch: entry "cloudmusic-player" not found`、`patch: entry "dialogue-viewer" not found`。
- `dsh-companion-suite-doctor --profile suite-public-1227` 退出码 0：Node `24.22.3` 满足要求、未检测到旧插件、已安装套件 `0.1.0`、未发现阻断性冲突。
- 装后元数据：`dsh-companion-suite@0.1.0`，license `AGPL-3.0-or-later`，repository `git+https://github.com/youhuen/dsh-companion-suite.git`；包内含 `bin`、`docs`、`licenses`、`plugins`、`scripts`、`test` 与来源/许可文档。
- registry 公开记录：发布时间 `2026-12-27T15:35:31.502Z`，dist shasum `e04c3de990b79d2a27525871f611e8c8bedf934f`，`latest=0.1.0`。npm 首次建档时自动产生的 `0.0.0-stage` 占位仍列在旧版本列表里，不是可用的套件发行版，安装请明确写 `@0.1.0`。
- 边界：公共 npm 版本完成了真实下载、安装、组合配置与 doctor 验收；没有对该隔离新 profile 再做浏览器启动/逐项点击回归。此前同一份代码的本地 tarball 已做隔离启动、客户端模块列出与只读路由探测，联网写入路径由离线注入测试覆盖。发布后的文档状态提交不包含在不可变的 npm 0.1.0 tarball 中，npm 页面上的 README 为发布时快照。

### 4.3 公共 npm 0.1.1 干净安装验收（2026-12-28，已完成）

- registry 公开记录：`dsh-companion-suite@0.1.1` 发布时间 `2026-12-28T11:45:07.835Z`（北京时间 19:45:07）；`dist-tags.latest=0.1.1`；dist shasum `6ce672c8c85c0f84e988faf03127717e4d4c9076`，integrity `sha512-6SCr8toFjfKdyYZqjbIAkkF4h7C8Jmxo/gZYQ5iWqAOzalpdzTmMfXnEnCoUqy+9EaCqlfq78h9C/5EY/JcYog==`，tarball `https://registry.npmjs.org/dsh-companion-suite/-/dsh-companion-suite-0.1.1.tgz`（包大小 657.0 kB，85 个文件，unpacked 1456183 字节）。
- 隔离安装：使用全新的独立 `DSH_HOME`（独立于正在用的 `desktop` profile 的隔离目录 `<隔离目录>\dsh-home`），用随 DSH 附带的 web 模板新建 `suite-public-1228`，npm 用户配置指向空的临时配置、registry 指向公共 `https://registry.npmjs.org/`。新 shell 的 PATH 默认没有 pnpm，因此用 `.dsh\dsh-runtimes\dsh-primary-runtime\dependencies` 里的 Node `24.22.3` 与 pnpm `11.28.5` 提供了临时 `pnpm.cmd` shim（仅 PATH 注入，不改系统配置）。`plugin add dsh-companion-suite@0.1.1` 退出码 0：pnpm 从公共 registry 新下载套件 tarball 1 个、复用本机全局 store 里的依赖 22 个（共 23 包）；profile `dependencies` 为 `dsh-companion-suite: 0.1.1`，`dsh.profile.bundles` 含 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`dsh-companion-suite`；`pnpm-lock.yaml` 解析版本 `0.1.1`、integrity `sha512-6SCr8toFjfKdyYZqjbIAkkF4h7C8Jmxo/gZYQ5iWqAOzalpdzTmMfXnEnCoUqy+9EaCqlfq78h9C/5EY/JcYog==`，与 registry 发布元数据一致。装后包内 `package.json` 为 `dsh-companion-suite@0.1.1`、license `AGPL-3.0-or-later`；`plugins/cloudmusic` 内含 `lib/listen-route.mjs`、`test/listen-route.test.mjs`，`lib/listen.mjs` 的默认开启逻辑、`index.js` 的 `ROUTES.listen` 与 `client.js` 的「陪听 · 开/关」文案均在包内。
- `doctor` 退出码 0：`Node.js 24.22.3` 满足要求（>= 22.19.0），未检测到旧插件 `dsh-cloudmusic-player`/`dsh-dialogue-viewer`，已安装 `dsh-companion-suite`（声明版本 `0.1.1`），未发现阻断性冲突。
- `--dump-config` 退出码 0，输出 53092 字节：组合树含 `companion-suite-cloudmusic` 与 `companion-suite-dialogue` 两个宿主行；stderr 仅有干净环境下预期的两条非阻断提示 `dsh: [dsh-companion-suite] patch: entry "cloudmusic-player" not found`、`"dialogue-viewer" not found`。
- 边界：公共 npm 的 0.1.1 完成了真实下载、安装、锁文件完整性核对、组合配置与 doctor 验收；没有对这个隔离新 profile 再做图形界面的逐项点击回归。界面按钮与工具状态双向同步是在发布前同一份代码的桌面版 DSH 上实测（按钮点击→工具 `listen_status` 变为关闭/开启；工具 `listen_off`/`listen_on`→约 2 秒轮询后按钮变灰/高亮），联网写入路径由离线注入测试覆盖。本节的发布后文档状态提交只进 GitHub，不包含在不可变的 npm 0.1.1 tarball 中；npm 页面上的 0.1.1 README/CHANGELOG 是发布前打包时的快照文字。

### 4.4 DSH 0.4.0-rc.2 兼容验收与 0.1.2 发布验收（2026-12-30）

#### 4.4.1 发布前 DSH `0.4.0-rc.2` 隔离兼容验收（已完成，被测 tarball：0.1.1）

- 目的：DSH 更新到 `0.4.0-rc.2` 后，本机桌宠与语音扩展因第三方兼容性暂未加载，伙伴要求检查并更新套件；本项只做套件自身的隔离兼容验收，**未触碰正在用的 `desktop` profile**，也未把本机桌宠/语音的私有配置或补丁放进套件。
- 环境：本机 DSH `0.4.0-rc.2`（asar 内 CLI `dsh 0.4.0-rc.2`）、runtime Node `v24.22.3`、pnpm `11.28.5`；独立 `DSH_HOME` 为 `<隔离目录>\dsh-home`，空 npm 配置 `empty-npmrc`，registry 指向 `https://registry.npmjs.org/`；用随 DSH 附带的 web 模板新建 `suite-local-1230` profile。
- `plugin add <套件目录>/dist/dsh-companion-suite-0.1.1.tgz` 退出码 0：pnpm 安装依赖（复用本机 store），锁文件与 profile 依赖指向本地 `0.1.1` tarball；`dsh.profile.bundles` 同时含 base、web-app 与 `dsh-companion-suite`。
- `dsh-companion-suite-doctor --profile suite-local-1230` 退出码 0：Node `24.22.3` 满足要求，未检测到旧 `dsh-cloudmusic-player`/`dsh-dialogue-viewer`，已安装套件，未发现阻断性冲突。
- `--dump-config` 退出码 0：组合树含 `companion-suite-cloudmusic` 与 `companion-suite-dialogue` 两个宿主行；stderr 仅有干净环境预期的 `patch: entry "cloudmusic-player" not found` 与 `patch: entry "dialogue-viewer" not found` 两条非阻断提示。
- 隔离实例真实启动（仅绑定 `127.0.0.1` 随机指定端口、`--no-open`）成功：裸请求返回 401，带临时 token 登录后页面 200（53049 字节），HTML 同时列出 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`；带会话 Cookie 只读请求 `GET /api/cloudmusic-player/state` 返回 200（`ok:true`，本机网易云客户端连接正常）与 `GET /api/cloudmusic-player/health` 返回 200。随后停止隔离实例。
- 结论与边界：套件 0.1.1 tarball（即 0.1.2 的功能代码）在 DSH `0.4.0-rc.2` 上完成真实下载自本地 tarball 安装、组合配置、doctor、真实启动、客户端模块加载与只读路由验收；未做实机点歌/推荐/陪听等联网写入与 GUI 逐项点击，联网路径沿用离线注入测试覆盖。本项**不修改** `engines.dsh` 声明（仍为 `>=0.3.0-rc.4 <0.4.0`）与依赖锁定；`@takboo/dsh-coopanion` 仍只作为锁定 npm 依赖 `0.4.27`，其在本机 profile 的兼容豁免属于伙伴个人环境，不是套件内容。
- 证据文件（仅本机，不随包）：本机独立验收目录的 `logs` 子目录下的安装、doctor、dump-config 与启动/路由日志；正文不记录临时登录 token。

#### 4.4.2 0.1.2 本地预检与公共 npm 干净安装验收（2026-12-30，已完成）

- 2026-12-30 本地预检：根目录测试 34 项、`plugins/cloudmusic` 165 项全部通过；`verify:licenses` 通过；`pnpm pack` 产出 `dist/dsh-companion-suite-0.1.2.tgz`；`verify:pack` 通过：85 个文件、打包大小 663932 字节（约 663.9 kB）、unpacked 1474284 字节，SHA256 `e01ad305a0a2c205e8e7f866c87d2a1632b3a65ccbc51d712b6498ed4102214d`，shasum `26a32ad8ecf045d024a9592348448a44168bf32c`，integrity `sha512-Thnv2ujYVf63NmpEYph6Plij2AvEa3oonsCuzAdUNuSsiD+7AnOyLfH+nPWnuFfwgkmkYKtm/bJR4GqmdvTVKQ==`；未打包 `.git`、密钥、个人路径、模型或受限美术。
- 发布：2026-12-30 经伙伴明确授权创建临时 bypass-2FA granular token（仅 `dsh-companion-suite` 包读写、7 天到期）执行发布，退出码 0。registry packument 记录 `0.1.2` 发布时间 `2026-12-30T12:24:03.604Z`（北京时间 20:24:03）、`dist-tags.latest=0.1.2`、shasum `26a32ad8ecf045d024a9592348448a44168bf32c`、integrity `sha512-Thnv2ujYVf63NmpEYph6Plij2AvEa3oonsCuzAdUNuSsiD+7AnOyLfH+nPWnuFfwgkmkYKtm/bJR4GqmdvTVKQ==`（与本地 tarball 一致）；tarball `https://registry.npmjs.org/dsh-companion-suite/-/dsh-companion-suite-0.1.2.tgz` HEAD 返回 HTTP 200。发布后已在 npm 设置页删除该令牌，页面确认“删除了 1 个令牌”、列表为空，复用 `pnpm whoami` 返回 401；本机临时凭据文件已删除，日志扫描无令牌残留。
- 公共 npm 验收：使用全新独立 `DSH_HOME`（与正在用的 `desktop` 及发布前兼容验收 home 分离）、空 npm 配置和公共 `https://registry.npmjs.org/`，从内置 web 模板新建干净 profile `suite-public-web-1230`，执行 `plugin add dsh-companion-suite@0.1.2` 退出码 0：pnpm 解析套件 0.1.2，profile 依赖为 `dsh-companion-suite: 0.1.2`，bundle 同时含 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`dsh-companion-suite`；装后包内 `package.json` 为 `dsh-companion-suite@0.1.2`、license `AGPL-3.0-or-later`、`engines.dsh` 仍为 `>=0.3.0-rc.4 <0.4.0`，`pnpm-lock.yaml` 中版本 `0.1.2`、integrity `sha512-Thnv2ujYVf63NmpEYph6Plij2AvEa3oonsCuzAdUNuSsiD+7AnOyLfH+nPWnuFfwgkmkYKtm/bJR4GqmdvTVKQ==` 与 registry 完全一致，依赖锁定含 `@takboo/dsh-coopanion@0.4.27`；安装包含 `lib/listen-route.mjs`、`test/listen-route.test.mjs`、`client.js` 等预期文件。
- 在隔离 `DSH_HOME` 执行随包 `bin/doctor.mjs --profile suite-public-web-1230`：退出码 0，Node.js `24.22.3` 满足 `>=22.19.0`，未检测旧 `dsh-cloudmusic-player`/`dsh-dialogue-viewer`，已安装 `dsh-companion-suite` 声明版本 `0.1.2`，结论“未发现阻断性冲突”。`--profile suite-public-web-1230 --dump-config` 退出码 0（51737 字节），组合树含 `companion-suite-cloudmusic`（指向已装插件）与 `companion-suite-dialogue`；stderr 仅有干净环境预期的两条非阻断提示 `patch: entry "cloudmusic-player" not found` / `"dialogue-viewer" not found`。
- 隔离实例真实启动（`--no-open --port 0`，只绑定回环地址）成功：带临时登录 token 访问根路径返回 303 并设置 HttpOnly 会话 Cookie；带 Cookie 的首页返回 200（53049 字节），页面引导数据中 `dsh-companion-suite-cloudmusic` 与 `dsh-companion-suite-dialogue` 均为 true，旧 `cloudmusic-player`/`dialogue-viewer` 均为 false；带 Cookie 只读请求 `GET /api/cloudmusic-player/health` 返回 200（646 字节，`ok:true`），`GET /api/cloudmusic-player/state` 返回 200（817 字节，`ok:true`）。验收后已停止隔离实例，未改动正在用的 `desktop` profile；本段不记录临时登录 token。
- 边界：公共 npm 0.1.2 完成真实下载、锁文件完整性核对、doctor、组合配置、真实启动、客户端模块与只读路由验收；未在隔离 profile 做实机点歌/推荐/陪听写入或 GUI 逐项点击，联网写入路径由离线注入测试覆盖。GitHub Release 尚未创建。
- GitHub：0.1.2 发布提交 `f7746aad8f02e4a06997673a9dd72e23d9e5d7cf` 与 annotated tag `v0.1.2`（tag 对象 `9e7b363f9a1e0017975457dd65ba0b71cf888ba4`）已推送并经 GitHub API 核对；发布后的文档状态提交只追加到 `main`，不改写已发布 tag 或 npm 快照，不出现在不可变的 0.1.2 tarball 中。

### 4.5 0.2.0 预检、发布与验收（2026-12-30，已完成）

- 2026-12-30 发布前预检（已完成）：根目录 9 个测试文件全部通过（57 项），`plugins/cloudmusic` 测试 165 项全部通过；`verify:licenses` 通过；`pnpm pack` 产出 `dist/dsh-companion-suite-0.2.0.tgz`；`verify:pack` 通过：111 个文件，必需文件 55 项齐全，图片仅白名单内 4 个，未发现 `.git`/密钥/个人路径/模型/受限美术。最终 tarball 的字节数、SHA256/shasum/integrity 与 registry 元数据在打包发布后记录于发布提交/发布后状态提交。
- 2026-12-30 隔离本地 tarball 验收（已完成，被测 tarball 为最终打包产物）：使用独立 `DSH_HOME`（`<隔离目录>\dsh-home`，与正在用的 `desktop` profile 分离），从随 DSH 附带的 web 模板新建干净 profile `suite-local-0200c`；`plugin add` 退出码 0，profile 依赖指向本地 0.2.0 tarball，`dsh.profile.bundles` 同时含 base、web-app 与 `dsh-companion-suite`。`bin/doctor.mjs --profile suite-local-0200c` 退出码 0：Node `24.22.3` 满足要求、未检测到旧插件、已安装 0.2.0、无阻断性冲突。`--dump-config` 退出码 0（53479 字节），组合树含六个 `companion-suite-*` 宿主行：`companion-suite-cloudmusic`、`companion-suite-dialogue`、`companion-suite-dfy-voice`、`companion-suite-whale-memory`、`companion-suite-whale-town-viewer`、`companion-suite-daily-progress`；stderr 仅有干净环境下预期的六条非阻断提示 `patch: entry "cloudmusic-player" / "dialogue-viewer" / "dfy-voice" / "whale-memory" / "whale-town-viewer" / "daily-progress" not found`。隔离实例真实启动（`--no-open --port 0 --host 127.0.0.1`）：裸请求 401，带临时 token 请求返回 303 并设置 HttpOnly 会话 Cookie，带 Cookie 访问首页返回 200（53301 字节），页面同时列出 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`（旧 `cloudmusic-player`/`dialogue-viewer` 客户端不在清单中）；带 Cookie 只读请求 `GET /api/cloudmusic-player/health` 与 `GET /api/cloudmusic-player/state` 均返回 200（`ok:true`）。验收后已停止隔离实例，未改动正在用的 `desktop` profile，本节不记录临时登录 token。
- 最终 tarball 与本地预检复核（2026-12-30）：移除文档内的预检字节数后重打最终包，`dist/dsh-companion-suite-0.2.0.tgz` 为 **111 个文件、744168 字节（约 744.2 kB）、unpacked 1731760 字节（约 1731.8 kB）**；SHA256 `ef58906152eceda69694a7a8a129a83741ec375c627d0e0ff1d4ef324f5fadac`，shasum `2579738773f9b5148dc5808ca6ed954b8ffdaf16`，integrity `sha512-QLIir9Ui8H4zjZLVx0qyddwtw4bkhdKUTtM07r4ZyMpfJSL21AKBdYTvRFouG3cRMt7gHhz0k5EdOpvUm/LPDQ==`。根目录 9 个测试文件 57 项、`plugins/cloudmusic` 165 项、`verify:licenses`、`verify:pack` 全部通过；必需文件 55 项齐全，图片仅白名单内 4 个，未发现 `.git`/密钥/个人路径/模型/受限美术。最终 tarball 在全新的隔离 `DSH_HOME`（`profile suite-local-0200c`）再次实装、doctor、组合树、回环启动与只读路由验收（结果同下条），之后未再修改打包内容。
- 2026-12-30 发布：伙伴经临时转交提供专用 granular token `dsh-companion-suite-0.2.0-20261230`（账号 `youhuen`，仅 `dsh-companion-suite` 包读写、绕过 2FA、到期 2027-03-30）；发布程序只从本机受限临时文件读入环境变量，不打印明文、不写入仓库/日志/文档。以随 DSH 附带的 Node/pnpm 执行 `pnpm publish dist/dsh-companion-suite-0.2.0.tgz --access public --tag latest --no-git-checks --registry https://registry.npmjs.org/`，退出码 0。registry 实际记录：发布时间 `2026-12-30T13:36:19.281Z`（北京时间 21:36:19）、`dist-tags.latest=0.2.0`、shasum `2579738773f9b5148dc5808ca6ed954b8ffdaf16`、integrity `sha512-QLIir9Ui8H4zjZLVx0qyddwtw4bkhdKUTtM07r4ZyMpfJSL21AKBdYTvRFouG3cRMt7gHhz0k5EdOpvUm/LPDQ==`、fileCount 111、unpackedSize 1731760；从公共 registry 下载的 tarball 为 744168 字节，SHA256、SHA1、sha512 与本地最终包逐项一致，`version` 元数据 HTTP 200。按伙伴指示，发布用 token 与临时文件暂保留、未吊销删除。首次 `GET /dsh-companion-suite` 在发布后数分钟内仍返回缓存的旧 packument（`latest=0.1.2`、`versions` 无 0.2.0），以 `?write=true` 权威读与 `GET /dsh-companion-suite/0.2.0`（HTTP 200）复核确认已生效；未把缓存旧值当作未发布或重复发布。
- 公共 registry 隔离验收（2026-12-30，已完成）：使用全新独立 `DSH_HOME`（`<隔离目录>\dsh-home`，与正在用的 `desktop` profile 分离）、空 npm 配置与公共 `https://registry.npmjs.org/`，从 web 模板新建干净 profile `suite-public-0200`；`plugin add dsh-companion-suite@0.2.0` 退出码 0，pnpm 解析套件 0.2.0 并新下载 1 个 tarball、复用本机 store 依赖 22 个（共 23 包）。profile `dependencies` 为 `dsh-companion-suite: 0.2.0`，bundles 同时含 base、web-app 与 `dsh-companion-suite`；`pnpm-lock.yaml` 解析版本 `0.2.0`、integrity 与 registry 一致，且无本地临时路径引用。装后包内 `package.json` 为 `dsh-companion-suite@0.2.0`、license `AGPL-3.0-or-later`、`engines.dsh` 仍为 `>=0.3.0-rc.4 <0.4.0`，含 `lib/mute-gate.js` 等新增文件，`@takboo/dsh-coopanion` 仍只作为锁定依赖 `0.4.27`。`bin/doctor.mjs --profile suite-public-0200` 退出码 0：Node `24.22.3` 满足要求、未检测到旧插件、已安装 0.2.0、无阻断性冲突。`--dump-config` 退出码 0（53521 字节），组合树含六个 `companion-suite-*` 宿主行：`companion-suite-cloudmusic`、`companion-suite-dialogue`、`companion-suite-dfy-voice`、`companion-suite-whale-memory`、`companion-suite-whale-town-viewer`、`companion-suite-daily-progress`；stderr 仅有干净环境下预期的六条非阻断提示 `patch: entry "cloudmusic-player" / "dialogue-viewer" / "dfy-voice" / "whale-memory" / "whale-town-viewer" / "daily-progress" not found`。隔离实例真实启动（`--no-open --port 0 --host 127.0.0.1`）：裸请求返回 401；带临时 token 返回 303 并设置 HttpOnly 会话 Cookie；带 Cookie 首页 200（53301 字节），页面引导数据中 `dsh-companion-suite-cloudmusic` 与 `dsh-companion-suite-dialogue` 客户端均为 true，旧 `cloudmusic-player`/`dialogue-viewer` 均为 false；带 Cookie 只读请求 `GET /api/cloudmusic-player/health`（645 字节）与 `GET /api/cloudmusic-player/state`（824 字节）均 HTTP 200 且 `ok:true`。验收后停止隔离实例，未改动正在用的 `desktop` profile，不记录临时登录 token。边界：未在隔离 profile 做实机点歌/推荐/陪听等联网写入与 GUI 逐项点击，联网写入路径由离线注入测试覆盖；0.2.0 的静音闸门与本地私有语音层属于可选脚本/个人环境补丁，未改动本机现有 profile。
- GitHub 发布与仓库状态（2026-12-30，已完成）：本地与远端一致指向发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006`（tree `df0370ae3b5097155c4a7f46fe222167040c8347`，提交信息含 0.2.0 发布说明）与 annotated tag `v0.2.0`（tag 对象 `f26a1691170569d8ceffb26eed98fedf526c7a7f`，peeled commit 同上）。本机普通 `git push` 曾因 libcurl 连接 GitHub ECONNRESET 超时失败，实际改用仓库外临时脚本经 GitHub REST API（Git Data）创建等价发布提交与 tag 并推送 `refs/heads/main`、`refs/tags/v0.2.0`，经 GitHub API 与随后成功的 `git fetch` 双向核对；本地早期不同提交/本地 tag 已被远端真值对齐替换。GitHub Release [`v0.2.0`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.0) 已创建（release id `503984278`，非草稿、非预发布，创建于 `2026-12-30T13:38:55Z`，含 0.2.0 说明与 npm 元数据，无额外附件）。仓库 About：description 更新为 0.2.0 六插件能力说明，homepage 设为 `https://www.npmjs.com/package/dsh-companion-suite`；topics 经 GET 复核为 9 个：`dsh-plugin`、`deepseek-harness`、`dsh-companion-suite`、`desktop-companion`、`netease-cloud-music`、`text-to-speech`、`voice-assistant`、`memory`、`ai-assistant`。
- awesome-dsh-plugin 条目更新（2026-12-30）：上游 `data/plugins/youhuen__dsh-companion-suite.yml` 的 description 更新通过 fork `youhuen/awesome-dsh-plugin` 新分支 `update/youhuen-dsh-companion-suite-0.2.0`（commit `35c53677f681fcb3d868c8584eb1f8637411631c`，仅改 en/zh 两行）提交 PR [#28339](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/28339)。截至 2026-12-30 21:46（UTC+8）复核：PR `open`、`merged=false`、`draft=false`、`mergeable=true`、`mergeable_state="clean"`；2 条 check-run 均已 `completed` 且 `success`：`check`（2026-12-30T13:42:07Z 开始、13:44:09Z 完成）与 `Submission gate`（13:46:01Z 完成，结论“No new entries; 1 modified”并提示该 PR 改写 1 个已有条目 `youhuen__dsh-companion-suite`）；0 条 review/comment，**CI 已通过，尚待维护者审阅合并**；合并前不修改生成 README、不重复开 PR。公共市场站点的数据重建/缓存与界面搜索可见性仍未单独核对。
- 发布后的文档状态提交只追加到 GitHub `main`，不改写已发布 tag 或 npm 快照，不出现在不可变的 0.2.0 tarball 中；npm 页面上的 README/CHANGELOG 是发布前打包时的快照文字。

### 4.6 0.2.1 预检、发布与公共 npm 隔离验收（2026-12-31，已完成）

- 2026-12-31 发布前预检（已完成）：根目录测试 10 个文件 67 项（新增 `test/autospeak.test.mjs` 10 项）全部通过；`plugins/cloudmusic` 测试 165 项全部通过；`extras/coopanion-xmas-outfit` 测试 3 项全部通过；`verify:licenses` 通过（lockfile 22 个依赖包与账本一致）；`pnpm pack` 产出 `dist/dsh-companion-suite-0.2.1.tgz`；`verify:pack` 通过：112 个文件、必需文件齐全，未打包 `.git`/密钥/个人路径/模型/受限美术/`extras`。本地最终 tarball 为 **760,627 字节、unpacked 1,783,192 字节、112 个文件**，SHA256 `a73807ce9115d5623cb222ee00f207637a3ef30f967a1ad3cd0a569e9e2a54d7`、shasum `d78224a4ff55b11dc5b8eae9507c1ebc7b247d83`、integrity `sha512-4I+jl35pE+gzoepiuuUMrBp0vUyxAfe3nsi1siyNw3/Vr55oIpBZwscUMC0iJ6cScWRbwpqpOzYMRt1MMbSukg==`。
- 变更范围（与 0.2.0 对比）：`plugins/dfy-voice/autospeak.js` 新增分句流水线（默认 `streamChunks:true`）与可选 GPT-SoVITS 预热（`prewarm` 默认 `false`），并把桌宠 `pet_say` 成功弹出的气泡文本接入自动朗读（`extractPetSaySpeech`）；`plugins/dfy-voice/index.js` 默认值与配置 schema 同步；README/CHANGELOG/测试同步；`extras/coopanion-xmas-outfit/` 与 `extras/coopanion-mouse-guard/` 作为独立附件只在 GitHub 仓库/Release 提供，不进 npm tarball；根包与 `plugins/cloudmusic`、`plugins/dfy-voice`、`plugins/daily-progress`、`plugins/whale-memory`、`plugins/whale-town-viewer` 的 `package.json` 版本为 `0.2.1`（`plugins/dialogue` 保持 `0.1.0`）。语音输入 ASR 未改动。
- 2026-12-31 发布到公共 npm（已完成）：使用伙伴提供的现有 granular token（仅从本机受限临时文件 `<本机受限临时目录>\dsh-npm-handoff-0.2.0\npm-token.txt` 读入环境变量，经临时 `npmrc-publish` 的 `${NPM_TOKEN}` 引用；未打印明文、未写入仓库/日志/文档；按伙伴指示保留未吊销），`pnpm publish` 退出码 0。registry 实际记录发布时间 `2026-12-31T12:07:34.061Z`（北京时间 20:07:34）、`dist-tags.latest=0.2.1`、shasum `d78224a4ff55b11dc5b8eae9507c1ebc7b247d83`、integrity `sha512-4I+jl35pE+gzoepiuuUMrBp0vUyxAfe3nsi1siyNw3/Vr55oIpBZwscUMC0iJ6cScWRbwpqpOzYMRt1MMbSukg==`、`unpackedSize=1783192`、`fileCount=112`。发布初期 packument 缓存仍显示旧 `latest=0.2.0`、无版本端点 404、直连 tarball URL 也被缓存为 404；经等待与权威查询，20:07:50 起 `latest=0.2.1` 且 `/dsh-companion-suite/0.2.1` HTTP 200，20:10:13 起直连 tarball HEAD 200；期间未重复发布。从公共 registry 下载的 tarball 为 760,627 字节，SHA256 `a73807ce9115d5623cb222ee00f207637a3ef30f967a1ad3cd0a569e9e2a54d7`、SHA1 `d78224a4ff55b11dc5b8eae9507c1ebc7b247d83` 与本地最终包一致。
- GitHub 发布与 Release 附件（已完成，2026-12-31 核对）：发布提交 `f42f14c6a08e77871c99d19528acfd6933c2ad04` 已推送 `main` 并经 API 核对；annotated tag `v0.2.1`（tag 对象 `05eef2d216340ac2ecfa0706a606789e195b583f`）已推送；GitHub Release [`v0.2.1`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.1) id `505312865` 已发布（`published_at=2026-12-31T12:04:58Z`，非草稿、非预发布）。两个附件状态均 `uploaded`、摘要与本地一致：`dsh-coopanion-xmas-outfit-0.2.31.zip`（6,436,653 字节，sha256 `d38fffb153577d23f8ff41f7daf06fac141fe7db9f87e0699efd0d8110515294`）、`dsh-coopanion-mouse-guard-0.2.1.zip`（80,796 字节，sha256 `86e89c3074b2c72bc3ed7c9d0eccfcfe8313e887de4a5de6dbe4b46f8a2dc362`）。圣诞装素材原样取自 Pal-AI-Lab/Coopanion `v0.2.31`（commit `69cf192e01925ef830343c55ac7a77dcc3aee13b`），出处/限制见 `extras/coopanion-xmas-outfit/README.md` 与套件 README；防误触盾牌附件为只适用于本机带语音定制层 `@takboo/dsh-coopanion@0.4.27` 副本的可选 AGPL 补丁，详见 `extras/coopanion-mouse-guard/README.md`。
- 公共 registry 隔离验收（2026-12-31，已完成）：使用全新独立 `DSH_HOME` `<本机验收目录>\verify-0.2.1-20261231\dsh-home`（与正在用的 `desktop` 分离）、仅含公共 registry 的临时 npm 配置 `npmrc-public`、以及仅作 PATH shim 的临时 `pnpm.cmd`；DSH CLI 以随 DSH 的 Electron Node 模式（`ELECTRON_RUN_AS_NODE=1`，不启动 GUI）运行。① `--profile suite-public-0210 --from-default-profile web --dump-config` 退出码 0，从随包 web 模板新建空 profile；② `plugin --profile suite-public-0210 add dsh-companion-suite@0.2.1` 退出码 0，pnpm 从公共 registry 安装；profile `dependencies["dsh-companion-suite"]="0.2.1"`、`dsh.profile.bundles=["@deepseek-ai/dsh-base","@deepseek-ai/dsh-web-app","dsh-companion-suite"]`；装后包内版本 `0.2.1`、license `AGPL-3.0-or-later`、`engines.dsh` 仍为 `>=0.3.0-rc.4 <0.4.0`；`pnpm-lock.yaml` 中 `dsh-companion-suite@0.2.1` 的 resolution integrity 为 `sha512-4I+jl35pE+gzoepiuuUMrBp0vUyxAfe3nsi1siyNw3/Vr55oIpBZwscUMC0iJ6cScWRbwpqpOzYMRt1MMbSukg==` 与 registry 一致；已装包内含新代码 `prewarm`/`extractPetSaySpeech`，不含 `extras`（预期）；③ `bin/doctor.mjs --profile suite-public-0210` 退出码 0：Node `24.22.3` 达标、未检测到旧插件、已安装 `dsh-companion-suite` 声明版本 `0.2.1`、未发现阻断性冲突；④ `--profile suite-public-0210 --dump-config` 退出码 0（stdout 53,429 字节），组合树含六个 `companion-suite-*` 宿主行，stderr 仅六条干净环境预期的非阻断 `patch: entry ... not found`；⑤ 隔离 web 真实启动（`--profile suite-public-0210 --host 127.0.0.1 --port 0 --no-open`）成功：裸请求 `/` 返回 401；带临时 token 请求返回 303 并设置 HttpOnly 会话 Cookie；带 Cookie 首页 200（53,301 字节），同时列出 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`，旧 `cloudmusic-player`/`dialogue-viewer` 客户端不在；带 Cookie 只读 `GET /api/cloudmusic-player/health` 200（646 字节，`ok:true`）、`GET /api/cloudmusic-player/state` 200（821 字节，`ok:true`）；验收后已停止隔离实例，本文不记录临时登录 token。证据文件在 `<本机验收目录>\verify-0.2.1-20261231\logs\` 与 `report-public.json`（仅本机）。
- 本机安装与实机边界（2026-12-31）：已把公共 tarball 解包内容同步到正在用的 desktop 套件安装副本（`node_modules\dsh-companion-suite`），其 `package.json` 与 5 个相关子包版本均 0.2.1、`autospeak.js`/`index.js` 与源哈希一致并通过 `node --check`；TTS 分句流水线/预热/`pet_say` 气泡朗读已在实机日志 `<桌宠语音目录>\dfy-voice\auto-speak.log` 中观察；防误触盾牌已实机核对应用态与持久化开启后只显示盾牌、并记录到 `mouse-guard.json`，但完整双向鼠标点击（开→关）受同时使用鼠标未独立闭环，已写入 CHANGELOG/附件 README 边界；公共 npm 隔离验收同样不做实机点歌/推荐/联网写入和 GUI 逐项点击，联网路径由离线注入测试覆盖。发布后的文档状态更新只追加到 GitHub `main`，不改写已发布的 npm 0.2.1 快照或 tag `v0.2.1`。

### 4.7 0.2.2 预检、发布与公共 npm 隔离验收（2026-12-31）

- 变更范围（与 0.2.1 对比）：`plugins/cloudmusic/lib/listen.mjs` 陪听换歌短暂非播放改为窗口内继续观察、恢复后重计 1 秒；`plugins/daily-progress/index.js` 支持 `dsh:digest` 摘要区只注入摘要并记录 `lastSourceChars/lastDigestChars/lastUsedDigest`，无标记时保持旧行为；`plugins/dfy-voice/autospeak.js` 新增 `speechSimilarity`、同轮重复气泡去重与气泡/最终回复去重（`duplicateThreshold` 默认 0.6）；对应三个子插件测试、README、CHANGELOG 同步，根包与五个子包版本升 `0.2.2`（`plugins/dialogue` 保持 `0.1.0`）。
- 2026-12-31 本地预检：根测试 11 文件 68 项通过（含新增 `daily-progress` 摘要区单测）；`plugins/cloudmusic` 165 项、陪听单测 20/20、`extras/coopanion-xmas-outfit` 3 项通过；`verify:licenses` 通过（lockfile 22 个依赖包与账本一致）；`pnpm pack` 产出 `dsh-companion-suite-0.2.2.tgz`；`verify:pack` 通过（112 个文件、必需文件 55 项齐全、未发现 `.git`/密钥/个人路径/模型/受限美术）。发布前还清理了本文件 0.2.1 记录中残留的本机个人路径，改为通用占位描述。
- 2026-12-31 发布到公共 npm（已完成）：使用伙伴授权的现有 granular token（仅从本机受限临时文件读入、经临时 `npmrc-publish` 使用，不打印明文、不写仓库），`pnpm publish` 首次返回成功；registry 实际记录发布时间 `2026-12-31T13:08:23.361Z`（北京时间 21:08:23），`dist-tags.latest=0.2.2`，shasum `9602db9be1c8298102670266777ff2098274c00b`、integrity `sha512-lLFdY344+3S/ws/KKch8zkZOfdcxklodLkqBZ1gtg46foJyZWVqm9+NSHobseoQ5bLZhDqkoHKGZMUes/D3hjw==`、`unpackedSize=1804929`、`fileCount=112`。发布初期 packument 与 tarball 仍被 CDN 缓存为旧版本/404，隔离安装首次因此失败；未重复发布，等待缓存刷新（裸 tarball HEAD 返回 200）后重试成功。从公共 registry 下载的 tarball 为 767,285 字节，SHA256 `19086a0ddef7405f13760c0248551b5552cdf996ef61c001f4273fc629e88d14`、SHA1 `9602db9be1c8298102670266777ff2098274c00b` 与本地最终包一致。
- GitHub 发布与 Release（已完成）：发布提交 `8ece3f4fe28d69b15f689c6410488f31f48d528c` 已推送 `main`；annotated tag `v0.2.2`（tag 对象 `9482a42711c07fc5ae871ab737b2e6d649b9c467`，指向该提交）已推送；GitHub Release [`v0.2.2`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.2) id `505376855` 已发布（`published_at=2026-12-31T13:09:19Z`，非草稿、非预发布）。0.2.2 Release 不带新附件；可选圣诞装与防误触盾牌附件沿用 `v0.2.1` Release。
- 公共 registry 隔离验收（已完成）：使用全新独立 `DSH_HOME` `<本机验收目录>\verify-0.2.2-20261231\dsh-home`（profile `suite-public-0220`）与仅含公共 registry 的临时 npm 配置，DSH CLI 以 Electron Node 模式运行。`plugin add dsh-companion-suite@0.2.2` 退出码 0，profile `dependencies["dsh-companion-suite"]="0.2.2"`、bundles 含 `dsh-companion-suite`，装后包版本 `0.2.2`、license `AGPL-3.0-or-later`、`engines` 为 `node>=22.19`/`dsh>=0.3.0-rc.4 <0.4.0`，锁文件 resolution integrity 与 registry 一致；已装包含 `speechSimilarity`、`dsh:digest:start` 与 `maxWaitMs` 三处新代码，不含 `extras`（预期）。`bin/doctor.mjs` 退出码 0（Node 24.22.3、无旧插件、声明版本 0.2.2、无阻断性冲突）；`--dump-config` 退出码 0（stdout 53,429 字节），六条 `companion-suite-*` 宿主行齐全，stderr 仅六条干净环境预期的非阻断 `patch: entry ... not found`。隔离 web 真实启动：裸 `/` 401、带 token 303 并设 HttpOnly Cookie、带 Cookie 首页 200（53,301 字节），同时含 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`，旧 `cloudmusic-player`/`dialogue-viewer` 客户端不在；只读 `GET /api/cloudmusic-player/health` 200（646 字节、`ok:true`）、`GET /api/cloudmusic-player/state` 200（881 字节、`ok:true`）；验收后已停隔离实例，`report-public.json` 记录 `ok:true`。证据在 `<本机验收目录>\verify-0.2.2-20261231\logs\` 与 `report-public.json`（仅本机）。
- 本机安装与边界（已完成）：已把公共 tarball 解包内容同步到正在用的 desktop 套件安装副本（`node_modules\dsh-companion-suite`，同步前备份于 `<本机验收目录>\verify-0.2.2-20261231\backup\dsh-companion-suite-before-sync-0.2.2.tgz`）；同步后根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`whale-memory`/`whale-town-viewer` 子包均 `0.2.2`、`dialogue` 为 `0.1.0`；`lib/listen.mjs`、`daily-progress/index.js`、`dfy-voice/autospeak.js` 的 SHA256 与公共 tarball 内文件一致并通过 `node --check`。本机三项插件代码在重载前已通过源文件热载/重载生效；发布后仅改版本与文档，未改运行逻辑。公共 npm 隔离验收不执行真实点歌/换歌/联网写入，陪听真实换歌复核仍待伙伴实际切歌；真实朗读去重与摘要注入已在实机聊天轮观察，完整说明见 CHANGELOG 与 §4.7 本段。

### 4.8 0.2.3 预检、发布与公共 npm 隔离验收（2026-12-31）

- 发布前预检（已完成）：根测试 11 文件 71 项通过（新增对话回归用例：空 localStorage 默认值、显式配置优先、空会话自动在聊天记录工作区新建并写 chat-pin、已有会话不重复新建）；`plugins/cloudmusic` 165 项、`extras/coopanion-xmas-outfit` 3 项通过；`verify:licenses` 通过（lockfile 22 个依赖包与账本一致）；`pnpm pack` 产出 `dsh-companion-suite-0.2.3.tgz`；`verify:pack` 通过（112 个文件、必需文件 55 项齐全、未发现 `.git`/密钥/个人路径/模型/受限美术）。为通过公共包个人路径扫描且保持通用，默认聊天工作区改为按标题「聊天记录」匹配、不再硬编码本机盘路径；默认桌宠 host 缺省回退 `http://127.0.0.1:17897`，显式配置优先。变更范围：`plugins/dialogue/lib/client.js`（`getPetBase` 缺省回退、`getWorkspacePref` 默认工作区、`apply` 末尾立即调度绑定检查、`ensureChatBinding` 在 error 状态按 ≥1.5s 节流自动重试）、对应测试、README/CHANGELOG；根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`whale-memory`/`whale-town-viewer` 子包版本升 `0.2.3`（`plugins/dialogue` 保持 `0.1.0`），`scripts/verify-pack.mjs` 版本断言同步。本机运行态验证：修复后刷新页面，空聊天记录工作区自动新建会话并写入 chat-pin；用户删除会话后可再次自动重建。
- 发布到公共 npm（已完成）：使用伙伴授权的既有 granular token（仅从本机受限临时文件读入、经临时 `npmrc-publish` 使用，不打印明文、不写仓库），`pnpm publish dist/dsh-companion-suite-0.2.3.tgz --access public --tag latest --no-git-checks` 输出 `✅ Published package dsh-companion-suite@0.2.3`、退出码 0；registry 记录发布时间 `2026-12-31T14:06:26.061Z`（北京时间 22:06:26），`dist-tags.latest=0.2.3`，`shasum` `b78899e2bf751f9ae803016523e5d4c0d5a47ecf`、integrity `sha512-ZNjxTj0t2CozxRmLQuO1qx6AcrC5yOFseI4URJ9/v8UTYQ983UqCHKp+7FY0SfipvvjvqHSfF8fy56BFnifoog==`、`unpackedSize=1814390`、`fileCount=112`。发布初期 packument 与 tarball 仍被 CDN 缓存为旧版本/404，未重复发布，约 1 分钟后刷新；从公共 registry 下载的 tarball 为 770,459 字节，SHA256 `475bf639281463ba7aa66a52bc37088db7e8cc9d5ed2ecd1dfd46486f0ebfc9f`、SHA1 `b78899e2bf751f9ae803016523e5d4c0d5a47ecf` 与本地最终包一致。
- GitHub 发布与 Release（已完成）：发布提交 `baf36981181259f5c374b68f826bc54ebce76b60` 已推送 `main`；annotated tag `v0.2.3`（tag 对象 `9051b0dca5541ee97a9c1becc4050d166bc6be4d`，指向该提交）已推送；GitHub Release [`v0.2.3`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.3) id `505434720` 已发布（`published_at=2026-12-31T14:05:38Z`，非草稿、非预发布）。0.2.3 Release 不带新附件；可选圣诞装与防误触盾牌附件沿用 `v0.2.1` Release。
- 公共 registry 隔离验收（已完成）：使用全新独立 `DSH_HOME` `<本机验收目录>\verify-0.2.3-20261231\dsh-home`（profile `suite-public-0230`）与仅含公共 registry 的临时 npm 配置，DSH CLI 以 Electron Node 模式运行。`plugin add dsh-companion-suite@0.2.3` 退出码 0，profile `dependencies["dsh-companion-suite"]="0.2.3"`、bundles 含 `dsh-companion-suite`，装后包版本 `0.2.3`、license `AGPL-3.0-or-later`、`engines` 为 `node>=22.19`/`dsh>=0.3.0-rc.4 <0.4.0`，锁文件 resolution integrity 与 registry 一致；已装包含 `speechSimilarity`、`dsh:digest:start`、`maxWaitMs` 与对话默认绑定/自动重建代码（`getPetBase` fallback、默认按标题「聊天记录」、error 重试），不含 `extras`（预期）。`bin/doctor.mjs` 退出码 0（Node 24.22.3、无旧插件、声明版本 0.2.3、无阻断性冲突）；`--dump-config` 退出码 0（stdout 53,429 字节），六条 `companion-suite-*` 宿主行齐全，stderr 仅六条干净环境预期的非阻断 `patch: entry ... not found`。隔离 web 真实启动：裸 `/` 401、带 token 303 并设 HttpOnly Cookie、带 Cookie 首页 200（53,301 字节），同时含 `dsh-companion-suite-dialogue/client.js` 与 `dsh-companion-suite-cloudmusic/client.js`，旧 `cloudmusic-player`/`dialogue-viewer` 客户端不在；只读 `GET /api/cloudmusic-player/health` 200（646 字节、`ok:true`）、`GET /api/cloudmusic-player/state` 200（881 字节、`ok:true`）；验收后已停隔离实例，`logs\report-public.json` 记录 `ok:true`。证据在 `<本机验收目录>\verify-0.2.3-20261231\logs\`（仅本机）。
- 本机安装与边界（已完成）：已先把正在用的 desktop 套件安装副本备份到 `<本机验收目录>\verify-0.2.3-20261231\backup\dsh-companion-suite-before-sync-0.2.3.tgz`；再把与公共 tarball 字节一致的 0.2.3 包解包同步到 `node_modules\dsh-companion-suite`。同步后根包与五个子包版本均 `0.2.3`、`dialogue` 为 `0.1.0`；`plugins/dialogue/lib/client.js`、`plugins/dfy-voice/autospeak.js`、`plugins/daily-progress/index.js`、`plugins/cloudmusic/lib/listen.mjs` 的 SHA256 与包内文件一致并通过 `node --check`；现有 `chat-pin.json` 保持指向已自动建立的聊天会话，未删除任何会话或聊天记录文件。公共 npm 隔离验收不执行真实聊天/朗读/点歌写入；真实聊天自动重建已在本机运行态验证。

### 4.9 0.2.4 预检、发布与公共 npm 隔离验收（2026-12-31）

- 变更与预检（已完成）：本次只改 `plugins/cloudmusic/lib/listen.mjs` 陪听换歌元数据补全（日志缺歌名/歌手时向 `PlayerService` 取一次合并后的最新状态，仅当 `songId` 与当前快照一致时采用；异常不阻断投递），并同步 `listen.test.mjs` 两处回归用例（日志无歌名时从 PlayerService 合并状态补全；songId 对不上宁可保持「暂未识别」）。根包与 `cloudmusic`/`daily-progress`/`dfy-voice`/`whale-memory`/`whale-town-viewer` 子包升 `0.2.4`，`plugins/dialogue` 保持 `0.1.0`，`scripts/verify-pack.mjs` 版本断言同步；README/CHANGELOG 同步。根测试 11 文件 71 项、`plugins/cloudmusic` 166 项（含陪听单测 21/21）、`extras/coopanion-xmas-outfit` 3 项、`verify:licenses` 22 个依赖包通过；`pnpm pack` 产出 `dsh-companion-suite-0.2.4.tgz`；`verify:pack` 通过（112 个文件、必需文件 55 项齐全、未发现 `.git`/密钥/个人路径/模型/受限美术，仅既有 cloudmusic 包名 WARN）。预检早期一次 `verify:pack` 因 CHANGELOG/测试/注释出现个人盘路径文案而失败，已改为通用措辞（不影响功能源码）并通过；发布包为该次修订后的产物。
- 发布到公共 npm（已完成）：使用伙伴授权的既有发布凭据（仅从本机受限临时文件读入、经临时 `npmrc-publish` 使用，不打印明文、不写仓库），`pnpm publish dist/dsh-companion-suite-0.2.4.tgz --access public --tag latest --no-git-checks` 输出 `✅ Published package dsh-companion-suite@0.2.4`、退出码 0；registry 记录发布时间 `2026-12-31T14:21:45.232Z`（北京时间 22:21:45），`dist-tags.latest=0.2.4`、`unpackedSize=1821371`、`fileCount=112`，`shasum` `b8b6a061cc0bea9213462a4f9605ae7b613b7340`、integrity `sha512-jWtqGuGZvMv+G8w5mR62g736P01cCjyopelEb9+YaY5QNfuYO3OkhODZa8vexLvf8w+xteAcvyLyPKFkWwL5uA==`；从公共 registry 下载的 tarball 为 772,371 字节，SHA256 `02d9e51da290849aab9df40162b9a4ee020b5033c9d9c5429813168a9193116f` 与本地最终包一致。发布初期 packument version 与 tarball 短暂仍为旧缓存/404（约 1 分钟后刷新），未重复发布。
- GitHub 发布与 Release（已完成）：因本机 `git push` 连接被重置，改用 GitHub API 以同一 tree 创建发布提交 `fb1a3e850a3da69d5cd2e16d429e856b7e8c93d1`（基于 `a9a35e37c91b40f48f3d370310610d0b29694e75`，新 tree `3a5639a7bb3d01b0eb6d6aabc88cc8f722e27919`）并更新远端 `main`；annotated tag `v0.2.4`（对象 `a8e85694e72d6467ececb75bb1f62e9bafa78fce`）已创建；GitHub Release [`v0.2.4`](https://github.com/youhuen/dsh-companion-suite/releases/tag/v0.2.4) id `505451440` 已发布（`published_at=2026-12-31T14:20:18Z`，非草稿、非预发布，无新附件；可选附件沿用 `v0.2.1` Release）。本地提交为 `2298aff706f49218d1962f8bf00b7d86d881dce5`（与远端提交对象不同但 tree 相同），本地 tag 对象 `3a1c7f82fcb5200fa611d2722db7dbd37542cb9c`。
- 公共 registry 隔离验收（已完成）：使用全新独立 `DSH_HOME` `<本机验收目录>\verify-0.2.4-20261231\dsh-home`（profile `suite-public-0240`）与仅含公共 registry 的临时 npm 配置，通过公共 npm 安装 `dsh-companion-suite@0.2.4`；doctor 退出 0，`--dump-config` 六条 `companion-suite-*` 宿主行齐全，隔离 web 真实启动首页 200 且同时含 dialogue/cloudmusic 客户端、无旧客户端模块，只读 `health`/`state` 均 200 且 `ok:true`；已装包含 `speechSimilarity`、`dsh:digest:start`、`maxWaitMs`、对话默认绑定与自动重建代码、陪听窗口标题/PlayerService 补全代码，`hasListenFallback=true`、`lockMatchesExpected` 等检查全部为 true；验收后已停隔离实例，`logs\report-public.json` 记录 `ok:true`。证据在 `<本机验收目录>\verify-0.2.4-20261231\`（仅本机）。公共隔离验收不执行真实点歌/换歌/聊天写入。
- 本机安装与边界（已完成）：先备份 desktop 现有套件安装副本到 `<本机备份目录>\20261231-0.2.4\local-installed-before-sync\dsh-companion-suite-installed-0.2.3.tgz`（762,407 字节）；再将公共 tarball 解包内容 `cp -a` 同步到 `node_modules\dsh-companion-suite`。同步后根包 version=0.2.4，`package.json`、`plugins/cloudmusic/lib/listen.mjs`、`plugins/cloudmusic/package.json`、`plugins/dialogue/lib/client.js`、`plugins/dfy-voice/autospeak.js`、`plugins/daily-progress/index.js` 的 SHA256 与公共包逐项一致；`chat-pin.json` 保持 `{"sessionId":"session-62b531a6-cd5b-4736-a56d-3e40a1532831"}` 未变，随后仅通过插件管理停/启 `include:companion-suite-cloudmusic` 热重载 0.2.4 陪听代码，未重启 DSH、未删改聊天记录。本次发布只含陪听代码与版本/文档；自动朗读去重补丁自 0.2.2 起已在包内，本次未改动。

## 5. 向 awesome-dsh-plugin 提 PR（PR #27923 已于 2026-12-29 合并；0.2.0 条目描述更新 PR #28339 于 2026-12-30 提交，待审阅）

上游仓库：`https://github.com/awesome-dsh-plugin/awesome-dsh-plugin`；规则见其 `contributing.md`（本次已读原文）。要点：只新增 **一个** 文件 `data/plugins/<owner>__<repo>.yml`；不要手改 README；描述如实、单行、英文句号结尾；无营销词；仓库声明 `dsh.bundle` 且真实可用；仓库至少 1 天；加 topic `dsh-plugin`；公开可访问。本套件自己带行为（对话面板 + 网易云搜歌/陪听），不是只列依赖的纯聚合包，可独立收录。

条目已按确认的 owner/repo 填好，位于 `templates/awesome-dsh-plugin/data/plugins/youhuen__dsh-companion-suite.yml`（不在 npm tarball 内；文件内不含注释）：

```yaml
url: https://github.com/youhuen/dsh-companion-suite
name: youhuen/dsh-companion-suite
category: fun
description:
  en: Adds a DSH companion suite with a sidebar dialogue panel, a single cloudmusic_player tool for NetEase Cloud Music controls, search, lookup playback, recommendations and listen-along events, a voice bridge with optional auto-read, a memory host bridge, a whale-town viewer and read-only shared progress card injection.
  zh: 添加 DSH 桌边陪伴套件：提供侧边栏对话气泡面板、单一 cloudmusic_player 工具的网易云音乐控制/搜歌/点歌/推荐/陪听换歌事件、带可选自动朗读的语音桥接、记忆宿主桥、鲸镇观景台和只读共享进度卡注入。
```

- 实际提交到 awesome 的文件名应为 `data/plugins/youhuen__dsh-companion-suite.yml`（`owner__repo`，对应公开仓库 `youhuen/dsh-companion-suite`）。条目已按确认仓库名填写并本地保存；若未来改名需同步改文件名与 `name`。分类选 `fun`（桌边陪伴/音乐趣味）；维护者可按其判断调整分类。
- 英文描述不用冒号+空格，无需引号；如果后续改写含 `: ` 必须加引号（YAML 语法要求）。
- 2026-12-29 实际提交记录（使用本机已有的 GitHub OAuth 凭据直接调 GitHub REST API，本机没有 `gh` CLI）：fork `youhuen/awesome-dsh-plugin`（id `1516499181`）；从上游 `main` `2d0bd1636fa9ca71dff1e5b6128cb30778cbc65c` 建分支 `add/youhuen-dsh-companion-suite`；通过 Contents API 只添加 `data/plugins/youhuen__dsh-companion-suite.yml`，提交 `12d398d1cbc3e9000d6d5170027440d0c21ab573`（Github API 核对：1 个父提交、1 个文件、+6 行、0 删除）；PR **https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/27923**。回执保存在本机 `tools` 下的投稿回执目录，不随包发布。
- 等效 `gh` 流程留作以后参考（本次没有执行这些命令）：

```powershell
gh repo fork awesome-dsh-plugin/awesome-dsh-plugin --clone --remote
# 进入 clone 出来的 awesome-dsh-plugin 目录
git checkout -b add-dsh-companion-suite
# 把 templates/awesome-dsh-plugin/data/plugins/youhuen__dsh-companion-suite.yml 复制到 data/plugins/youhuen__dsh-companion-suite.yml
git add data/plugins/youhuen__dsh-companion-suite.yml
git commit -m "Add youhuen/dsh-companion-suite (dsh-companion-suite)"
git push -u origin add-dsh-companion-suite
gh pr create --repo awesome-dsh-plugin/awesome-dsh-plugin --title "Add youhuen/dsh-companion-suite" --body-file "<套件目录>\templates\awesome-dsh-plugin\PR_BODY.md"
```

- 提交前可选本地预检（在其 README 所述脚本可用时）：`npm ci && node scripts/generate-readme.mjs`，但**不要提交生成出来的 README 改动**（只保留新增的 yml 文件）。
- 合并状态（2026-12-30 复核）：**PR #27923 已合并**。GitHub API 返回 `state=closed`、`merged=true`、`merged_at=2026-12-29T19:53:54Z`、`merge_commit_sha=6e28e1822382286bd70c660a9e2f623b5bfa1059`。上游 `main` 的条目文件 `data/plugins/youhuen__dsh-companion-suite.yml` 可公开读取（HTTP 200，516 字节，内容与提交的条目一致）。提交初期的 `PR check` 为 `action_required`（fork 首次贡献等待维护者批准，不是失败），该历史状态不代表当前门禁结果。公共市场站点的数据重建/缓存与界面搜索可见性本次未单独核对；上游索引仓库已收录。
- 0.2.0 条目描述更新（2026-12-30）：因 0.2.0 从 2 个插件扩为 6 个宿主行插件，将 fork 的 `main` 与上游快进对齐后，从新分支 `update/youhuen-dsh-companion-suite-0.2.0`（基于上游/当时 fork `main` `48602f4efc2be38fc8501d2f1f816cb7ba345bec`）经 Contents API 仅修改 `data/plugins/youhuen__dsh-companion-suite.yml` 的 `description.en`/`description.zh` 两行，commit `35c53677f681fcb3d868c8584eb1f8637411631c`（新 blob `d99e808ae0270b1f3dba3fa253c740261d6713e2`，回读内容一致）。提交 PR **https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/28339**（标题 `Update youhuen/dsh-companion-suite description for 0.2.0`，head `youhuen:update/youhuen-dsh-companion-suite-0.2.0` -> base `main`，1 个 commit、+2/-2、1 个文件）。描述为新 YAML 所示：英文单行 317 字符、以句号结尾、值内无 `: `；中文单行 109 字符、以句号结尾。截至 2026-12-30 21:46（UTC+8）复核：`state=open`、`merged=false`、`draft=false`、`mergeable=true`、`mergeable_state="clean"`，GitHub check-runs 2 条（`check`、`Submission gate`）均已 `completed` 且 `success`，0 条 review/comment——**CI 已通过，尚待维护者审阅合并**；未手改生成 README，不重复开新投稿 PR，未核对公共市场站点缓存/搜索可见性。本地模板 `templates/awesome-dsh-plugin/data/plugins/youhuen__dsh-companion-suite.yml` 已同步为同一描述。

## 6. 发布检查清单

- [x] 伙伴授权创建公开 GitHub 仓库 `youhuen/dsh-companion-suite`（2026-12-27 已只读核对 public/空仓库）
- [x] 在 `package.json` 写入真实 `repository`/`homepage`/`bugs` 并重新 pack；确认 tarball 无个人路径/密钥/模型/受限美术/`.git`
- [x] 完成 GitHub 授权；本地 commit/tag 并 push 到 `youhuen/dsh-companion-suite`（2026-12-27 完成，`main` + annotated tag `v0.1.0`）
- [x] 仓库加 topic `dsh-plugin`、`deepseek-harness`；满 1 天后由伙伴账号 `youhuen` 提交 awesome-dsh-plugin PR #27923（2026-12-29，只新增 1 个 YAML）
- [x] 伙伴确认发布并授权凭据；`npm publish` 成功，发布用临时 token 已立即吊销（2026-12-27）
- [x] registry `latest` = 0.1.0，tarball 可下载，记录 shasum/integrity
- [x] 全新干净 profile 用 npm 版本实装 + doctor + `--dump-config` 验收（见 §4.2）
- [x] 全新隔离 web profile 用本地 tarball 实装 + doctor + `--dump-config` + 回环启动只读探测 + 隔离卸载保留数据（2026-12-27，见 §4.1）
- [x] 推送 `main` 与 `v0.1.0` tag 后核对 GitHub API 的 ref 与 topics；GitHub Release 尚未创建
- [x] 由伙伴账号 `youhuen` 向 awesome-dsh-plugin 提 PR #27923（2026-12-29 提交，分支 `add/youhuen-dsh-companion-suite`，提交 `12d398d1`）
- [x] PR #27923 已于 2026-12-29 19:53:54 UTC 合并入 awesome-dsh-plugin `main`（merge commit `6e28e1822382286bd70c660a9e2f623b5bfa1059`）；条目 `data/plugins/youhuen__dsh-companion-suite.yml` 已存在于上游 `main` 并可公开读取
- [ ] 公共市场站点数据重建/缓存后界面能搜索到 `youhuen/dsh-companion-suite`（**未单独核对；上游索引已收录**）
- [x] 0.1.1：本地单测（根 34 + 云音乐 165）与 `verify:pack` 通过；GitHub 提交 `00af5f1`/annotated tag `v0.1.1` 推送；npm 发布成功并记录 shasum/integrity；全新隔离 profile 从公共 registry 实装 + doctor 验收；发布用临时 npm token 已删除并失效；结果已回写本文件与 README/CHANGELOG/SOURCES
- [x] 0.1.1 发布后的文档状态更新只追加提交到 GitHub `main`（不改写 `v0.1.1` tag、不重发 npm tarball；npm 页面的 README/CHANGELOG 仍为发布时快照）
- [x] 0.1.2：根包/云音乐子包版本升 `0.1.2`、`verify-pack` 版本断言同步；文档状态刷新（仅版本/文档，不改功能源码/依赖/engines）；DSH `0.4.0-rc.2` 隔离兼容验收通过；根测试 34 + 云音乐 165、`verify:licenses`、`pnpm pack`、`verify:pack` 通过；版本/文档提交推 GitHub `main`
- [x] 0.1.2：伙伴授权 npm 凭据 → `pnpm publish` 成功并记录发布时间 `2026-12-30T12:24:03.604Z` / `latest=0.1.2` / shasum / integrity、临时 token 已删除并返回 401 → annotated tag `v0.1.2` 已推送 → 全新独立 `DSH_HOME` 的 `suite-public-web-1230` 从公共 registry 安装 `0.1.2` + doctor + `--dump-config` + 真实启动 + 客户端模块与只读路由验收通过 → 回写发布后文档并推送 `main`
- [x] 0.2.0：根包/云音乐子包版本升 `0.2.0`、`verify-pack` 版本断言与新增文件白名单同步；文档状态刷新（README/CHANGELOG/THIRD_PARTY_NOTICES/OPTIONAL_ADDONS/MODELS/SOURCES/EXTENDING/PUBLISHING/awesome YAML）
- [x] 0.2.0：根目录全量测试（9 文件）与云音乐 165 项通过、`verify:licenses` 通过、`pnpm pack` 产出 0.2.0 tarball、`verify:pack` 通过（111 个文件，必需文件 55 项齐全）
- [x] 0.2.0：隔离 `DSH_HOME` 本地 tarball 安装、`--dump-config` 六个 `companion-suite-*` 行、doctor、真实启动、客户端模块与只读路由验收通过；不改动正在用的 `desktop` profile
- [x] 0.2.0：发布提交 `102c2befc8a0f4c8061cbd57e2e3aa7d1c648006` 与 annotated tag `v0.2.0`（tag 对象 `f26a1691170569d8ceffb26eed98fedf526c7a7f`）已推送到 GitHub 并经 API 与 `git fetch` 核对远端 ref；tree `df0370ae3b5097155c4a7f46fe222167040c8347`
- [x] 0.2.0：用伙伴创建的专用凭据（仅从本机受限临时文件读、不打印不写仓库）执行 `pnpm publish` 成功；registry 实际记录时间 `2026-12-30T13:36:19.281Z`、`latest=0.2.0`、shasum `2579738773f9b5148dc5808ca6ed954b8ffdaf16`、integrity `sha512-QLIir9Ui8H4zjZLVx0qyddwtw4bkhdKUTtM07r4ZyMpfJSL21AKBdYTvRFouG3cRMt7gHhz0k5EdOpvUm/LPDQ==`；下载 tarball 与本地最终包逐项一致；凭据按伙伴指示保留、未吊销删除
- [x] 0.2.0：全新隔离 `DSH_HOME`（`profile suite-public-0200`）从公共 npm registry 安装 `dsh-companion-suite@0.2.0` + doctor + `--dump-config`（六宿主行）+ 真实启动 + 客户端模块/只读路由验收全部通过；发布后元数据已回写本文件/README/CHANGELOG，文档更新提交追加到 `main`
- [x] 0.2.1：根包与 `cloudmusic`/`dfy-voice`/`daily-progress`/`whale-memory`/`whale-town-viewer` 子包版本升 `0.2.1`、`verify-pack` 版本断言同步；根测试 10 文件 67 项、云音乐 165 项、extras 3 项、`verify:licenses`、`pnpm pack`、`verify:pack`（112 文件）全部通过
- [x] 0.2.1：发布提交 `f42f14c6a08e77871c99d19528acfd6933c2ad04` 与 annotated tag `v0.2.1`（tag 对象 `05eef2d216340ac2ecfa0706a606789e195b583f`）已推送到 GitHub `main`/tags 并经 API 核对
- [x] 0.2.1：用伙伴提供的现有 granular token（从受限临时文件读入、不打印不写仓库）执行 `pnpm publish` 成功；registry 记录发布时间 `2026-12-31T12:07:34.061Z`、`latest=0.2.1`、shasum `d78224a4ff55b11dc5b8eae9507c1ebc7b247d83`、integrity `sha512-4I+jl35pE+gzoepiuuUMrBp0vUyxAfe3nsi1siyNw3/Vr55oIpBZwscUMC0iJ6cScWRbwpqpOzYMRt1MMbSukg==`；公共 tarball 下载 SHA256/SHA1 与本地最终包一致；凭据按伙伴指示保留未吊销
- [x] 0.2.1：GitHub Release `v0.2.1`（id `505312865`、非草稿非预发布、`published_at=2026-12-31T12:04:58Z`）已创建并核对；附件 `dsh-coopanion-xmas-outfit-0.2.31.zip`（6,436,653 字节，sha256 `d38fffb153577d23f8ff41f7daf06fac141fe7db9f87e0699efd0d8110515294`）与 `dsh-coopanion-mouse-guard-0.2.1.zip`（80,796 字节，sha256 `86e89c3074b2c72bc3ed7c9d0eccfcfe8313e887de4a5de6dbe4b46f8a2dc362`）状态 `uploaded`、摘要与本地一致
- [x] 0.2.1：全新独立 `DSH_HOME`（`profile suite-public-0210`）从公共 npm registry 安装 `dsh-companion-suite@0.2.1` + doctor + `--dump-config`（六宿主行）+ 真实启动 + 客户端模块/只读 `health`/`state` 路由验收全部通过；本机 desktop 安装副本已同步 0.2.1 tarball 内容；发布后文档状态提交只追加到 `main`，不改写 npm 快照或 tag `v0.2.1`
- [x] 0.2.0：GitHub Release `v0.2.0` 已创建并核对（id `503984278`、非草稿非预发布）；仓库 About 描述/homepage 与 9 个 topics 已更新并复核；awesome-dsh-plugin 条目描述更新 PR #28339 已提交且 2 条 CI 检查（`check`、`Submission gate`）全部 success（当前 open、mergeable clean，待维护者审阅，尚未合并）；共享进度卡已更新并已按清单向伙伴逐项汇报证据与边界
