/**
 * autospeak.js —— dsh-dfy-voice 的自动朗读模块（Host 侧）
 *
 * 监听 session/event：
 *   助手最后一条文本 → turn/end(completed) → 清洗文本 → GPT-SoVITS 底声
 *   → YuVoice RVC(yu01) → Windows SoundPlayer 本机播放。
 * 只在根对话会话生效；用户发新消息时打断旧朗读；失败只记日志不打断文字回复。
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { connect } from 'node:net'

// 本机播放只用 Windows 自带的 PowerShell SoundPlayer；其它平台上自动朗读
// 仍可生成音频文件，但播放会返回“不支持”，不会让插件崩溃。
const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const SOUND_SCRIPT =
  "$ErrorActionPreference='Stop'; $p=New-Object System.Media.SoundPlayer $env:DFY_AUDIO_PATH; $p.PlaySync(); Write-Output 'SOUNDPLAYER_OK'"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// ------------------------------------------------------------ 引擎单实例锁
// 只放行一个进程启动 GPT-SoVITS：锁文件里记着持锁 PID；进程还活着就等待它拉起
// 服务，进程已退出或锁过期才接管。只负责启动防重，不改变任何推理/音频参数。
export function isProcessAlive(pid) {
  const n = Number(pid)
  if (!Number.isInteger(n) || n <= 0) return false
  try {
    process.kill(n, 0)
    return true
  } catch (e) {
    return e?.code === 'EPERM'
  }
}

export function readEngineLock(lockFile) {
  try {
    const j = JSON.parse(fs.readFileSync(lockFile, 'utf8'))
    return j && typeof j === 'object' ? j : null
  } catch {
    return null
  }
}

export function writeEngineLock(lockFile, pid) {
  try {
    fs.mkdirSync(path.dirname(lockFile), { recursive: true })
    fs.writeFileSync(lockFile, JSON.stringify({ pid: Number(pid), startedAt: Date.now() }), 'utf8')
    return true
  } catch {
    return false
  }
}

export function tryAcquireEngineLock(lockFile, ownerPid, staleMs = 10 * 60 * 1000) {
  const payload = JSON.stringify({ pid: Number(ownerPid), startedAt: Date.now() })
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      fs.mkdirSync(path.dirname(lockFile), { recursive: true })
      fs.writeFileSync(lockFile, payload, { encoding: 'utf8', flag: 'wx' })
      return { acquired: true, owner: Number(ownerPid) }
    } catch (e) {
      if (e?.code !== 'EEXIST') return { acquired: false, error: e?.message ?? String(e) }
    }
    const cur = readEngineLock(lockFile)
    const stale = !cur || !isProcessAlive(cur.pid) || (Number.isFinite(cur.startedAt) && Date.now() - cur.startedAt > staleMs)
    if (stale) {
      try {
        fs.rmSync(lockFile, { force: true })
      } catch {
        /* 忽略清理失败 */
      }
      continue
    }
    return { acquired: false, owner: Number(cur.pid) }
  }
  return { acquired: false }
}

export function releaseEngineLock(lockFile, ownerPid) {
  try {
    const cur = readEngineLock(lockFile)
    if (cur && Number(cur.pid) === Number(ownerPid)) fs.rmSync(lockFile, { force: true })
  } catch {
    /* 忽略清理失败 */
  }
}

function stamp() {
  const d = new Date()
  const p = (n, w = 2) => String(n).padStart(w, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`
}

/** 从 AssistantMessage 里只取 text 块，拼成可朗读原文。 */
export function extractAssistantText(message) {
  if (!message) return ''
  if (typeof message === 'string') return message
  const blocks = Array.isArray(message.content) ? message.content : Array.isArray(message.blocks) ? message.blocks : []
  return blocks
    .filter((b) => b && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n')
}

/**
 * 把桌宠 pet_say 的 script 转成可朗读文本：`【动作】` 是分段+动作标记，
 * `<动作>` 是行内动作标记；动作本身不发音，只念气泡里的字。
 * 分段处换成换行，交给分句器在句首断开。
 */
export function extractPetSaySpeech(script, maxChars = 1200) {
  let s = String(script ?? '')
  if (!s) return ''
  s = s.replace(/【[^】]*】/g, '\n').replace(/<[^<>]*>/g, '')
  return cleanForSpeech(s, maxChars)
}

/**
 * 同一轮里气泡文本与最终回复文本的相似度（字符二元组 Dice）。
 * 去掉【动作】/<动作> 标记、空白、标点和符号后比较；用于避免同一句话被
 * pet_say 气泡和 turn/end 最终回复各朗读一遍。纯函数，便于单测。
 */
export function speechSimilarity(a, b) {
  const norm = (s) => String(s ?? '')
    .toLowerCase()
    .replace(/【[^】]*】/g, '')
    .replace(/<[^<>]*>/g, '')
    .replace(/[\s\p{P}\p{S}]/gu, '')
  const A = norm(a)
  const B = norm(b)
  if (!A || !B) return 0
  if (A === B) return 1
  if (A.length < 2 || B.length < 2) return 0
  const grams = (s) => {
    const m = new Map()
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2)
      m.set(g, (m.get(g) ?? 0) + 1)
    }
    return m
  }
  const ma = grams(A)
  const mb = grams(B)
  let inter = 0
  for (const [g, c] of ma) {
    const d = mb.get(g)
    if (d) inter += Math.min(c, d)
  }
  return (2 * inter) / ((A.length - 1) + (B.length - 1))
}

/** 清洗 Markdown/代码/表情等不适合朗读的内容；超长时保留前段并补一句提示。 */
export function cleanForSpeech(raw, maxChars = 1200) {
  let t = String(raw ?? '')
  if (!t) return ''
  t = t.replace(/\r\n?/g, '\n')
  // 围栏代码整段跳过
  t = t.replace(/```[\s\S]*?```/g, ' ').replace(/```[\s\S]*$/g, ' ')
  // 图片与链接只保留可读文字
  t = t.replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  t = t.replace(/<(?:https?|mailto):[^>]+>/gi, ' ')
  t = t.replace(/https?:\/\/[^\s)]+/gi, ' ').replace(/www\.[^\s)]+/gi, ' ')
  // 行内代码与 HTML 标签
  t = t.replace(/`[^`\n]*`/g, ' ')
  t = t.replace(/<[^>]+>/g, ' ')
  // 常见 HTML 实体
  t = t.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, body) => {
    const k = String(body).toLowerCase()
    if (k === 'nbsp') return ' '
    if (k === 'amp') return '和'
    if (k === 'lt') return '<'
    if (k === 'gt') return '>'
    if (k === 'quot') return '"'
    if (k === '#39' || k === 'apos') return "'"
    if (k.startsWith('#x')) return ''
    if (k.startsWith('#')) return ''
    return m
  })
  const out = []
  for (const rawLine of t.split('\n')) {
    let line = rawLine.trim()
    if (!line) continue
    // 分隔线、表格分隔行
    if (/^([-*_]\s*){3,}$/.test(line)) continue
    if (/^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?$/.test(line)) continue
    line = line
      .replace(/^#{1,6}\s*/, '')
      .replace(/^>\s?/, '')
      .replace(/^[-*+]\s+/, '')
      .replace(/^\d+[.)、]\s+/, '')
      .replace(/\|/g, '，')
    if (!line) continue
    out.push(line)
  }
  t = out.join(' ')
  // 强调符号与表情
  t = t.replace(/\*\*|__|~~|\*|`/g, '')
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
  t = t.replace(/\[(?:\^?\d+)\]/g, '')
  t = t
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/\s*([，。！？；：、])\s*/g, '$1')
    .replace(/，{2,}/g, '，')
    .replace(/[，、]([。！？；：])/g, '$1')
    .replace(/^[，、\s]+|[，、\s]+$/g, '')
  if (!t) return ''

  const limit = Math.max(40, Number(maxChars) || 1200)
  if (Array.from(t).length <= limit) return t
  let cut = Array.from(t).slice(0, limit).join('')
  const min = Math.floor(cut.length * 0.6)
  let idx = -1
  for (const p of ['。', '！', '？', '；', '!', '?', ';']) idx = Math.max(idx, cut.lastIndexOf(p))
  if (idx >= min) cut = cut.slice(0, idx + 1)
  else cut = cut.replace(/[,，、：:\s]+$/, '')
  return `${cut} 文字太长了，后面的你看屏幕吧，库...`
}

