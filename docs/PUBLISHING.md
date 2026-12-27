# 发布与投稿手册 / Publishing

> 当前状态（2026-12-27 更新）：**仓库已建，等待把本地代码推上去/剩余发布授权与登录；npm 待发布**。伙伴授权创建的公开 GitHub 仓库为 https://github.com/youhuen/dsh-companion-suite （owner `youhuen`，repo `dsh-companion-suite`，public，当前为空仓库）。本地已准备可发布 tarball、测试与发布脚本，`package.json` 已写入该仓库地址；**本地代码尚未推送，npm 包、GitHub Release 与 awesome-dsh-plugin PR 均未发布/未提交**。当前环境没有可用的 `git`/`gh`，也没有本机 Git 凭据/SSH 密钥/GitHub CLI 登录/Token；浏览器登录不等于本机命令行已授权。npm 登录同样未确认（本机没有 `~/.npmrc` 或 Token 环境变量，也不能运行 `npm whoami`）。后续发布动作必须由伙伴本人登录并明确授权，助手不冒用账号、不代替点“发布”。

## 0. 发布前需伙伴确认/提供

| 待确认项 | 当前状态 | 确认后要做什么 |
|---|---|---|
| 正式包名 | 暂定 `dsh-companion-suite@0.1.0`；2026-12-27 只读查询公共 registry 返回 404（未找到），但最终以伙伴登录后 `npm view` / 发布结果为准 | 若被占用/无权使用，选自有 scope（如 `@youhuen/dsh-companion-suite`）并同步 `package.json`、README、子插件 name 可选保留，重新 pack |
| GitHub 账号（owner）与仓库名（repo） | **已确认/已创建**：`youhuen/dsh-companion-suite`；本地 `package.json` 的 `repository`/`homepage`/`bugs` 已写入该地址；PR 条目实际文件为 `templates/awesome-dsh-plugin/data/plugins/youhuen__dsh-companion-suite.yml` | 待把本地代码 `git init`/commit/push 到该仓库；不要再用 `gh repo create` 新建，不要使用 jx70、changjiang91、takboo 账号或原包名 |
| 仓库可见性 | **已确认 public**（2026-12-27 GitHub API 只读核对 `private=false`、`visibility=public`、`default_branch=main`、`size=0`、`pushed_at=2026-12-27T14:54:02Z`） | 推送本地代码后，加 topic `dsh-plugin`（及可选 `deepseek-harness`） |
| 本机 git/gh 与 GitHub 凭据 | **缺失**：PATH 无 `git`、`gh`、`git-credential-manager`；无 `~/.gitconfig`、`~/.git-credentials`、`~/.ssh/id_*`、GitHub CLI `hosts.yml`、`GH_TOKEN`/`GITHUB_TOKEN`。仅浏览器登录 `youhuen`，不能证明或代替命令行凭据 | 伙伴本人安装/打开 Git（或告知已有 git.exe 路径）并完成登录授权：`gh auth login` 浏览器 OAuth，或 Git Credential Manager 登录 `youhuen`，或用本人 SSH key；助手只做本地提交/推送准备，不读取浏览器 cookie/不冒用账号 |
| npm 登录 | **未确认/本机无凭据**：无 `~/.npmrc`、`NPM_TOKEN`；本机 PATH 无 `npm`（仅捆绑 pnpm），无法运行 `npm whoami` | 伙伴本人执行 `npm login` 并确认 `npm whoami` 是本人账号；需 2FA/一次性密码时本人完成 |
| 正式发布动作 | **待伙伴明确说“发布”** | 助手可代跑命令，但需本人在场完成登录/2FA 并明确授权 |
| 仓库创建满 1 天 | GitHub API 显示 `created_at=2026-12-27T14:54:00Z`；当天不满足 awesome 收录 CI | 先把代码推到公开仓库并加 topic `dsh-plugin`，满 1 天后（约 2026-12-28 22:54 北京时间以后）提 PR |
| npm 发布后 24 小时内可能被 pnpm 跳过 | 已知行为 | 验装时显式写版本 `dsh-companion-suite@0.1.0`；提交 awesome 前先确认 registry `latest` 与 tarball 可下载 |

