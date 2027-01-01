/**
 * dsh-companion-suite-setup —— 套件详情页「运行环境与试听」宿主半边
 * 只做本机体检、公开素材下载、解压与内置示例语音播放；不读取/上传任何账号凭据。
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-companion-suite-setup'
export const inject = ['webServer']

const NS = '/api/companion-suite-setup'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const ASSETS = path.join(HERE, 'assets')
const VOICE_ZIP_URL = 'https://github.com/youhuen/dsh-companion-suite/releases/download/v0.3.5/voice-openers-0.3.5.zip'
const VOICE_ZIP_SHA256 = 'a7e9f6369993ae7541eaafcbd323db608967c720ed0c30c6cd6bef90997f53fd'
const VOICE_ZIP_SIZE = 321007

const DEMO_VOICES = [
  { id: 'opener-1', name: '打招呼', text: '你好呀，我是大肥鱼，库...', file: 'opener-1.wav' },
  { id: 'opener-2', name: '稍等一下', text: '稍等一下呀，我这就说给你听哦。', file: 'opener-2.wav' },
]

function suiteRoot(cfg) {
  if (typeof cfg?.rootDir === 'string' && cfg.rootDir.trim()) return path.resolve(cfg.rootDir.trim())
  if (process.env.DSH_SUITE_SETUP_ROOT) return path.resolve(process.env.DSH_SUITE_SETUP_ROOT)
  const dshHome = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(dshHome, 'companion-suite')
}

function sendJson(res, status, payload) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req, limit = 16384) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > limit) throw new Error('body too large')
  }
  return raw ? JSON.parse(raw) : {}
}

async function httpAlive(url, timeoutMs = 600) {
  if (!url) return false
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) })
    return r.ok || r.status === 404
  } catch {
    return false
  }
}

function readManifest(cfg) {
  if (typeof cfg?.manifestPath === 'string' && cfg.manifestPath.trim()) {
    try {
      const parsed = JSON.parse(fs.readFileSync(cfg.manifestPath.trim(), 'utf8'))
      if (Array.isArray(parsed?.components)) return parsed.components
    } catch {
      /* 清单读不到时回退内置 */
    }
  }
  return [
    {
      id: 'core',
      name: '大肥鱼核心插件与详情界面',
      description: '对话、陪听、语音、记忆、观景台、共享进度卡与设置面板（随套件自带，含内置修复版 Coopanion 桌宠）',
      kind: 'bundled',
      required: true,
      ready: true,
    },
    {
      id: 'openers',
      name: '内置开场问候语音',
      description: 'yu01 音色预合成的两句问候；首块合成慢时先播它，保证 5 秒内开口。',
      kind: 'bundled',
      ready: true,
      sizeBytes: 419288,
    },
    {
      id: 'voice-pack',
      name: '开场语音补充包（可一键下载）',
      description: '下载后自动校验 SHA256、解压到套件语音目录并复检；装过就不会重复下载。',
      kind: 'download',
      downloadUrl: VOICE_ZIP_URL,
      sha256: VOICE_ZIP_SHA256,
      sizeBytes: VOICE_ZIP_SIZE,
      target: 'voice/openers',
      marker: 'opener-1.wav',
      sourceUrl: 'https://github.com/youhuen/dsh-companion-suite',
      sourceNote: '本项目 MIT 许可的自制 yu01 示例语音，由本套件 GitHub Release 分发。',
    },
    {
      id: 'yuvoice',
      name: 'YuVoice Studio 变声引擎（yu01 RVC）',
      description: '变声服务约 6.2 GB；上游官方分发，本套件只做本机体检、不转存你的账号或模型。',
      kind: 'external',
      probeUrl: 'http://127.0.0.1:7801/api/v1/system',
      sizeBytes: 6222900000,
      sourceUrl: 'https://github.com/youhuen/dsh-companion-suite/blob/main/docs/SOURCES.md',
      sourceNote: '来源、许可与本地导入位置见来源清单（docs/SOURCES.md）。',
    },
    {
      id: 'gpt-sovits',
      name: 'GPT-SoVITS 语音合成运行时',
      description: '语音合成服务约 15 GB；开源上游 RVC-Boss/GPT-SoVITS，本套件不重新上传引擎和模型。',
      kind: 'external',
      probeUrl: 'http://127.0.0.1:9882/docs',
      sizeBytes: 14967900000,
      sourceUrl: 'https://github.com/RVC-Boss/GPT-SoVITS',
      sourceNote: 'MIT 许可；按上游发布安装后，把本机服务地址/模型路径填进套件语音设置即可。',
    },
  ]
}

