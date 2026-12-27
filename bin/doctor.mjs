#!/usr/bin/env node
/**
 * dsh-companion-suite 安装前/升级后自检（只读）。
 *
 * 用法：
 *   node bin/doctor.mjs [--profile <名字>] [--profile-dir <DSH profile 目录>] [--json]
 *
 * 不会安装/停用/修改任何插件，也不会读取或输出任何密钥。
 * 退出码：0 = 没有冲突/错误（可有提示）；1 = 发现冲突或 profile 无法读取。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const LEGACY_PLUGIN_IDS = Object.freeze([
  'dsh-cloudmusic-player',
  'dsh-dialogue-viewer',
])

const MIN_NODE = [22, 19, 0]

export function parseArgs(argv) {
  const out = { profile: process.env.DSH_PROFILE || 'desktop', profileDir: '', json: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--json') out.json = true
    else if (a === '--profile') out.profile = argv[++i] || ''
    else if (a === '--profile-dir') out.profileDir = argv[++i] || ''
    else if (a === '--help' || a === '-h') out.help = true
    else throw new Error(`未知参数：${a}`)
  }
  return out
}

export function compareVersion(a, b) {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d !== 0) return d
  }
  return 0
}

/**
 * 纯函数：根据 profile 目录中的 package.json / cordis.patch.yml 内容给出诊断结果。
 * 便于离线测试，不访问文件系统。
 */
export function diagnoseProfile({ dir, pkgText, patchText, nodeVersion = process.versions.node, suiteVersion = '' }) {
  const checks = []
  const add = (level, id, message, hint = '') => checks.push({ level, id, message, ...(hint ? { hint } : {}) })
  const nodeOk = compareVersion(nodeVersion, MIN_NODE.join('.')) >= 0
  add(nodeOk ? 'ok' : 'fail', 'node', `Node.js ${nodeVersion}（要求 >= ${MIN_NODE.join('.')}）`, nodeOk ? '' : '请先升级 Node.js。')

  let pkg = null
  try {
    if (typeof pkgText !== 'string' || pkgText.trim() === '') throw new Error('empty')
    pkg = JSON.parse(pkgText)
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('not an object')
  } catch {
    add('fail', 'profile', 'profile 的 package.json 不存在或不是合法 JSON，无法确认已装插件', `检查目录：${dir}`)
    return { dir, ok: false, checks, installed: [], conflicts: [] }
  }
  const deps = pkg?.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {}
  const bundles = Array.isArray(pkg?.dsh?.profile?.bundles) ? pkg.dsh.profile.bundles : []
  const patch = typeof patchText === 'string' ? patchText : ''
  const installed = Object.keys(deps)
  const suiteInstalled = Object.prototype.hasOwnProperty.call(deps, 'dsh-companion-suite')
  const suiteVersionActual = suiteInstalled ? String(deps['dsh-companion-suite']).replace(/^[~^=]/, '') : ''

  const conflicts = []
  for (const id of LEGACY_PLUGIN_IDS) {
    const inDeps = Object.prototype.hasOwnProperty.call(deps, id)
    const inBundles = bundles.includes(id)
    // cordis.patch.yml 里以插件名作为独立行/键出现（排除本套件自有子路径）
    const inPatch = new RegExp(`(^|[\\s'"-])${id}(?:$|[\\s'":#])`, 'm').test(patch)
    if (inDeps || inBundles || inPatch) {
      const where = [inDeps ? 'package.json dependencies' : '', inBundles ? 'dsh.profile.bundles' : '', inPatch ? 'cordis.patch.yml' : ''].filter(Boolean).join('、')
      conflicts.push({ id, where })
      add('fail', `conflict:${id}`, `检测到旧插件 ${id}（出现在：${where}）`, `套件已内置同等能力；请在 DSH 插件管理里先停用/卸载旧 ${id}（保留其数据目录），再启用 dsh-companion-suite，避免工具/服务重名。`)
    } else {
      add('ok', `conflict:${id}`, `未检测到旧插件 ${id}`)
    }
  }

  if (suiteInstalled) {
    add('ok', 'suite', `已安装 dsh-companion-suite（声明版本 ${suiteVersionActual}${suiteVersion && suiteVersionActual !== suiteVersion ? `，当前命令来自 ${suiteVersion}` : ''}）`)
  } else {
    add('info', 'suite', '当前 profile 尚未安装 dsh-companion-suite', '安装/启用后重新运行本自检。')
  }

  // 仅提示常见可选/宿主能力，不把这些当成套件缺失。
  const optional = ['@takboo/dsh-coopanion', 'dsh-dfy-voice', 'dsh-soul-md', 'dsh-whale-memory']
  const present = optional.filter((id) => Object.prototype.hasOwnProperty.call(deps, id) || bundles.includes(id))
  add('info', 'optional', present.length ? `检测到可选/外部组件：${present.join('、')}` : '未检测到可选/外部组件（套件核心功能不依赖它们；桌宠/语音等可选能力需另行配置）')

  const ok = checks.every((c) => c.level !== 'fail')
  return { dir, ok, installed, suiteInstalled, conflicts, checks }
}

export function resolveProfileDir(args) {
  if (args.profileDir) return path.resolve(args.profileDir)
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'profiles', args.profile || 'desktop')
}

export function runDoctor(args) {
  const dir = resolveProfileDir(args)
  const pkgPath = path.join(dir, 'package.json')
  const patchPath = path.join(dir, 'cordis.patch.yml')
  let pkgText = null
  try { pkgText = fs.readFileSync(pkgPath, 'utf8') } catch { pkgText = null }
  let patchText = ''
  try { patchText = fs.readFileSync(patchPath, 'utf8') } catch { patchText = '' }
  let suiteVersion = ''
  try {
    const selfPath = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json')
    suiteVersion = JSON.parse(fs.readFileSync(selfPath, 'utf8')).version || ''
  } catch { /* 仅用于展示 */ }
  const result = diagnoseProfile({ dir, pkgText, patchText, suiteVersion })
  result.profileReadable = pkgText !== null
  return result
}

function main() {
  let args
  try { args = parseArgs(process.argv.slice(2)) } catch (err) {
    console.error(`doctor: ${err.message}`)
    process.exitCode = 2
    return
  }
  if (args.help) {
    console.log('用法：node bin/doctor.mjs [--profile <名字>] [--profile-dir <目录>] [--json]\n只读自检：Node 版本、DSH profile、旧插件冲突。不会修改任何文件。')
    return
  }
  const result = runDoctor(args)
  if (args.json) {
    console.log(JSON.stringify(result, null, 2))
  } else {
    console.log(`dsh-companion-suite 自检（只读）— profile: ${result.dir}`)
    for (const c of result.checks) {
      const tag = c.level === 'ok' ? '[ OK ]' : c.level === 'warn' ? '[WARN]' : c.level === 'fail' ? '[FAIL]' : '[INFO]'
      console.log(`${tag} ${c.message}`)
      if (c.hint && c.level !== 'ok') console.log(`       → ${c.hint}`)
    }
    console.log(result.ok ? '结论：未发现阻断性冲突。' : '结论：存在问题，请先按上面的提示处理（本工具没有改动任何文件）。')
  }
  if (!result.ok) process.exitCode = 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main()