## 1. 本地预检（已可执行，无需账号）

工作目录：套件仓库根目录（`dsh-companion-suite`，Node.js ≥ 22.19，pnpm 11.x）。

```powershell
pnpm install --frozen-lockfile
pnpm test
pnpm run test:upstream
pnpm run verify:licenses
pnpm pack --pack-destination dist   # 产出 dist/dsh-companion-suite-0.1.0.tgz
pnpm run verify:pack                # 解包核对真实 tarball：无 .git、密钥、个人路径、模型、受限美术
```

- `pnpm pack` 的 tarball 清单与解包核对结果记录在进度卡（不随包）。
- 不要在仓库目录放 `.env`、Cookie、模型、个人音色、截图之外的私人文件；`pnpm run verify:pack` 会拦截常见项。
- 首次发布只需这一个套件包；`plugins/*` 是工作区私有子包，不单独发布。

## 2. 把本地代码推到已建好的公开仓库（仓库已建，缺本机 git 与 GitHub 凭据）

目标仓库：https://github.com/youhuen/dsh-companion-suite （已存在且为空，**不需要也不能再执行 `gh repo create`**）。本机当前没有 `git`/`gh` 命令和凭据，以下命令需在伙伴本人完成 Git 安装与登录授权后执行：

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
- `package.json` 已写入真实 `repository`/`homepage`/`bugs` 并会重新 `pnpm pack`；不要用旧 tarball 发布。
- 当前状态：**仓库已建/空，本地代码尚未 commit/push**；浏览器已登录不等于命令行已登录，推送前必须核对凭据归属。

## 3. 发布到 npm（需要伙伴本人登录并明确确认）

```powershell
npm whoami                          # 必须显示伙伴本人 npm 账号；不是本人就停
npm view dsh-companion-suite version # 若已存在/无权使用，停下来与伙伴确认自有 scope，不要抢占包名
npm publish .\dist\dsh-companion-suite-0.1.0.tgz --access public
```

- 发布前再次确认 tarball 是加入真实 `repository`（`youhuen/dsh-companion-suite`）后重新打的包，并核对 SHA256；npm 登录需伙伴本人在已安装 npm 的终端完成（本机目前只能运行捆绑 pnpm，PATH 无 npm）。
- 首次发新包时 npm 可能短暂只返回 `+ name@version` 但 registry 尚不可装；等待/重查：
  `npm view dsh-companion-suite@0.1.0 version dist.tarball dist.integrity`，确认 `dist-tags.latest` 指向 `0.1.0` 且 tarball URL 可下载。
- 如 npm 账号开了 2FA，输入 OTP 的动作由伙伴本人完成。
- 未发布前状态一律写 **待发布**，不要把本地 tarball 说成“已上 npm”。

## 4. 发布后干净安装验收（npm 版本）

```powershell
# 用独立的 DSH_HOME/测试 profile，不要动正在用的 desktop profile
$env:DSH_HOME = "<隔离目录>\dsh-verify-home"   # 示例隔离目录，按 DSH 实际支持的环境变量/参数确认
dsh plugin --profile suite-npm-verify add dsh-companion-suite@0.1.0
dsh-companion-suite-doctor --profile suite-npm-verify
dsh --profile suite-npm-verify --dump-config      # 看组合树是否含两个插件且无冲突
```

验收要点：registry 实际装的版本 = `0.1.0`；配置中出现 `companion-suite-cloudmusic`、`companion-suite-dialogue`；旧 `cloudmusic-player`/`dialogue-viewer` 未启用；doctor 无致命错误；真实 DSH 启动不崩；`cloudmusic_player` 工具只有一套；卸载/禁用后不删数据。把实际输出记入进度卡。

### 4.1 本地 tarball 实装记录（2026-12-27，已完成；npm 版本验收仍待发布后执行）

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
- 边界：这轮只验证了本地 tarball 的安装/激活/只读路由与卸载保留数据；**没有**执行 npm registry 安装（尚未发布），未用真实账号执行点歌/推荐/陪听写入操作（这些由离线注入测试覆盖），未进行图形界面逐项点击回归。