async function componentStatus(comp, root) {
  const base = {
    id: comp.id,
    name: comp.name,
    description: comp.description || '',
    kind: comp.kind || 'bundled',
    required: comp.required === true,
    sourceUrl: comp.sourceUrl || '',
    sourceNote: comp.sourceNote || '',
    downloadUrl: comp.downloadUrl || '',
    sizeBytes: Number(comp.sizeBytes) || 0,
    canDownload: comp.kind === 'download' && !!comp.downloadUrl,
  }
  if (comp.kind === 'bundled') return { ...base, ready: comp.ready !== false, status: 'ready', detail: '随套件自带' }
  if (comp.kind === 'download') {
    const marker = path.join(root, comp.target || comp.id, comp.marker || '')
    const ready = comp.marker ? fs.existsSync(marker) : false
    return { ...base, ready, status: ready ? 'ready' : 'missing', detail: ready ? `已安装：${marker}` : '尚未下载安装' }
  }
  if (comp.kind === 'external') {
    const ready = await httpAlive(comp.probeUrl)
    return {
      ...base,
      ready,
      status: ready ? 'ready' : 'missing',
      detail: ready ? '本机服务在线' : '未检测到本机服务（可安装上游官方版本或配置本地路径后重新体检）',
    }
  }
  return { ...base, ready: false, status: 'missing', detail: '未知组件类型' }
}

function runCommand(file, args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { windowsHide: true, stdio: 'ignore' })
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* ignore */ }
      reject(new Error(`${file} 超时`))
    }, timeoutMs)
    child.on('error', (err) => { clearTimeout(timer); reject(err) })
    child.on('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else reject(new Error(`${file} exit ${code}`))
    })
  })
}

