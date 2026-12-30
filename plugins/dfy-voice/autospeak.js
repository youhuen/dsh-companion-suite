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

// 本机播放只用 Windows 自带的 PowerShell SoundPlayer；其它平台上自动朗读
// 仍可生成音频文件，但播放会返回“不支持”，不会让插件崩溃。
const POWERSHELL = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
const SOUND_SCRIPT =
  "$ErrorActionPreference='Stop'; $p=New-Object System.Media.SoundPlayer $env:DFY_AUDIO_PATH; $p.PlaySync(); Write-Output 'SOUNDPLAYER_OK'"

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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
 * @param {object} opts
 * @param {object} opts.cfg 完整插件配置（已合并默认值）
 * @param {() => Promise<any>} opts.ensureRvc 复用主插件里 YuVoice 的自动拉起
 */
export function createAutoSpeak({ cfg, ensureRvc }) {
  const acfg = cfg.autoSpeak || {}
  const baseOut = acfg.outDir || path.join(cfg.outDir, 'auto-voice')
  const outDir = baseOut
  const logFile = path.join(cfg.outDir, 'auto-speak.log')
  const ttsBase = String(acfg.ttsUrl || 'http://127.0.0.1:9882').replace(/\/+$/, '')
  const rvcBase = String(cfg.serviceUrl || 'http://127.0.0.1:7801').replace(/\/+$/, '')
  const maxChars = Number(acfg.maxChars || 1200)
  const ttsLogDir = acfg.ttsLogDir || path.join(cfg.outDir, 'tts-logs')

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
  const queue = []
  const pendingBySession = new Map()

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

  const ensureTts = async (signal) => {
    if (await ttsHealthy(signal)) return
    if (ttsStarting) return ttsStarting
    ttsStarting = (async () => {
      if (disposed) throw new Error('插件已卸载')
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
      const u = new URL(ttsBase)
      const args = ['-s', '-X', 'utf8', '-u', 'api_v2.py', '-a', u.hostname || '127.0.0.1', '-p', String(u.port || 9882), '-c', ttsConfig]
      let child
      let spawnError = null
      try {
        child = spawn(pythonExe, args, { cwd: apiDir, detached: true, windowsHide: true, stdio: ['ignore', outFd, errFd] })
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
      const deadline = Date.now() + Number(acfg.startupTimeoutMs || 120000)
      while (Date.now() < deadline) {
        if (disposed) throw new Error('插件已卸载')
        if (spawnError) throw new Error(`GPT-SoVITS 启动失败：${spawnError.message}`)
        if (await ttsHealthy()) {
          alog('SYS GPT-SoVITS 就绪')
          return
        }
        await sleep(1500)
      }
      throw new Error(`GPT-SoVITS 启动超时（看 ${errLog}）`)
    })()
    try {
      return await ttsStarting
    } finally {
      ttsStarting = null
    }
  }

  // ------------------------------------------------------------ 合成
  const synthesize = async (text, signal) => {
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
    const body = {
      text,
      text_lang: 'zh',
      ref_audio_path: acfg.refAudio,
      prompt_text: acfg.promptText,
      prompt_lang: 'zh',
      text_split_method: 'cut2',
      fragment_interval: 0.1,
      batch_size: 1,
      speed_factor: Number(acfg.speed || 1),
      media_type: 'wav',
      streaming_mode: 0,
      parallel_infer: false,
    }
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
    const name = `auto-${stamp()}-${Math.random().toString(36).slice(2, 6)}`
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
    alog(`合成完成 tts=${t1 - t0}ms rvc=${Date.now() - t1}ms rvcOk=${rvcOk} bytes=${finalBuf.length} file=${path.basename(outPath)}`)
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

  const speakItem = async (item) => {
    const abortCtrl = new AbortController()
    activeSynthAbort = abortCtrl
    try {
      alog(`开始合成 session=${item.sessionId} turn=${item.turn} chars=${Array.from(item.text).length}`)
      let res
      try {
        res = await synthesize(item.text, abortCtrl.signal)
      } catch (e) {
        if (abortCtrl.signal.aborted || item.generation !== generation) alog(`合成已取消 session=${item.sessionId} turn=${item.turn}`)
        else alog(`合成失败 session=${item.sessionId} turn=${item.turn}：${e?.message ?? e}`)
        return
      }
      if (disposed || muted || abortCtrl.signal.aborted || item.generation !== generation) {
        alog(`旧回复不播放 session=${item.sessionId} turn=${item.turn}`)
        return
      }
      alog(`播放开始 session=${item.sessionId} turn=${item.turn} file=${path.basename(res.file)}`)
      const p = await playFile(res.file)
      if (p.cancelled) alog(`播放被打断 session=${item.sessionId} turn=${item.turn}`)
      else if (p.ok) alog(`播放结束 exit=0 session=${item.sessionId} turn=${item.turn}`)
      else alog(`播放失败 session=${item.sessionId} turn=${item.turn}：exit=${p.code ?? '?'} ${p.error ?? p.signal ?? ''}`)
    } finally {
      if (activeSynthAbort === abortCtrl) activeSynthAbort = null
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
      alog('桌宠松开语音输入，恢复自动朗读')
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

  const onSessionEvent = (session, event) => {
    if (disposed || !session || !event) return
    try {
      if (!isRootSessionHeader(session.header)) return
      const sid = session.id
      if (event.type === 'user/message') {
        pendingBySession.delete(sid)
        interrupt('用户发了新消息')
        return
      }
      if (event.type === 'turn/start') {
        pendingBySession.delete(sid)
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
        alog(`捕获最终回复 session=${sid} turn=${turn} preview=${preview(entry.text)}`)
        queue.push({ sessionId: sid, turn, text: entry.text, generation })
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
    queue.length = 0
    pendingBySession.clear()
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