const SENTENCE_END = new Set(Array.from('。！？!?；;…\n'))
const CLAUSE_END = new Set(Array.from('，,、：:'))
const CLOSERS = new Set(Array.from("”’」』）)】》\"'"))

/**
 * 把清洗后的文本切成朗读句块：先按句子/分句标点切成 clause，再把短句拼到
 * 上限附近；首批目标短（默认 ≤24 字）以便尽快出声，后续每块 ≤60 字。
 * 不拆小数/版本号里的 ASCII 点号；超长无标点文本优先在空格处切，最后才硬切。
 */
export function splitForSpeech(text, opts = {}) {
  const t = String(text ?? '').trim()
  if (!t) return []
  const firstMax = Math.max(8, Math.floor(Number(opts.firstChunkChars ?? opts.firstMax ?? 24) || 24))
  const chunkMax = Math.max(firstMax, Math.floor(Number(opts.chunkChars ?? opts.chunkMax ?? 60) || 60))

  // 1) 切成带标点的 clause
  const chars = Array.from(t)
  const clauses = []
  let raw = ''
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    const prev = chars[i - 1]
    const next = chars[i + 1]
    raw += ch
    let boundary = SENTENCE_END.has(ch) || CLAUSE_END.has(ch)
    if (ch === '.') boundary = !(prev && /[0-9]/.test(prev)) && (next === undefined || /\s/.test(next))
    if (boundary) {
      while (i + 1 < chars.length) {
        const n = chars[i + 1]
        if (!(SENTENCE_END.has(n) || CLAUSE_END.has(n) || n === '.' || CLOSERS.has(n))) break
        i += 1
        raw += chars[i]
      }
      const s = raw.trim()
      if (s) clauses.push(s)
      raw = ''
    }
  }
  const tail = raw.trim()
  if (tail) clauses.push(tail)

  // 2) 按首次/后续上限装箱
  const chunks = []
  let buf = ''
  let bufLen = 0
  const limit = () => (chunks.length === 0 ? firstMax : chunkMax)
  const flush = () => {
    const s = buf.trim()
    if (s) chunks.push(s)
    buf = ''
    bufLen = 0
  }
  const append = (s) => {
    if (!s) return
    const needSpace = buf && /[A-Za-z0-9.,!?;:)'"”’]$/.test(buf) && /^[A-Za-z0-9("'“‘]/.test(s)
    if (needSpace) {
      buf += ' '
      bufLen += 1
    }
    buf += s
    bufLen += Array.from(s).length
  }
  for (const clause of clauses) {
    let rest = clause
    while (rest) {
      const restCps = Array.from(rest)
      const restLen = restCps.length
      const lim = limit()
      if (bufLen === 0 && restLen > lim) {
        let cut = lim
        if (/[A-Za-z0-9]$/.test(restCps[lim - 1] || '') && /^[A-Za-z0-9]/.test(restCps[lim] || '')) {
          for (let k = lim - 1; k >= Math.floor(lim * 0.5); k--) {
            if (/\s/.test(restCps[k])) {
              cut = k
              break
            }
          }
        }
        let head = restCps.slice(0, cut).join('').trimEnd()
        if (!head) {
          cut = lim
          head = restCps.slice(0, cut).join('')
        }
        rest = restCps.slice(cut).join('').trimStart()
        buf = head
        bufLen = Array.from(head).length
        flush()
        continue
      }
      if (bufLen + restLen <= lim) {
        append(rest)
        rest = ''
        break
      }
      if (bufLen > 0) {
        const minChunk = Math.min(8, Math.floor(lim / 2))
        if (bufLen < minChunk) {
          // 过短的句尾（如只有“好。”）与下一句开头合并，避免碎片块
          const need = lim - bufLen
          const take = Math.min(need, restLen)
          append(restCps.slice(0, take).join(''))
          rest = restCps.slice(take).join('').trimStart()
          flush()
          continue
        }
        flush()
        continue
      }
      // 理论上走不到：bufLen===0 且 restLen>lim 已在上面处理
      buf = rest
      bufLen = restLen
      rest = ''
    }
  }
  flush()
  return chunks
}

function isRootSessionHeader(header) {
  if (!header) return false
  if (header.origin) return false
  if (header.parentSession) return false
  if (Number(header.delegationDepth || 0) > 0) return false
  return true
}

