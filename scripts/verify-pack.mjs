#!/usr/bin/env node
/**
 * 打包卫生检查：对 `pnpm pack` 产出的真实 tarball 解包后逐文件核对。
 *
 * 用法：node scripts/verify-pack.mjs [--tarball <路径>] [--json]
 * 不指定 --tarball 时自动优先使用 dist/ 下的 dsh-companion-suite-*.tgz，其次仓库根目录下的同名 tarball。
 *
 * 核对：必需文件齐全；无 .git/密钥/个人路径/模型权重/受限美术；文件清单与体量合理。
 * 只读 tarball（解到系统临时目录，检查后清理）。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const errors = []
const warnings = []
const fail = (m) => errors.push(m)

const REQUIRED = [
  'package.json',
  'cordis.patch.yml',
  'LICENSE',
  'README.md',
  'CHANGELOG.md',
  'THIRD_PARTY_NOTICES.md',
  'plugins/cloudmusic/package.json',
  'plugins/cloudmusic/index.js',
  'plugins/cloudmusic/lib/discover.mjs',
  'plugins/cloudmusic/lib/listen.mjs',
  'plugins/cloudmusic/lib/listen-route.mjs',
  'plugins/cloudmusic/test/listen-route.test.mjs',
  'plugins/cloudmusic/README.md',
  'plugins/cloudmusic/CHANGELOG.md',
  'plugins/cloudmusic/LICENSE',
  'plugins/dialogue/package.json',
  'plugins/dialogue/lib/index.js',
  'plugins/dialogue/lib/client.js',
  'plugins/daily-progress/package.json',
  'plugins/daily-progress/index.js',
  'plugins/daily-progress/LICENSE',
  'plugins/daily-progress/README.md',
  'plugins/setup/package.json',
  'plugins/setup/index.js',
  'plugins/setup/client.js',
  'plugins/setup/README.md',
  'plugins/setup/icon.svg',
  'plugins/setup/assets/opener-1.wav',
  'plugins/setup/assets/opener-2.wav',
  'plugins/dfy-voice/package.json',
  'plugins/dfy-voice/index.js',
  'plugins/dfy-voice/autospeak.js',
  'plugins/dfy-voice/LICENSE',
  'plugins/dfy-voice/README.md',
  'plugins/whale-memory/package.json',
  'plugins/whale-memory/index.js',
  'plugins/whale-memory/LICENSE',
  'plugins/whale-memory/README.md',
  'plugins/whale-town-viewer/package.json',
  'plugins/whale-town-viewer/lib/index.js',
  'plugins/whale-town-viewer/lib/client.js',
  'plugins/whale-town-viewer/icon.svg',
  'plugins/whale-town-viewer/LICENSE',
  'plugins/whale-town-viewer/README.md',
  'docs/SOURCES.md',
  'docs/MODELS.md',
  'docs/OPTIONAL_ADDONS.md',
  'docs/EXTENDING.md',
  'docs/PUBLISHING.md',
  'docs/COMPANION_MUTE_GATE.md',
  'licenses/dependencies.json',
  'licenses/dsh-cloudmusic-player-MIT.txt',
  'licenses/takboo-dsh-coopanion-LICENSE-MIT.txt',
  'bin/doctor.mjs',
  'scripts/verify-licenses.mjs',
  'scripts/verify-pack.mjs',
  'scripts/coopanion-mute-gate.mjs',
  'test/coopanion-mute-gate.test.mjs',
  'test/daily-progress.test.mjs',
  'test/dfy-voice.test.mjs',
  'test/whale-memory.test.mjs',
  'test/whale-town-viewer.test.mjs',
]

// 仅这些图片/图标属于随包内的 MIT 资源或本套件自研图标；其余美术（鲸鱼纹理、桌宠精灵、托盘图标等）一律不放行。
const ALLOWED_IMAGES = new Set([
  'package/plugins/cloudmusic/icon.svg',
  'package/plugins/cloudmusic/docs/subtitle-clean.png',
  'package/plugins/cloudmusic/docs/theme-compare.png',
  'package/plugins/setup/icon.svg',
  'package/plugins/whale-town-viewer/icon.svg',
])
// 0.3.5 起 setup 插件自带两条自产预合成开场语音（yu01 音色，不作为模型/引擎分发）；仅此两个 wav 放行。
const ALLOWED_AUDIO = new Set([
  'package/plugins/setup/assets/opener-1.wav',
  'package/plugins/setup/assets/opener-2.wav',
])
const IMAGE_RE = /\.(png|jpe?g|webp|gif|ico|icns|bmp|svg|ase|aseprite|psd|tga|tiff?)$/i
const FORBIDDEN_RE = /(^|\/)(\.git|\.github|\.env|\.env\..*|\.npmrc|node_modules|id_rsa|id_ed25519|cookies?\.json|.*\.(pem|key|p12|pfx|onnx|pth|pt|ckpt|safetensors|gguf|bin|index|wav|mp3|flac|m4a|ogg|zip|7z|rar|exe|dll|node|tgz|asar))(\/|$)/i
const SECRET_RES = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bnpm_[A-Za-z0-9]{25,}\b/,
  /\bsk-[A-Za-z0-9]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/,
]
const PERSONAL_RES = [
  // 本机个人盘路径（B 盘正反斜杠写法），上游文档里的通用 D 盘示例不算个人路径
  /(^|[^A-Za-z])B:[\\/]/i,
  // 扫描器自身也在 tarball 里：个人账号目录名用字符码拼出来，避免把标识写进发布物。
  new RegExp(`C:[\\\\/]+Users[\\\\/]+${[56, 49, 50, 57, 57].map((n) => String.fromCharCode(n)).join('')}\\b`, 'i'),
  new RegExp(`\\b${[56, 49, 50, 57, 57].map((n) => String.fromCharCode(n)).join('')}\\b`),
  /B:[\\/]?(聊天记录|日常|桌宠|Coopanion)/i,
]
const TEXT_EXT = /\.(m?js|cjs|json|md|txt|yml|yaml|ps1|cmd|sh|patch|html|css|ts|map)$/i

function findTarball(explicit) {
  if (explicit) return path.resolve(explicit)
  for (const dir of [path.join(root, 'dist'), root]) {
    if (!fs.existsSync(dir)) continue
    const found = fs.readdirSync(dir).filter((f) => /^dsh-companion-suite-.*\.tgz$/.test(f)).sort()
    if (found.length) return path.join(dir, found[found.length - 1])
  }
  return ''
}

function walk(dir, base = dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name)
    if (ent.isDirectory()) walk(full, base, out)
    else if (ent.isFile()) out.push({ full, rel: path.relative(base, full).split(path.sep).join('/') })
  }
  return out
}

function main() {
  let explicit = ''
  let asJson = false
  const argv = process.argv.slice(2)
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--tarball') explicit = argv[++i] || ''
    else if (argv[i] === '--json') asJson = true
    else { console.error(`未知参数：${argv[i]}`); process.exit(2) }
  }
  const tarball = findTarball(explicit)
  if (!tarball || !fs.existsSync(tarball)) {
    console.error('verify-pack: 找不到 tarball。请先运行 `pnpm pack --pack-destination dist`，或用 --tarball 指定路径。')
    process.exit(2)
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-companion-pack-'))
  try {
    const x = spawnSync('tar', ['-xzf', tarball, '-C', tmp], { encoding: 'utf8', windowsHide: true })
    if (x.error || x.status !== 0) {
      console.error(`verify-pack: 解包失败：${x.error?.message || x.stderr || x.status}`)
      process.exit(2)
    }
    const entries = fs.readdirSync(tmp)
    if (entries.length !== 1 || entries[0] !== 'package') fail(`tarball 顶层应只有 package/，实际：${entries.join(', ')}`)
    const pkgRoot = path.join(tmp, 'package')
    if (!fs.existsSync(pkgRoot)) { console.error('verify-pack: tarball 缺少 package/ 根目录'); process.exit(1) }
    const files = walk(pkgRoot)
    const rels = new Set(files.map((f) => f.rel))

    for (const req of REQUIRED) if (!rels.has(req)) fail(`缺少必需文件：${req}`)
    for (const rel of rels) {
      if (rel.startsWith('plugins/pet/')) fail(`套件不应再携带桌宠插件（会覆盖独立安装的 Coopanion）：${rel}`)
    }

    let total = 0
    for (const { full, rel } of files) {
      total += fs.statSync(full).size
      if (FORBIDDEN_RE.test(`package/${rel}`) && !ALLOWED_AUDIO.has(`package/${rel}`)) fail(`禁止打包的文件：${rel}`)
      if (IMAGE_RE.test(rel) && !ALLOWED_IMAGES.has(`package/${rel}`)) fail(`不在美术/图片白名单内的资源：${rel}`)
      if (TEXT_EXT.test(rel) || !path.extname(rel)) {
        const text = fs.readFileSync(full, 'utf8')
        for (const re of SECRET_RES) {
          if (re.test(text)) fail(`疑似密钥内容：${rel} 命中 ${re}`)
        }
        for (const re of PERSONAL_RES) {
          const m = text.match(re)
          if (m) fail(`疑似个人路径/标识：${rel} 命中 ${JSON.stringify(m[0])}`)
        }
        if (/[\u0000]/.test(text.slice(0, 2000))) warnings.push(`非文本文件用文本方式读取：${rel}`)
      } else if (!IMAGE_RE.test(rel)) {
        warnings.push(`未扫描内容的文件类型：${rel}`)
      }
    }

    if (rels.has('package.json')) {
      const pkg = JSON.parse(fs.readFileSync(path.join(pkgRoot, 'package.json'), 'utf8'))
      if (pkg.name !== 'dsh-companion-suite' || pkg.version !== '0.3.5') fail(`package.json 名称/版本不符：${pkg.name}@${pkg.version}`)
      if (pkg.license !== 'AGPL-3.0-or-later') fail(`package.json license 应为 AGPL-3.0-or-later，实际 ${pkg.license}`)
      if (pkg.dependencies?.['@takboo/dsh-coopanion']) fail('根依赖不应再携带 @takboo/dsh-coopanion（会覆盖用户自己的定制桌宠）')
      if (pkg.dependencies?.zod) fail('根依赖不应再携带 zod（仅旧内置桌宠使用）')
      if (pkg.dependencies && Object.keys(pkg.dependencies).some((k) => /cloudmusic|dialogue/.test(k))) fail('根依赖不应再单独依赖旧 cloudmusic/dialogue 插件（已内置）')
      if (pkg.private === true) fail('发布用 package.json 不能是 private')
    }
    if (rels.has('cordis.patch.yml')) {
      const patchText = fs.readFileSync(path.join(pkgRoot, 'cordis.patch.yml'), 'utf8')
      if (/^\s*- id: dsh-coopanion\b/m.test(patchText)) fail('cordis.patch.yml 不应再覆盖或停用 dsh-coopanion 宿主行')
      if (/^\s*- id:\s*companion-suite-pet\b/m.test(patchText)) fail('cordis.patch.yml 不应再插入 companion-suite-pet')
    }
    const cmPkg = rels.has('plugins/cloudmusic/package.json') ? JSON.parse(fs.readFileSync(path.join(pkgRoot, 'plugins/cloudmusic/package.json'), 'utf8')) : null
    if (cmPkg && cmPkg.name !== 'dsh-cloudmusic-player') {
      // 兼容旧数据目录/工具名可保留原插件 id；只需确认存在。
      warnings.push(`plugins/cloudmusic 包名：${cmPkg.name}`)
    }
    if (cmPkg && cmPkg.version !== '0.3.5') fail(`plugins/cloudmusic/package.json 版本不符：${cmPkg.version}`)
    for (const sub of ['daily-progress', 'dfy-voice', 'whale-memory', 'whale-town-viewer']) {
      const rel = `plugins/${sub}/package.json`
      const subPkg = rels.has(rel) ? JSON.parse(fs.readFileSync(path.join(pkgRoot, rel), 'utf8')) : null
      if (subPkg && subPkg.version !== '0.3.5') fail(`${rel} 版本不符：${subPkg.version}`)
      if (subPkg && subPkg.license !== 'MIT') fail(`${rel} license 应为 MIT，实际 ${subPkg.license}`)
    }
    const maxFile = 5 * 1024 * 1024
    for (const { full, rel } of files) if (fs.statSync(full).size > maxFile) fail(`单文件过大（>5MB）：${rel}`)
    if (total > 20 * 1024 * 1024) fail(`解包总体积过大（>20MB）：${total} 字节`)

    const result = {
      tarball,
      entries: files.length,
      unpackedBytes: total,
      required: REQUIRED.length,
      images: files.filter((f) => IMAGE_RE.test(f.rel)).map((f) => f.rel).sort(),
      warnings,
      errors,
      ok: errors.length === 0,
    }
    if (asJson) console.log(JSON.stringify(result, null, 2))
    else {
      console.log(`verify-pack: ${path.basename(tarball)} — ${files.length} 个文件，解包 ${(total / 1024).toFixed(1)} KiB`)
      console.log(`  必需文件 ${REQUIRED.length} 项齐全；图片仅白名单内 ${result.images.length} 个（cloudmusic 上游 MIT 资源 + 自研观景台图标）`)
      for (const w of warnings) console.log(`  [WARN] ${w}`)
      for (const e of errors) console.log(`  [FAIL] ${e}`)
      console.log(errors.length === 0 ? '  通过：未发现 .git/密钥/个人路径/模型/受限美术。' : `  失败：${errors.length} 项`)
    }
    if (errors.length > 0) process.exitCode = 1
  } finally {
    try { fs.rmSync(tmp, { recursive: true, force: true }) } catch { /* 忽略临时目录清理失败 */ }
  }
}

main()
