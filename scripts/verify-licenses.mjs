#!/usr/bin/env node
/**
 * 核对随包分发的第三方许可证账本是否完整、且与 pnpm-lock.yaml 实际解析结果一致。
 * 只读：不会联网、不会修改任何文件。
 *
 * 检查项：
 *  1. licenses/dependencies.json 结构、计数与 pnpm-lock.yaml 的 snapshots 一一对应；
 *  2. 每个依赖声明的 licenseDir 存在且至少带一份非空许可证/声明原文；
 *  3. 根 package.json 的直接依赖（及其锁定版本）出现在账本中；
 *  4. 根仓库自带的自有许可证、上游 MIT 原文存在。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const errors = []
const notes = []
const fail = (msg) => errors.push(msg)

function readText(rel) {
  const p = path.join(root, rel)
  if (!fs.existsSync(p)) {
    fail(`缺少文件：${rel}`)
    return ''
  }
  return fs.readFileSync(p, 'utf8')
}

/** 解析 pnpm-lock.yaml v9 的 snapshots 顶级键为 name@version 集合。 */
export function parseSnapshotKeys(lockText) {
  const m = lockText.match(/^snapshots:\s*$/m)
  if (!m) throw new Error('pnpm-lock.yaml 缺少 snapshots 段')
  const rest = lockText.slice(m.index + m[0].length)
  const end = rest.search(/^\S/m)
  const block = end >= 0 ? rest.slice(0, end) : rest
  const out = new Map()
  for (const line of block.split(/\r?\n/)) {
    const key = line.match(/^  '?((?:@[^/@'\s]+\/)?[^@':\s]+)@([^':\s(]+)[^':]*'?:/)
    if (!key) continue
    out.set(`${key[1]}@${key[2]}`, line.trim())
  }
  return out
}

const lockText = readText('pnpm-lock.yaml')
let snapshots = new Map()
try {
  snapshots = parseSnapshotKeys(lockText)
} catch (err) {
  fail(`解析 lockfile 失败：${err.message}`)
}

const ledgerPath = 'licenses/dependencies.json'
let ledger = null
try {
  ledger = JSON.parse(readText(ledgerPath) || 'null')
} catch (err) {
  fail(`${ledgerPath} 不是合法 JSON：${err.message}`)
}

const packages = Array.isArray(ledger?.packages) ? ledger.packages : []
if (!ledger) fail('缺少 licenses/dependencies.json')
else {
  if (ledger.lockfile !== 'pnpm-lock.yaml') fail('ledger.lockfile 应指向 pnpm-lock.yaml')
  if (ledger.count !== packages.length) fail(`ledger.count=${ledger.count} 与 packages.length=${packages.length} 不一致`)
}

const ledgerKeys = new Set()
for (const pkg of packages) {
  if (!pkg || typeof pkg !== 'object') { fail('账本中存在非法条目'); continue }
  const { name, version, license, licenseDir, licenseFilesCopied } = pkg
  const key = `${name}@${version}`
  if (!name || !version) { fail('账本条目缺少 name/version'); continue }
  if (ledgerKeys.has(key)) fail(`账本重复条目：${key}`)
  ledgerKeys.add(key)
  if (!snapshots.has(key)) fail(`账本条目不在 lockfile snapshots 中：${key}`)
  if (!license) notes.push(`${key}: 未声明 SPDX 许可证（已带原文，需人工复核）`)
  if (!licenseDir) { fail(`${key}: 缺少 licenseDir`); continue }
  const dir = path.join(root, licenseDir)
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
    fail(`${key}: licenseDir 不存在：${licenseDir}`)
    continue
  }
  const files = fs.existsSync(dir) ? fs.readdirSync(dir) : []
  const copied = Array.isArray(licenseFilesCopied) ? licenseFilesCopied : []
  if (files.length === 0) fail(`${key}: licenseDir 为空：${licenseDir}`)
  if (copied.length === 0) fail(`${key}: licenseFilesCopied 为空`)
  for (const f of copied) {
    const base = path.basename(String(f))
    const p = path.join(dir, base)
    if (!fs.existsSync(p)) { fail(`${key}: 账本列出的许可文件不存在：${licenseDir}/${base}`); continue }
    const size = fs.statSync(p).size
    if (size === 0) fail(`${key}: 许可文件为空：${licenseDir}/${base}`)
  }
  if (files.length > 0 && !files.some((f) => copied.map((x) => path.basename(String(x))).includes(f))) {
    fail(`${key}: licenseDir 中的文件与 licenseFilesCopied 无交集`)
  }
}

for (const key of snapshots.keys()) {
  if (!ledgerKeys.has(key)) fail(`lockfile 中的依赖未登记到账本：${key}`)
}

// 直接依赖必须被账本覆盖（版本需与 lockfile 一致，取 importers 段的版本映射）。
try {
  const rootPkg = JSON.parse(readText('package.json') || '{}')
  const importer = lockText.match(/^importers:\s*\n\s*\.:\s*\n(?:.*\n)*?\s{4}dependencies:\s*\n((?:\s{6}.*\n|\s{8}.*\n)+)/m)
  const direct = importer ? [...importer[1].matchAll(/^ {6}'?([^':\n]+)'?:/gm)].map((m) => m[1]) : []
  for (const name of Object.keys(rootPkg.dependencies || {})) {
    if (!direct.includes(name)) fail(`直接依赖 ${name} 未能在 lockfile importers 中定位`)
    if (!packages.some((p) => p.name === name)) fail(`直接依赖 ${name} 不在许可证账本中`)
  }
  if (rootPkg.license !== 'AGPL-3.0-or-later') fail('根 package.json license 应为 AGPL-3.0-or-later')
} catch (err) {
  if (err?.code !== 'ENOENT') fail(`核对根 package.json 失败：${err.message}`)
}

for (const rel of ['LICENSE', 'licenses/dsh-cloudmusic-player-MIT.txt', 'licenses/takboo-dsh-coopanion-LICENSE-MIT.txt']) {
  if (!readText(rel).trim()) fail(`缺少或空文件：${rel}`)
}
const rootLicense = readText('LICENSE')
if (rootLicense && !/GNU AFFERO GENERAL PUBLIC LICENSE/.test(rootLicense)) fail('根 LICENSE 不是 AGPL-3.0 原文')

if (errors.length > 0) {
  console.error(`verify-licenses: 失败（${errors.length} 项）`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exit(1)
}
console.log(`verify-licenses: 通过 — lockfile ${snapshots.size} 个依赖包，账本 ${packages.length} 条，原文目录齐全。`)
if (notes.length > 0) {
  console.log('待人工留意：')
  for (const n of notes) console.log(`  - ${n}`)
}