function preview(text, n = 60) {
  return Array.from(String(text).replace(/\s+/g, ' ')).slice(0, n).join('')
}

/**
 * GPT-SoVITS /tts 请求参数：GPU 上开启并行推理、按标点细切（cut5）让
 * 多个小句进入同一批并行解码；batch_size 与 GPU 显存余量匹配（默认 8）。
 */
export function buildTtsRequestBody(text, acfg = {}) {
  return {
    text,
    text_lang: 'zh',
    ref_audio_path: acfg.refAudio,
    prompt_text: acfg.promptText,
    prompt_lang: 'zh',
    text_split_method: acfg.textSplitMethod || 'cut5',
    fragment_interval: 0.1,
    batch_size: Math.max(1, Math.floor(Number(acfg.batchSize || 8))),
    speed_factor: Number(acfg.speed || 1),
    media_type: 'wav',
    streaming_mode: 0,
    parallel_infer: acfg.parallelInfer !== false,
  }
}

/**
 * @param {object} opts
 * @param {object} opts.cfg 完整插件配置（已合并默认值）
 * @param {() => Promise<any>} opts.ensureRvc 复用主插件里 YuVoice 的自动拉起
 * @param {object} [opts.deps] 仅测试用的依赖注入：synthesize / playFile / ensureTts
 */
function readPcmWav(file) {
  const buf = fs.readFileSync(file)
  if (buf.length < 44 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('不是 RIFF/WAVE 文件')
  }
  let fmt = null
  let data = null
  let pos = 12
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4)
    const size = buf.readUInt32LE(pos + 4)
    const start = pos + 8
    const end = Math.min(buf.length, start + size)
    if (id === 'fmt ' && end - start >= 16) {
      fmt = {
        formatTag: buf.readUInt16LE(start),
        channels: buf.readUInt16LE(start + 2),
        sampleRate: buf.readUInt32LE(start + 4),
        blockAlign: buf.readUInt16LE(start + 12),
        bitsPerSample: buf.readUInt16LE(start + 14),
      }
    } else if (id === 'data') {
      data = buf.subarray(start, end)
    }
    pos = end + (size % 2)
  }
  if (!fmt || !data || !data.length) throw new Error('找不到 fmt/data 块')
  if (fmt.formatTag !== 1) throw new Error(`不是 PCM WAV（formatTag=${fmt.formatTag}）`)
  return { fmt, data }
}

/** 把同格式的 PCM WAV 首尾拼成一个文件：用于一次播放，避免分块之间反复起 PowerShell 造成停顿。 */
function mergePcmWavFiles(files, outDir, tag = 'merged') {
  const parts = files.map(readPcmWav)
  const base = parts[0].fmt
  for (const p of parts) {
    if (
      p.fmt.formatTag !== base.formatTag ||
      p.fmt.channels !== base.channels ||
      p.fmt.sampleRate !== base.sampleRate ||
      p.fmt.bitsPerSample !== base.bitsPerSample ||
      p.fmt.blockAlign !== base.blockAlign
    ) {
      throw new Error('分块音频格式不一致')
    }
  }
  const dataLen = parts.reduce((n, p) => n + p.data.length, 0)
  const out = Buffer.allocUnsafe(44 + dataLen)
  out.write('RIFF', 0)
  out.writeUInt32LE(36 + dataLen, 4)
  out.write('WAVE', 8)
  out.write('fmt ', 12)
  out.writeUInt32LE(16, 16)
  out.writeUInt16LE(1, 20)
  out.writeUInt16LE(base.channels, 22)
  out.writeUInt32LE(base.sampleRate, 24)
  out.writeUInt32LE((base.sampleRate * base.channels * base.bitsPerSample) / 8, 28)
  out.writeUInt16LE(base.blockAlign, 32)
  out.writeUInt16LE(base.bitsPerSample, 34)
  out.write('data', 36)
  out.writeUInt32LE(dataLen, 40)
  let offset = 44
  for (const p of parts) {
    p.data.copy(out, offset)
    offset += p.data.length
  }
  const file = path.join(outDir, `auto-${stamp()}-${Math.random().toString(36).slice(2, 6)}-${tag}.wav`)
  fs.writeFileSync(file, out)
  return file
}