## 5. 向 awesome-dsh-plugin 提 PR（需要伙伴本人 GitHub 账号；满 1 天后）

上游仓库：`https://github.com/awesome-dsh-plugin/awesome-dsh-plugin`；规则见其 `contributing.md`（本次已读原文）。要点：只新增 **一个** 文件 `data/plugins/<owner>__<repo>.yml`；不要手改 README；描述如实、单行、英文句号结尾；无营销词；仓库声明 `dsh.bundle` 且真实可用；仓库至少 1 天；加 topic `dsh-plugin`；公开可访问。本套件自己带行为（对话面板 + 网易云搜歌/陪听），不是只列依赖的纯聚合包，可独立收录。

条目已按确认的 owner/repo 填好，位于 `templates/awesome-dsh-plugin/data/plugins/youhuen__dsh-companion-suite.yml`（不在 npm tarball 内；文件内不含注释）：

```yaml
url: https://github.com/youhuen/dsh-companion-suite
name: youhuen/dsh-companion-suite
category: fun
description:
  en: Adds a DSH sidebar dialogue panel and a single cloudmusic_player tool for NetEase Cloud Music controls, song search and lookup playback, read-only recommendations, and optional listen-along change events.
  zh: 添加 DSH 侧边栏对话气泡面板，并以单一 cloudmusic_player 工具提供网易云音乐控制、搜歌与按名点歌、只读推荐以及可选的陪听换歌事件。
```

- 实际提交到 awesome 的文件名应为 `data/plugins/youhuen__dsh-companion-suite.yml`（`owner__repo`，对应公开仓库 `youhuen/dsh-companion-suite`）。条目已按确认仓库名填写并本地保存；若未来改名需同步改文件名与 `name`。分类选 `fun`（桌边陪伴/音乐趣味）；维护者可按其判断调整分类。
- 英文描述不用冒号+空格，无需引号；如果后续改写含 `: ` 必须加引号（YAML 语法要求）。
- 正式提交流程（伙伴已 `gh auth login` / fork 完成）：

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
- 当前状态：**仓库已建但本地代码尚未推送，目标仓库创建于 2026-12-27T14:54:00Z；需先推送、加 topic、满 1 天后由伙伴本人登录提交，本地未打开任何 PR**。

## 6. 发布检查清单

- [x] 伙伴授权创建公开 GitHub 仓库 `youhuen/dsh-companion-suite`（2026-12-27 已只读核对 public/空仓库）
- [x] 在 `package.json` 写入真实 `repository`/`homepage`/`bugs` 并重新 pack；确认 tarball 无个人路径/密钥/模型/受限美术/`.git`
- [ ] 伙伴本人完成本机 Git 安装 + GitHub 命令行登录/授权；本地 `git init`/commit/tag/push 到 `youhuen/dsh-companion-suite`（**未推送**）
- [ ] 仓库加 topic `dsh-plugin` 等；确认仓库创建满 1 天后再提 awesome PR
- [ ] 伙伴确认 npm 正式包名并本人 `npm login`（本机当前无 npm/无凭据）、完成 2FA；`npm publish` 成功
- [ ] registry `latest` = 0.1.0，tarball 可下载，记录 sha256/integrity
- [ ] 全新干净 profile 用 npm 版本实装 + doctor + `--dump-config` 验收
- [x] 全新隔离 web profile 用本地 tarball 实装 + doctor + `--dump-config` + 回环启动只读探测 + 隔离卸载保留数据（2026-12-27，见 §4.1）
- [ ] 推送 `main` 与 `v0.1.0` tag 后核对 GitHub 页面代码/Release 可见（**当前仓库为空，未推送**）
- [ ] 仓库创建满 1 天后由伙伴账号 `youhuen` 向 awesome-dsh-plugin 提 PR（文件已按 `youhuen__dsh-companion-suite.yml` 备好）并跟踪 CI（当前**待提交**）