async function extractZip(zipPath, dest) {
  await fsp.mkdir(dest, { recursive: true })
  try {
    await runCommand('tar', ['-xf', zipPath, '-C', dest])
  } catch (err) {
    if (process.platform === 'win32') {
      await runCommand('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`])
    } else {
      throw err
    }
  }
}

function register(ctx, cfg) {
  const webServer = ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') return
  const root = suiteRoot(cfg)
  const jobs = new Map()
  const activeByComponent = new Map()

  const makeJob = (component) => {
    const job = {
      id: crypto.randomUUID(),
      componentId: component.id,
      state: 'queued',
      received: 0,
      total: Number(component.sizeBytes) || 0,
      error: '',
      startedAt: Date.now(),
      finishedAt: 0,
      cancelled: false,
    }
    jobs.set(job.id, job)
    return job
  }

  const runInstall = async (component, job) => {
    const part = path.join(root, 'downloads', `${component.id}.part`)
    const zip = path.join(root, 'downloads', `${component.id}.zip`)
    const stage = path.join(root, 'downloads', `${component.id}-extract`)
    const dest = path.join(root, component.target || component.id)
    job.state = 'running'
    try {
      await fsp.mkdir(path.dirname(part), { recursive: true })
      const r = await fetch(component.downloadUrl, { signal: AbortSignal.timeout(180000), redirect: 'follow' })
      if (!r.ok || !r.body) throw new Error(`下载失败 HTTP ${r.status}`)
      const len = Number(r.headers.get('content-length')) || 0
      if (len > 0) job.total = len
      const hash = crypto.createHash('sha256')
      const out = fs.createWriteStream(part)
      try {
        for await (const chunk of r.body) {
          if (job.cancelled) throw new Error('已取消')
          hash.update(chunk)
          job.received += chunk.length
          if (!out.write(chunk)) await new Promise((resolve) => out.once('drain', resolve))
        }
      } finally {
        await new Promise((resolve, reject) => out.end((err) => (err ? reject(err) : resolve())))
      }
      if (component.sha256 && hash.digest('hex').toLowerCase() !== String(component.sha256).toLowerCase()) {
        throw new Error('SHA256 校验失败，拒绝安装')
      }
      await fsp.rename(part, zip)
      await fsp.rm(stage, { recursive: true, force: true })
      await extractZip(zip, stage)
      job.state = 'installing'
      await fsp.mkdir(dest, { recursive: true })
      const entries = await fsp.readdir(stage, { withFileTypes: true })
      const dirs = entries.filter((e) => e.isDirectory())
      const files = entries.filter((e) => e.isFile())
      const sourceRoot = files.length === 0 && dirs.length === 1 ? path.join(stage, dirs[0].name) : stage
      for (const rel of await fsp.readdir(sourceRoot)) {
        const from = path.join(sourceRoot, rel)
        const to = path.join(dest, rel)
        await fsp.rm(to, { recursive: true, force: true })
        await fsp.cp(from, to, { recursive: true })
      }
      if (component.marker && !fs.existsSync(path.join(dest, component.marker))) {
        throw new Error(`安装完成但缺少标记文件 ${component.marker}`)
      }
      await fsp.rm(stage, { recursive: true, force: true })
      await fsp.rm(zip, { force: true })
      job.state = 'done'
      job.finishedAt = Date.now()
    } catch (err) {
      job.state = 'error'
      job.error = String(err?.message ?? err).slice(0, 300)
      job.finishedAt = Date.now()
      try { await fsp.rm(part, { force: true }) } catch { /* ignore */ }
    } finally {
      activeByComponent.delete(component.id)
    }
  }

  const route = (routePath, methods, fn) => ({
    kind: 'exact',
    path: routePath,
    auth: 'required',
    handler: async (req, res) => {
      try {
        const method = String(req.method || 'GET').toUpperCase()
        if (!methods.includes(method)) {
          res.setHeader('Allow', methods.join(', '))
          return sendJson(res, 405, { ok: false, error: 'method_not_allowed' })
        }
        await fn(req, res)
      } catch (err) {
        sendJson(res, 500, { ok: false, error: 'internal', detail: String(err?.message ?? err).slice(0, 300) })
      }
    },
  })

  const routes = [
    route(`${NS}/status`, ['GET'], async (req, res) => {
      const manifest = readManifest(cfg)
      const components = []
      for (const comp of manifest) components.push(await componentStatus(comp, root))
      const summary = {
        total: components.length,
        ready: components.filter((c) => c.ready).length,
        missing: components.filter((c) => !c.ready).map((c) => c.id),
      }
      const activeJobs = [...jobs.values()].filter((j) => j.state === 'queued' || j.state === 'running' || j.state === 'installing')
      const demoVoices = DEMO_VOICES.map((v) => ({
        id: v.id,
        name: v.name,
        text: v.text,
        ready: fs.existsSync(path.join(ASSETS, v.file)),
        audioUrl: `${NS}/audio?name=${encodeURIComponent(v.file)}`,
      }))
      sendJson(res, 200, { ok: true, root, components, summary, jobs: activeJobs, demoVoices })
    }),
    route(`${NS}/install`, ['POST'], async (req, res) => {
      const body = await readJsonBody(req)
      const component = readManifest(cfg).find((c) => c.id === String(body.id || ''))
      if (!component) return sendJson(res, 404, { ok: false, error: 'unknown_component' })
      if (component.kind !== 'download' || !component.downloadUrl) {
        return sendJson(res, 400, { ok: false, error: 'not_downloadable', detail: '该组件没有可自动下载的公开地址，请按来源说明安装。' })
      }
      if (activeByComponent.has(component.id)) {
        const id = activeByComponent.get(component.id)
        return sendJson(res, 409, { ok: false, error: 'busy', job: jobs.get(id) })
      }
      const job = makeJob(component)
      activeByComponent.set(component.id, job.id)
      void runInstall(component, job)
      sendJson(res, 202, { ok: true, job })
    }),
    route(`${NS}/job`, ['GET'], async (req, res) => {
      const url = new URL(req.url || '', 'http://localhost')
      const id = url.searchParams.get('id') || ''
      const job = jobs.get(id)
      if (!job) return sendJson(res, 404, { ok: false, error: 'unknown_job' })
      sendJson(res, 200, { ok: true, job })
    }),
    route(`${NS}/cancel`, ['POST'], async (req, res) => {
      const body = await readJsonBody(req)
      const job = jobs.get(String(body.id || ''))
      if (!job) return sendJson(res, 404, { ok: false, error: 'unknown_job' })
      job.cancelled = true
      if (job.state === 'queued' || job.state === 'running' || job.state === 'installing') {
        job.state = 'error'
        job.error = '已取消'
        job.finishedAt = Date.now()
      }
      sendJson(res, 200, { ok: true, job })
    }),
    route(`${NS}/audio`, ['GET'], async (req, res) => {
      const url = new URL(req.url || '', 'http://localhost')
      const file = path.basename(url.searchParams.get('name') || 'opener-1.wav')
      if (!DEMO_VOICES.some((v) => v.file === file)) return sendJson(res, 404, { ok: false, error: 'unknown_audio' })
      try {
        const buf = await fsp.readFile(path.join(ASSETS, file))
        res.statusCode = 200
        res.setHeader('content-type', 'audio/wav')
        res.setHeader('cache-control', 'no-store')
        res.end(buf)
      } catch {
        sendJson(res, 404, { ok: false, error: 'audio_missing' })
      }
    }),
    route(`${NS}/speak`, ['POST'], async (req, res) => {
      const body = await readJsonBody(req)
      const text = String(body.text || '').slice(0, 200)
      if (!text.trim()) return sendJson(res, 400, { ok: false, error: 'empty_text' })
      const picked = /稍等/.test(text) ? DEMO_VOICES[1] : DEMO_VOICES[0]
      if (!fs.existsSync(path.join(ASSETS, picked.file))) return sendJson(res, 503, { ok: false, error: 'voice_missing' })
      sendJson(res, 200, {
        ok: true,
        demo: true,
        text: picked.text,
        audioUrl: `${NS}/audio?name=${encodeURIComponent(picked.file)}`,
        note: '试听使用内置的预合成开场语；“自定义文本实时合成”需本机 TTS/RVC 在线后由陪听/自动朗读使用。',
      })
    }),
  ]
  for (const r of routes) ctx.effect(() => webServer.register(r))
}

export function apply(ctx, config) {
  try {
    register(ctx, config || {})
  } catch (err) {
    console.warn('[dsh-companion-suite-setup] 初始化失败：', err?.message ?? err)
  }
}