export function createAutoSpeak({ cfg, ensureRvc, deps = {} }) {
  const acfg = cfg.autoSpeak || {}
  const baseOut = acfg.outDir || path.join(cfg.outDir, 'auto-voice')
  const outDir = baseOut
  const logFile = path.join(cfg.outDir, 'auto-speak.log')
  const ttsBase = String(acfg.ttsUrl || 'http://127.0.0.1:9882').replace(/\/+$/, '')
  const rvcBase = String(cfg.serviceUrl || 'http://127.0.0.1:7801').replace(/\/+$/, '')
  const ttsLockFile = path.join(cfg.outDir, 'gpt-sovits.lock')
  const maxChars = Number(acfg.maxChars || 1200)
  const ttsLogDir = acfg.ttsLogDir || path.join(cfg.outDir, 'tts-logs')
  const streamChunks = acfg.streamChunks !== false
  // true：分块仍逐块合成（每个请求不至于过大），但全部合成完并合并成一个 WAV 后再播放，
  // 保证整条朗读一口气播完，不会因为下一块没合成完而断档。
  const bufferAllChunks = acfg.bufferAllChunks === true
  const firstChunkChars = Math.max(8, Math.floor(Number(acfg.firstChunkChars || 24)))
  const chunkChars = Math.max(firstChunkChars, Math.floor(Number(acfg.chunkChars || 60)))
  // 首块合成超过等待上限时，先播预缓存的短开场句兜底（GPU 被游戏抢占时仍能在 5 秒内开口）；
  // 兜底句轮播直到首块就绪，随后无缝接上真实回复。默认关闭，本机配置里启用。
  const firstChunkFallbackMs = Math.max(0, Number(acfg.firstChunkFallbackMs || 0))
  const fallbackOpeners = (Array.isArray(acfg.fallbackOpeners) ? acfg.fallbackOpeners : []).map(String).filter(Boolean)
  // 可选：只朗读指定工作区的会话（例如只在指定的聊天记录工作区说话）。
  // 其他工作区的传话/回合事件不能打断目标会话的朗读，也不该被念出来。
  const normCwd = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
  const targetCwdNorm = normCwd(acfg.targetCwd)
  const isTargetSession = (session) => {
    if (!targetCwdNorm) return true
    return normCwd(session?.header?.cwd) === targetCwdNorm
  }

  try {
    fs.mkdirSync(outDir, { recursive: true })
    fs.mkdirSync(ttsLogDir, { recursive: true })
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > 2 * 1024 * 1024) {
      const old = `${logFile}.old`
      try {
        fs.rmSync(old, { force: true })
        fs.renameSync(logFile, old)
      } catch {
        /* 轮转失败不影响主流程 */
      }
    }
  } catch {
    /* 忽略 */
  }

  const alog = (line) => {
    try {
      fs.appendFileSync(logFile, `${new Date().toISOString()} ${line}\n`, 'utf8')
    } catch {
      /* 忽略日志失败 */
    }
  }

  let disposed = false
  let generation = 0
  let processing = false
  let ttsStarting = null
  let activePlay = null
  let activeSynthAbort = null
  let prewarmTimer = null
  const queue = []
  let activeItem = null
  let activePlayedAny = false
  const pendingBySession = new Map()
  // 桌宠气泡（pet_say）也自动朗读：工具调用时只记下脚本，等对应成功结果回来才入队，
  // 防止桌宠窗口没开/调用失败时凭空念出没弹出的气泡。
  const pendingPetSay = new Map()
  // 每轮已成功入队的气泡文本：同一轮里重复的气泡、或与气泡重复的最终回复不再念第二遍。
  const spokenBubblesBySession = new Map()
  // 0.5：同内容换个说法（如实测 0.555）也视作重复，避免气泡和最终正文各读一遍。
  const dupThreshold = Math.max(0, Math.min(1, Number(acfg.duplicateThreshold ?? 0.5)))
  const doEnsureTts = (signal) => (deps.ensureTts ? deps.ensureTts(signal) : ensureTts(signal))
  const doSynthesize = (text, signal, meta) => (deps.synthesize ? deps.synthesize(text, signal, meta) : synthesize(text, signal, meta))
  const doPlayFile = (file) => (deps.playFile ? deps.playFile(file) : playFile(file))

  // ------------------------------------------------------------ GPT-SoVITS 自启
  const ttsHealthy = async (signal) => {
    try {
      const res = await fetch(`${ttsBase}/docs`, {
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500),
      })
      return res.ok
    } catch {
      return false
    }
  }

  const ttsPortOpen = (host, port) =>
    new Promise((resolve) => {
      const socket = connect({ host, port })
      const finish = (open) => {
        socket.removeAllListeners()
        socket.destroy()
        resolve(open)
      }
      socket.setTimeout(800, () => finish(false))
      socket.once('connect', () => finish(true))
      socket.once('error', () => finish(false))
    })

  const ensureTts = async (signal) => {
    if (await ttsHealthy(signal)) return
    if (ttsStarting) return ttsStarting
    ttsStarting = (async () => {
      if (disposed) throw new Error('插件已卸载')
      const u = new URL(ttsBase)
      const host = u.hostname || '127.0.0.1'
      const port = Number(u.port || 9882)
      // TTS 单 worker 在合成时事件循环会被阻塞，/docs 可能暂时超时；只要端口已被
      // 占用就复用已有进程等待恢复，避免重载插件时再加载一份模型抢显存/端口。
      if (await ttsPortOpen(host, port)) {
        alog(`SYS 检测到 GPT-SoVITS 已在运行（port=${port}，可能正忙），复用已有进程`)
        const reuseDeadline = Date.now() + Number(acfg.startupTimeoutMs || 120000)
        while (Date.now() < reuseDeadline) {
          if (disposed) throw new Error('插件已卸载')
          if (signal?.aborted) throw new Error('aborted')
          if (await ttsHealthy(signal)) {
            alog('SYS GPT-SoVITS 就绪（复用已有进程）')
            return
          }
          await sleep(1500)
        }
        throw new Error('GPT-SoVITS 端口被占用但服务未就绪')
      }
      // 端口还没开时再查 PID 锁：可能另一个进程正处在启动/加载模型阶段。
      const startDeadline = Date.now() + Number(acfg.startupTimeoutMs || 120000)
      let lockOwner = 0
      for (;;) {
        const lock = tryAcquireEngineLock(ttsLockFile, process.pid)
        if (lock.acquired) {
          lockOwner = process.pid
          break
        }
        const owner = Number(lock.owner || 0)
        if (owner && owner !== process.pid && isProcessAlive(owner)) {
          alog(`SYS 检测到其他进程正在启动/管理 GPT-SoVITS（pid=${owner}），等待其就绪`)
          while (Date.now() < startDeadline) {
            if (disposed) throw new Error('插件已卸载')
            if (signal?.aborted) throw new Error('aborted')
            if (await ttsHealthy(signal)) {
              alog('SYS GPT-SoVITS 就绪（复用已有进程）')
              return
            }
            await sleep(1500)
          }
          throw new Error('GPT-SoVITS 单实例锁被其他进程持有且等待超时')
        }
        if (owner === process.pid) {
          releaseEngineLock(ttsLockFile, process.pid)
          if (Date.now() < startDeadline) continue
        }
        if (Date.now() >= startDeadline) throw new Error('无法获取 GPT-SoVITS 单实例锁')
        await sleep(200)
      }
      const pythonExe = String(acfg.pythonExe || '')
      const apiDir = String(acfg.apiDir || '')
      const apiScript = path.join(apiDir, 'api_v2.py')
      const ttsConfig = String(acfg.ttsConfig || '')
      if (!pythonExe || !fs.existsSync(pythonExe)) throw new Error(`找不到 GPT-SoVITS 运行时：${pythonExe}`)
      if (!fs.existsSync(apiScript)) throw new Error(`找不到 API 脚本：${apiScript}`)
      if (!ttsConfig || !fs.existsSync(ttsConfig)) throw new Error(`找不到 TTS 配置：${ttsConfig}`)
      fs.mkdirSync(ttsLogDir, { recursive: true })
      const outLog = path.join(ttsLogDir, `auto-tts-${stamp()}.out.log`)
      const errLog = path.join(ttsLogDir, `auto-tts-${stamp()}.err.log`)
      const outFd = fs.openSync(outLog, 'a')
      const errFd = fs.openSync(errLog, 'a')
      const args = ['-s', '-X', 'utf8', '-u', 'api_v2.py', '-a', u.hostname || '127.0.0.1', '-p', String(u.port || 9882), '-c', ttsConfig]
      let child
      let spawnError = null
      let spawnedPid = 0
      try {
        child = spawn(pythonExe, args, { cwd: apiDir, detached: true, windowsHide: true, stdio: ['ignore', outFd, errFd] })
        spawnedPid = Number(child?.pid || 0)
        if (spawnedPid) writeEngineLock(ttsLockFile, spawnedPid)
        child.on('error', (e) => {
          spawnError = e
        })
        child.unref()
      } finally {
        try {
          fs.closeSync(outFd)
          fs.closeSync(errFd)
        } catch {
          /* 忽略 */
        }
      }
      alog(`SYS 拉起 GPT-SoVITS pid=${child?.pid ?? '?'} port=${u.port || 9882}`)
      const deadline = startDeadline
      try {
        while (Date.now() < deadline) {
          if (disposed) throw new Error('插件已卸载')
          if (signal?.aborted) throw new Error('aborted')
          if (spawnError) throw new Error(`GPT-SoVITS 启动失败：${spawnError.message}`)
          if (await ttsHealthy()) {
            alog('SYS GPT-SoVITS 就绪')
            return
          }
          await sleep(1500)
        }
        throw new Error(`GPT-SoVITS 启动超时（看 ${errLog}）`)
      } catch (e) {
        if (spawnedPid) releaseEngineLock(ttsLockFile, spawnedPid)
        else if (lockOwner === process.pid) releaseEngineLock(ttsLockFile, process.pid)
        throw e
      } finally {
        if (lockOwner === process.pid) releaseEngineLock(ttsLockFile, process.pid)
      }
    })()
    try {
      return await ttsStarting
    } finally {
      ttsStarting = null
    }
  }

  // ------------------------------------------------------------ 合成
  const synthesize = async (text, signal, meta = {}) => {
    await ensureTts(signal)
    if (signal?.aborted) throw new Error('aborted')
    let rvcReady = true
    try {
      await ensureRvc()
    } catch (e) {
      rvcReady = false
      alog(`RVC 未就绪，降级用底声：${e?.message ?? e}`)
    }
    if (signal?.aborted) throw new Error('aborted')

    const t0 = Date.now()
    const body = buildTtsRequestBody(text, acfg)
    const ttsSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(Number(acfg.ttsTimeoutMs || 180000))]) : AbortSignal.timeout(Number(acfg.ttsTimeoutMs || 180000))
    const r = await fetch(`${ttsBase}/tts`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: ttsSignal,
    })
    if (!r.ok) throw new Error(`TTS HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
    const raw = Buffer.from(await r.arrayBuffer())
    if (raw.length < 1000 || raw.subarray(0, 4).toString('ascii') !== 'RIFF') throw new Error(`TTS 返回异常（${raw.length} bytes）`)
    const t1 = Date.now()
    const chunkIndex = Math.max(1, Number(meta.index) || 1)
    const chunkTotal = Math.max(1, Number(meta.total) || 1)
    const chunkTag = `p${String(chunkIndex).padStart(2, '0')}`
    const name = `auto-${stamp()}-${Math.random().toString(36).slice(2, 6)}-${chunkTag}`
    const rawPath = path.join(outDir, `${name}-raw.wav`)
    const outPath = path.join(outDir, `${name}-yu01.wav`)
    await fsp.writeFile(rawPath, raw)

    let finalBuf = raw
    let rvcOk = false
    if (rvcReady) {
      try {
        if (signal?.aborted) throw new Error('aborted')
        const form = new FormData()
        form.set('file', new Blob([new Uint8Array(raw)], { type: 'audio/wav' }), 'line.wav')
        form.set('model', String(acfg.model || 'yu01'))
        form.set('f0_up_key', String(Number(acfg.f0 || 0)))
        form.set('f0_method', 'rmvpe')
        form.set('index_rate', '0.75')
        form.set('protect', '0.33')
        form.set('rms_mix_rate', '0.25')
        form.set('filter_radius', '3')
        form.set('output_format', 'wav')
        const rvcSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(90000)]) : AbortSignal.timeout(90000)
        const rr = await fetch(`${rvcBase}/api/v1/convert`, { method: 'POST', body: form, signal: rvcSignal })
        if (!rr.ok) throw new Error(`HTTP ${rr.status} ${(await rr.text()).slice(0, 200)}`)
        const buf = Buffer.from(await rr.arrayBuffer())
        if (buf.length < 1000 || buf.subarray(0, 4).toString('ascii') !== 'RIFF') throw new Error('返回不是 WAV')
        finalBuf = buf
        rvcOk = true
      } catch (e) {
        if (signal?.aborted) throw new Error('aborted')
        alog(`RVC 失败，保留底声：${e?.message ?? e}`)
      }
    }
    await fsp.writeFile(outPath, finalBuf)
    alog(`合成完成 tts=${t1 - t0}ms rvc=${Date.now() - t1}ms rvcOk=${rvcOk} bytes=${finalBuf.length} file=${path.basename(outPath)} chunk=${chunkIndex}/${chunkTotal}`)
    return { file: outPath, ms: Date.now() - t0, rvcOk }
  }

  // ------------------------------------------------------------ 播放与队列
  const playFile = (file) =>
    new Promise((resolve) => {
      if (disposed) return resolve({ ok: false, cancelled: true })
      if (process.platform !== 'win32') {
        return resolve({ ok: false, cancelled: false, error: `本机播放（PowerShell SoundPlayer）只支持 Windows，音频已保存到 ${file}` })
      }
      let child
      try {
        child = spawn(POWERSHELL, ['-NoProfile', '-NonInteractive', '-Command', SOUND_SCRIPT], {
          windowsHide: true,
          stdio: 'ignore',
          env: { ...process.env, DFY_AUDIO_PATH: file },
        })
      } catch (e) {
        return resolve({ ok: false, cancelled: false, error: e?.message ?? String(e) })
      }
      const entry = { child, cancelled: false }
      activePlay = entry
      let settled = false
      const finish = (r) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (activePlay === entry) activePlay = null
        resolve(r)
      }
      const timer = setTimeout(() => {
        entry.cancelled = true
        try {
          child.kill()
        } catch {
          /* 忽略 */
        }
        finish({ ok: false, cancelled: false, error: '播放超时' })
      }, Number(acfg.playTimeoutMs || 600000))
      child.once('error', (e) => {
        entry.cancelled = true
        finish({ ok: false, cancelled: false, error: e?.message ?? String(e) })
      })
      child.once('close', (code, signal) => {
        finish({ ok: code === 0 && !entry.cancelled, code, signal, cancelled: entry.cancelled })
      })
      entry.cancel = () => {
        entry.cancelled = true
        try {
          child.kill()
        } catch {
          /* 忽略 */
        }
        finish({ ok: false, cancelled: true })
      }
    })

  // 测试注入的 playFile 也接入 activePlay 取消机制（interrupt/dispose 能立即打断）
  const playOne = async (file) => {
    if (!deps.playFile) return playFile(file)
    let cancel = null
    const cancelled = new Promise((resolve) => {
      cancel = () => resolve({ ok: false, cancelled: true })
    })
    const entry = { child: null, cancelled: false, cancel }
    activePlay = entry
    try {
      return await Promise.race([Promise.resolve().then(() => doPlayFile(file)), cancelled])
    } finally {
      if (activePlay === entry) activePlay = null
    }
  }

  const speakItem = async (item) => {
    const abortCtrl = new AbortController()
    activeSynthAbort = abortCtrl
    activeItem = item
    activePlayedAny = false
    const label = `session=${item.sessionId} turn=${item.turn}`
    const sig = abortCtrl.signal
    const isCancelled = () => disposed || muted || sig.aborted || item.generation !== generation
    const parts = streamChunks ? splitForSpeech(item.text, { firstChunkChars, chunkChars }) : [item.text]
    const chunks = parts.length ? parts : [item.text]
    const total = chunks.length

    alog(`开始合成 ${label} chars=${Array.from(item.text).length}`)

    // 每块一个 gate：合成生产者按顺序逐块合成，播放消费者按顺序立刻播放；
    // 上一块播放期间下一块已在后台合成，第一块就绪即开播（边说边合成）。
    const gates = chunks.map(() => {
      let resolve
      const promise = new Promise((r) => { resolve = r })
      return { promise, resolve }
    })
    let cancelLogged = false
    const logCancelled = () => {
      if (cancelLogged) return
      cancelLogged = true
      alog(`合成已取消 ${label}`)
    }
    let lastError = ''
    const synthTask = (async () => {
      for (let i = 0; i < total; i++) {
        if (isCancelled()) {
          for (let j = i; j < total; j++) gates[j].resolve({ cancelled: true })
          logCancelled()
          break
        }
        alog(`分句开始合成 ${label} chunk=${i + 1}/${total} chars=${Array.from(chunks[i]).length}`)
        try {
          const res = await doSynthesize(chunks[i], sig, { index: i + 1, total })
          if (isCancelled()) {
            gates[i].resolve({ cancelled: true })
            for (let j = i + 1; j < total; j++) gates[j].resolve({ cancelled: true })
            logCancelled()
            break
          }
          gates[i].resolve({ res })
        } catch (e) {
          if (sig.aborted || disposed || item.generation !== generation) {
            alog(`分句合成已取消 ${label} chunk=${i + 1}/${total}`)
            gates[i].resolve({ cancelled: true })
            for (let j = i + 1; j < total; j++) gates[j].resolve({ cancelled: true })
            logCancelled()
            break
          }
          alog(`分句合成失败 ${label} chunk=${i + 1}/${total}：${e?.message ?? e}`)
          lastError = e?.message ?? String(e)
          gates[i].resolve({ failed: true })
        }
      }
    })()

    let firstPlayStarted = false
    let playedAny = false
    let interrupted = false
    let mergedHandled = false
    let lastChunkEndAt = 0
    try {
      if (bufferAllChunks && total > 1) {
        alog(`缓冲全部句块 ${label} chunks=${total}`)
        for (let j = 0; j < total; j++) {
          const gate = await gates[j].promise
          if (isCancelled() || gate.cancelled) {
            logCancelled()
            interrupted = true
            break
          }
        }
        if (!interrupted) alog(`缓冲完成 ${label} chunks=${total}`)
      }
      if (!interrupted && bufferAllChunks && total > 1) {
        const files = []
        for (let i = 0; i < total; i++) {
          const gate = await gates[i].promise
          if (isCancelled() || gate.cancelled) {
            logCancelled()
            interrupted = true
            break
          }
          if (gate.res?.file) files.push(gate.res.file)
        }
        if (!interrupted && files.length > 1) {
          try {
            const mergedFile = mergePcmWavFiles(files, outDir, `turn${item.turn ?? 'x'}`)
            mergedHandled = true
            alog(`合并音频 ${label} chunks=${files.length} file=${path.basename(mergedFile)}`)
            alog(`播放开始 ${label} file=${path.basename(mergedFile)}`)
            alog(`合并播放开始 ${label} file=${path.basename(mergedFile)}`)
            const firstMs = item.capturedAt ? Date.now() - item.capturedAt : 0
            alog(`首声延迟 ${label} ms=${firstMs} chunk=1/1`)
            activePlayedAny = true
            let p
            try {
              p = await playOne(mergedFile)
            } catch (e) {
              p = { ok: false, cancelled: false, error: e?.message ?? String(e) }
            }
            if (p.cancelled) {
              alog(`播放被打断 ${label}`)
              interrupted = true
            } else if (p.ok) {
              playedAny = true
              alog(`播放结束 exit=0 ${label} chunks=${total}`)
            } else {
              lastError = `合并播放失败 exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`
              alog(`合并播放失败 ${label}：exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`)
            }
          } catch (e) {
            alog(`合并音频失败，改为逐块播放 ${label}：${e?.message ?? e}`)
          }
        }
      }
      if (!interrupted && !mergedHandled) for (let i = 0; i < total; i++) {
        if (i === 0 && firstChunkFallbackMs > 0 && fallbackOpeners.length) {
          let firstSettled = false
          const firstGate = gates[0].promise.then((g) => {
            firstSettled = true
            return g
          })
          const timeout = new Promise((resolve) => {
            const timer = setTimeout(() => resolve(null), firstChunkFallbackMs)
            firstGate.finally(() => clearTimeout(timer))
          })
          const early = await Promise.race([firstGate, timeout])
          if (early === null && !firstSettled && !isCancelled()) {
            alog(`首块超时兜底 ${label} waitMs=${firstChunkFallbackMs} openers=${fallbackOpeners.length}`)
            // 开场句最多只播一次（只使用列表里第一条）；正文没合成完时安静等待，不再循环。
            const opener = fallbackOpeners[0]
            if (!fs.existsSync(opener)) {
              alog(`兜底开场句不存在 ${opener}`)
            } else if (!firstSettled && !isCancelled()) {
              if (!firstPlayStarted) {
                alog(`播放开始 ${label} file=${path.basename(opener)}`)
                firstPlayStarted = true
                alog(`分句播放开始 ${label} chunk=0/${total} file=${path.basename(opener)}`)
                const firstMs = item.capturedAt ? Date.now() - item.capturedAt : 0
                alog(`首声延迟 ${label} ms=${firstMs} chunk=0/${total}`)
              }
              alog(`播放兜底开场句 ${label} file=${path.basename(opener)}`)
              activePlayedAny = true
              let p
              try {
                p = await playOne(opener)
              } catch (e) {
                p = { ok: false, cancelled: false, error: e?.message ?? String(e) }
              }
              if (p.cancelled) {
                alog(`播放被打断 ${label}`)
                interrupted = true
              } else if (p.ok) {
                playedAny = true
                lastChunkEndAt = Date.now()
                alog(`兜底开场句播放结束 ${label} file=${path.basename(opener)} exit=0`)
              } else {
                lastError = `兜底播放失败 exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`
                alog(`兜底开场句播放失败 ${label}：exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`)
              }
            }
            if (interrupted) {
              logCancelled()
              break
            }
          }
        }
        const gate = await gates[i].promise
        if (isCancelled() || gate.cancelled) {
          logCancelled()
          interrupted = true
          break
        }
        if (gate.failed || !gate.res) continue
        if (disposed || muted || sig.aborted || item.generation !== generation) {
          alog(`旧回复不播放 ${label}`)
          logCancelled()
          interrupted = true
          break
        }
        const res = gate.res
        if (!firstPlayStarted) {
          alog(`播放开始 ${label} file=${path.basename(res.file)}`)
          firstPlayStarted = true
          const firstMs = item.capturedAt ? Date.now() - item.capturedAt : 0
          alog(`分句播放开始 ${label} chunk=${i + 1}/${total} file=${path.basename(res.file)}`)
          alog(`首声延迟 ${label} ms=${firstMs} chunk=${i + 1}/${total}`)
        } else {
          if (lastChunkEndAt) alog(`块间空档 ${label} ms=${Math.max(0, Date.now() - lastChunkEndAt)} chunk=${i + 1}/${total}`)
          alog(`分句播放开始 ${label} chunk=${i + 1}/${total} file=${path.basename(res.file)}`)
        }
        activePlayedAny = true
        let p
        try {
          p = await playOne(res.file)
        } catch (e) {
          p = { ok: false, cancelled: false, error: e?.message ?? String(e) }
        }
        if (p.cancelled) {
          alog(`播放被打断 ${label}`)
          interrupted = true
          break
        }
        if (p.ok) {
          playedAny = true
          lastChunkEndAt = Date.now()
          alog(`分句播放结束 ${label} chunk=${i + 1}/${total} exit=0`)
        } else {
          alog(`分句播放失败 ${label} chunk=${i + 1}/${total}：exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`)
        }
      }
      if (!interrupted && !mergedHandled && playedAny) alog(`播放结束 exit=0 ${label} chunks=${total}`)
      if (!interrupted && !playedAny && lastError) alog(`合成/播放失败 ${label}：${lastError}`)
    } finally {
      await synthTask.catch(() => {})
      if (activeSynthAbort === abortCtrl) activeSynthAbort = null
      if (activeItem === item) activeItem = null
    }
  }

  const pump = async () => {
    if (processing || disposed || muted) return
    processing = true
    try {
      while (queue.length && !disposed && !muted) {
        const item = queue.shift()
        if (item.generation !== generation) continue
        await speakItem(item)
      }
    } finally {
      processing = false
      if (!disposed && queue.length) pump()
    }
  }

  const interrupt = (reason = '用户新消息') => {
    generation += 1
    if (queue.length) {
      queue.length = 0
      alog(`清空待播队列（${reason}）`)
    }
    if (activeSynthAbort) {
      try {
        activeSynthAbort.abort()
      } catch {
        /* 忽略 */
      }
    }
    if (activePlay) {
      alog(`打断当前播放（${reason}）`)
      activePlay.cancel()
    }
  }

  // 可选：桌宠主进程在按住本地语音时提供 /voice-mute。默认探测常见回环地址；
  // 把 autoSpeak.muteProbeUrl 设为 '' 可关闭轮询（没开桌宠语音也不会有影响）。
  // 朗读期间按 150ms 粒度检查：一按住就立刻打断合成/播放，按住期间也不入队。
  const muteProbeUrl = String(acfg.muteProbeUrl === undefined ? 'http://127.0.0.1:17897/voice-mute' : acfg.muteProbeUrl).trim()
  let muted = false
  let muteProbe = null
  let muteFailures = 0
  const setMuted = (next) => {
    if (muted === next) return
    muted = next
    if (next) {
      alog('桌宠按住语音输入，暂时静音自动朗读')
      interrupt('按住语音输入')
    } else {
      // 打断后松开就安静结束，不补读（伙伴拍板 2027-01-02）。
      alog('桌宠松开语音输入，恢复自动朗读（不补读）')
    }
  }
  const pollMute = async () => {
    if (disposed || muteProbe || !muteProbeUrl) return
    muteProbe = fetch(muteProbeUrl, { signal: AbortSignal.timeout(600) })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        const data = await res.json()
        muteFailures = 0
        setMuted(data?.muted === true)
      })
      .catch(() => {
        // 桌宠没开或暂时连不上时不能永久闭嘴；连续失败才恢复朗读。
        if (++muteFailures >= 5) setMuted(false)
      })
      .finally(() => { muteProbe = null })
    await muteProbe
  }
  const muteTimer = muteProbeUrl ? setInterval(() => { void pollMute() }, 150) : null
  muteTimer?.unref?.()
  if (muteProbeUrl) void pollMute()

  // 可选：插件加载后提前拉起/焐热 GPT-SoVITS，避免第一条（或重启后首条）回复等冷启动。
  if (acfg.prewarm && !disposed) {
    const delay = Math.max(0, Number(acfg.prewarmDelayMs ?? 1000))
    prewarmTimer = setTimeout(() => {
      prewarmTimer = null
      if (disposed || acfg.enabled === false) return
      alog('SYS 预热 GPT-SoVITS…')
      Promise.resolve()
        .then(() => doEnsureTts())
        .then(() => alog('SYS 预热完成 GPT-SoVITS'))
        .catch((e) => alog(`SYS 预热失败：${e?.message ?? e}`))
    }, delay)
    prewarmTimer.unref?.()
  }

  const onSessionEvent = (session, event) => {
    if (disposed || !session || !event) return
    try {
      if (!isRootSessionHeader(session.header)) return
      if (!isTargetSession(session)) return
      const sid = session.id
      if (event.type === 'user/message') {
        pendingBySession.delete(sid)
        pendingPetSay.clear()
        spokenBubblesBySession.delete(sid)
        interrupt('用户发了新消息')
        return
      }
      if (event.type === 'turn/start') {
        pendingBySession.delete(sid)
        pendingPetSay.clear()
        spokenBubblesBySession.delete(sid)
        return
      }
      if (event.type === 'tool/call') {
        if (event.data?.name !== 'pet_say') return
        const callId = event.data?.callId
        let args = event.data?.arguments
        if (typeof args === 'string') {
          try {
            args = JSON.parse(args)
          } catch {
            args = null
          }
        }
        const script = args && typeof args.script === 'string' ? args.script : ''
        const text = extractPetSaySpeech(script, maxChars)
        if (callId && text) {
          pendingPetSay.set(callId, { sessionId: sid, turn: event.data?.turn, text })
          alog(`捕获气泡说话请求 session=${sid} turn=${event.data?.turn} callId=${callId} preview=${preview(text)}`)
        }
        return
      }
      if (event.type === 'tool/result') {
        const msg = event.data?.message
        const callId = msg?.toolCallId || event.data?.callId
        if (!callId || !pendingPetSay.has(callId)) return
        const entry = pendingPetSay.get(callId)
        pendingPetSay.delete(callId)
        const resultText = extractAssistantText(msg)
        const delivered = !!msg && msg.isError !== true && resultText.includes('桌宠气泡已安排')
        if (!delivered || entry.sessionId !== sid || !entry.text) {
          alog(`气泡没有成功发出，跳过朗读 session=${sid} callId=${callId}`)
          return
        }
        if (muted) {
          alog(`按住语音输入中，跳过气泡朗读 session=${sid} callId=${callId}`)
          return
        }
        const spokenBubbles = spokenBubblesBySession.get(sid) ?? []
        const dupBubble = spokenBubbles.find((b) => b.turn === entry.turn && speechSimilarity(b.text, entry.text) >= 0.85)
        if (dupBubble) {
          alog(`跳过重复气泡朗读（与本轮已入队气泡相似） session=${sid} turn=${entry.turn} callId=${callId} sim=${speechSimilarity(dupBubble.text, entry.text).toFixed(3)}`)
          return
        }
        spokenBubbles.push({ turn: entry.turn, text: entry.text })
        spokenBubblesBySession.set(sid, spokenBubbles)
        const capturedAt = Date.now()
        alog(`捕获气泡朗读 session=${sid} turn=${entry.turn} callId=${callId} preview=${preview(entry.text)}`)
        queue.push({ sessionId: sid, turn: entry.turn, text: entry.text, generation, capturedAt })
        alog(`入队气泡朗读 session=${sid} callId=${callId} 队列长度=${queue.length}`)
        pump()
        return
      }
      if (event.type === 'assistant/message') {
        const turn = event.data?.turn
        const step = event.data?.step
        const raw = extractAssistantText(event.data?.message)
        const text = cleanForSpeech(raw, maxChars)
        const prev = pendingBySession.get(sid)
        if (text) {
          pendingBySession.set(sid, { turn, step, text })
        } else if (!prev || prev.turn !== turn || Number(step) >= Number(prev.step)) {
          pendingBySession.delete(sid)
        }
        return
      }
      if (event.type === 'turn/end') {
        const turn = event.data?.turn
        const entry = pendingBySession.get(sid)
        pendingBySession.delete(sid)
        const spokenBubbles = spokenBubblesBySession.get(sid) ?? []
        spokenBubblesBySession.delete(sid)
        const kind = event.data?.reason?.kind
        if (!entry || entry.turn !== turn || !entry.text) return
        if (kind !== 'completed') {
          alog(`跳过未完成回合 session=${sid} turn=${turn} reason=${kind}`)
          return
        }
        if (muted) {
          alog(`按住语音输入中，跳过朗读 session=${sid} turn=${turn}`)
          return
        }
        let bestBubble = null
        let bestSim = 0
        for (const b of spokenBubbles) {
          if (b.turn !== turn) continue
          const sim = speechSimilarity(b.text, entry.text)
          if (sim > bestSim) { bestSim = sim; bestBubble = b }
        }
        if (bestBubble && bestSim >= dupThreshold) {
          alog(`跳过最终回复朗读（与气泡重复） session=${sid} turn=${turn} sim=${bestSim.toFixed(3)} threshold=${dupThreshold} preview=${preview(entry.text)}`)
          return
        }
        const capturedAt = Date.now()
        alog(`捕获最终回复 session=${sid} turn=${turn} preview=${preview(entry.text)}`)
        queue.push({ sessionId: sid, turn, text: entry.text, generation, capturedAt })
        alog(`入队 session=${sid} turn=${turn} 队列长度=${queue.length}`)
        pump()
      }
    } catch (e) {
      alog(`事件处理异常：${e?.message ?? e}`)
    }
  }

  const dispose = () => {
    if (disposed) return
    disposed = true
    generation += 1
    if (muteTimer) clearInterval(muteTimer)
    if (prewarmTimer) clearTimeout(prewarmTimer)
    queue.length = 0
    activeItem = null
    pendingBySession.clear()
    pendingPetSay.clear()
    spokenBubblesBySession.clear()
    try {
      activeSynthAbort?.abort()
    } catch {
      /* 忽略 */
    }
    if (activePlay) {
      try {
        activePlay.cancel()
      } catch {
        /* 忽略 */
      }
    }
    alog('自动朗读已停用')
  }

  return { onSessionEvent, interrupt, dispose }
}
