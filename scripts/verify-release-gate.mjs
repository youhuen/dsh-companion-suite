#!/usr/bin/env node
/**
 * 发布门禁：任何新 tgz 上传到 npm / GitHub Release 之前必须先跑本脚本。
 *
 * 用法：
 *   node scripts/verify-release-gate.mjs --tarball dist/dsh-companion-suite-0.3.3.tgz
 *   node scripts/verify-release-gate.mjs            # 自动找 dist/ 下最新的 tgz
 *
 * 检查内容（任何一项失败都会以非 0 退出，禁止发布）：
 *   1. tarball 内的 package.json 名称/版本与仓库 package.json 一致，且确实是 tgz 自身版本；
 *   2. 运行 verify-pack.mjs 的全部卫生检查（个人路径/密钥/美术/体积/必需文件）；
 *   3. 桌宠启动与语音绑定的关键回归代码不能丢：
 *      - desktop/main.cjs 具备窗口可见性兜底（window-ready / visibility-retry / show() fallback）；
 *      - desktop/main.cjs 具备失效 pin 的宿主机探测与自愈（healChatPin / pin-pending-host-check）；
 *      - 渲染器握手：preload 订阅后发送 pet:frame-request，main 重发 lastFrame（防 init 早到丢失）；
 *      - desktop/main.cjs 与 voice-hotkey.cjs、voice-hotkey-win.cs 均随包交付；
 *      - host dist/index.js 单个损坏会话不得中断整个历史加载，且保留 chat-probe 处理；
 *   4. 打印版本、sha256 与报告 JSON，供发布记录与验收留档。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const argv = process.argv.slice(2)
const fail = []
const checks = []
const check = (name, ok, detail = '') => {
  checks.push({ name, ok: !!ok, detail })
  if (!ok) fail.push(detail ? `${name}: ${detail}` : name)
}
const option = (name) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

function pickTarball() {
  const explicit = option('--tarball')
  if (explicit) return path.resolve(explicit)
  const dist = path.join(root, 'dist')
  const candidates = fs.existsSync(dist)
    ? fs.readdirSync(dist).filter((f) => /^dsh-companion-suite-\d+\.\d+\.\d+.*\.tgz$/.test(f)).map((f) => path.join(dist, f))
    : []
  if (!candidates.length) throw new Error('dist/ 下没有 dsh-companion-suite-*.tgz，请先打包')
  candidates.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)
  return candidates[0]
}

let tarball
try {
  tarball = pickTarball()
  check('tarball 存在', fs.existsSync(tarball), tarball)
  if (!fs.existsSync(tarball)) throw new Error('tarball 不存在')

  const repoPkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-suite-gate-'))
  try {
    const tar = spawnSync('tar', ['-xzf', tarball, '-C', tmp], { encoding: 'utf8' })
    check('解包 tarball', tar.status === 0, tar.stderr?.trim() || '')
    const pkgRoot = path.join(tmp, 'package')
    const tgzPkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
    check('包名正确', tgzPkg.name === 'dsh-companion-suite', String(tgzPkg.name))
    check('仓库与 tarball 版本一致', tgzPkg.version === repoPkg.version, `${tgzPkg.version} != ${repoPkg.version}`)
    check('tarball 文件名版本一致', path.basename(tarball).includes(`-${tgzPkg.version}.tgz`), path.basename(tarball))

    const pack = spawnSync(process.execPath, [path.join(root, 'scripts/verify-pack.mjs'), '--tarball', tarball], { encoding: 'utf8' })
    check('verify-pack 通过', pack.status === 0, (pack.stderr || pack.stdout || '').split('\n').slice(-6).join(' | '))

    const main = fs.readFileSync(path.join(pkgRoot, 'plugins/pet/desktop/main.cjs'), 'utf8')
    check('窗口兜底: show() fallback 存在', main.includes("if (win && !win.isDestroyed() && !win.isVisible()) win.show();"))
    check('窗口兜底: window-ready 日志存在', main.includes("voiceLog('window-ready'"))
    check('窗口兜底: visibility-retry 存在', main.includes("voiceLog('visibility-retry'"))
    const preload = fs.readFileSync(path.join(pkgRoot, 'plugins/pet/desktop/preload.cjs'), 'utf8')
    check('渲染器握手: preload 订阅后请求补帧', preload.includes("ipcRenderer.on('pet:update', listener)") && preload.includes("ipcRenderer.send('pet:frame-request')"))
    check('渲染器握手: main 收到补帧请求后重发 lastFrame', main.includes("ipcMain.on('pet:frame-request'") && main.includes("event.sender.send('pet:update', lastFrame)"))
    check('渲染器握手: geometry-request 也重发 lastFrame', /pet:geometry-request[\s\S]{0,220}if \(lastFrame\) event\.sender\.send\('pet:update', lastFrame\)/.test(main))
    check('语音自愈: healChatPin 存在', main.includes('function healChatPin('))
    check('语音自愈: 快照缺 pin 时可探测提交', main.includes("voiceLog('pin-pending-host-check'"))
    check('语音自愈: chat-rebind 保留', main.includes("voiceLog('chat-rebind'"))
    check('语音层: voice-hotkey.cjs 存在', fs.existsSync(path.join(pkgRoot, 'plugins/pet/desktop/voice-hotkey.cjs')))
    check('语音层: voice-hotkey-win.cs 存在', fs.existsSync(path.join(pkgRoot, 'plugins/pet/desktop/voice-hotkey-win.cs')))
    const host = fs.readFileSync(path.join(pkgRoot, 'plugins/pet/dist/index.js'), 'utf8')
    check('桌宠宿主: chat-probe 保留', host.includes('action.type === "chat-probe"'))
    check('桌宠宿主: 会话加载逐条容错', host.includes('Desktop pet session ${item.sessionId} skipped'))
    const patch = fs.readFileSync(path.join(pkgRoot, 'cordis.patch.yml'), 'utf8')
    check('套件补丁: 内置桌宠入口存在', patch.includes('id: companion-suite-pet') && patch.includes('name: ./plugins/pet/dist/index.js'))
    check('套件补丁: 停用原版桌宠避免双进程', /- id: dsh-coopanion\s*\n\s*disabled: true/.test(patch))
    const cmListen = fs.readFileSync(path.join(pkgRoot, 'plugins/cloudmusic/lib/listen.mjs'), 'utf8')
    check('陪听事件: user/message 必须带 role user', /followup\(\{[^}]*role:\s*'user'/.test(cmListen))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }

  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(tarball)).digest('hex')
  const report = { ok: fail.length === 0, version: repoPkg.version, tarball, sha256, checks, failures: fail }
  if (argv.includes('--json')) console.log(JSON.stringify(report, null, 2))
  else {
    for (const c of checks) console.log(`${c.ok ? 'PASS' : 'FAIL'} ${c.name}${c.detail ? ' — ' + c.detail : ''}`)
    console.log(`释出版本: ${repoPkg.version}\nsha256: ${sha256}`)
    console.log(report.ok ? '发布门禁：全部通过（允许进入上传步骤）' : `发布门禁：失败 ${fail.length} 项（禁止发布）`)
  }
  process.exitCode = report.ok ? 0 : 1
} catch (error) {
  console.error(`发布门禁异常: ${error?.message ?? error}`)
  process.exitCode = 1
}
