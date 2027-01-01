/**
 * lib/listen.mjs —— 「陪听」换歌事件
 * ============================================================================
 * 默认开启，只在本次插件运行期间有效（listen_off 可临时关闭；重启 / 热重载恢复默认开启）。
 *
 * 开启后轮询 PlayerService 已有的客户端日志车道（elog，只读内存状态，不额外打接口）。
 * 只有「当前曲目 songId 真的换成了另一首，并且稳定播放」才把一条事件送进
 * 当前可用的 DSH 聊天会话，让陪听的助手能随口接话。
 * 目标会话完全由配置与 DSH 当前可用会话决定，不写死任何个人目录。
 *
 * 明确不做的事：
 *  - 不写歌曲元数据表格/不编歌词；只把客户端日志里真实存在的歌名、歌手、进度带出去。
 *  - 同曲暂停/继续、拖进度、音量、重复日志、重启读到旧曲：songId 没变 → 不触发。
 *  - 助手自己通过本插件点歌/日推/下一首/上一首：PlayerService 会发 self-action，
 *    这里当作自己换的歌吞掉，不假装成伙伴手动换歌。
 *  - 桌宠不可见/暂停、语音占用、冷却中、目标会话不可用：安静跳过，不排队补发。
 */

import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

export const LISTEN_DEFAULTS = Object.freeze({
  pollMs: 150,
  /** 新 songId 出现后，连续稳定播放这么久才算真的换歌 */
  settleMs: 1000,
  /** songId 已稳定但歌名/歌手暂时为空时，最多再等这么久补元数据 */
  metaWaitMs: 1800,
  /** 新曲从观察到起的最长等待窗口；窗口内短暂非播放保留观察，超时仍未稳定起播才丢弃 */
  maxWaitMs: 3500,
  /** 两次成功投递之间的冷却，避免狂切歌刷屏 */
  cooldownMs: 8000,
  /** 自己换歌动作的兜底抑制时长（正常会在动作返回或看到新曲时提前解除） */
  selfTtlMs: 9000,
  /** 暂停后重新播放的语音反馈：开关、最短暂停、稳定等待与冷却 */
  resumeComment: true,
  resumeMinPauseMs: 1000,
  resumeSettleMs: 600,
  resumeCooldownMs: 30000,
  resumeSeekToleranceMs: 3000,
  voiceCheckTimeoutMs: 450,
  voiceHost: '127.0.0.1',
  voicePort: 17897,
  /** 可选的工作目录过滤；空串 = 不限制目录，跟随 DSH 当前可用会话 */
  chatCwd: '',
  /** 聊天里助手的人设称呼，仅用于事件文案；可由使用者在配置里改 */
  assistantName: '助手',
  sourceKind: 'cloudmusic-listen',
})

function defaultPinPath() {
  // 显式环境变量优先；否则写到中立的用户目录，不依赖任何第三方桌宠的私有目录。
  const explicit = process.env.DSH_COMPANION_PIN_PATH
  if (explicit) return explicit
  return path.join(os.homedir(), '.dsh-companion-suite', 'chat-pin.json')
}

function normalizeCwd(dir) {
  if (typeof dir !== 'string' || !dir.trim()) return ''
  return dir.replace(/\//g, '\\').replace(/\\+$/, '').replace(/^\\\\\?\\/, '').toLowerCase()
}

function validSongId(id) {
  const s = String(id ?? '').trim()
  return /^\d+$/.test(s) && s !== '0'
}

function validSessionId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9:_.-]+$/.test(id)
}

function cleanText(value, max = 120) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max)
}

function clock(ms) {
  const total = Math.max(0, Math.round((Number(ms) || 0) / 1000))
  const m = Math.floor(total / 60)
  const s = String(total % 60).padStart(2, '0')
  return `${m}:${s}`
}

function localTime(ms) {
  try {
    return new Date(ms).toLocaleString('zh-CN', { hour12: false })
  } catch {
    return new Date(ms).toISOString()
  }
}

function httpGetJson(url, timeoutMs) {
  return new Promise((resolve, reject) => {
    let settled = false
    const finish = (fn, value) => {
      if (settled) return
      settled = true
      fn(value)
    }
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let text = ''
      res.setEncoding('utf8')
      res.on('data', (chunk) => {
        if (text.length < 16384) text += chunk
      })
      res.on('end', () => {
        if (res.statusCode < 200 || res.statusCode >= 300) {
          finish(reject, new Error(`http ${res.statusCode}`))
          return
        }
        try {
          finish(resolve, JSON.parse(text))
        } catch {
          finish(reject, new Error('bad json'))
        }
      })
      res.on('error', (err) => finish(reject, err))
    })
    req.on('timeout', () => {
      req.destroy(new Error('timeout'))
    })
    req.on('error', (err) => finish(reject, err))
  })
}

export class ListenService {
  constructor(options = {}) {
    this.player = options.player
    this.log = options.log || (() => {})
    this.cfg = { ...LISTEN_DEFAULTS, ...(options.config || {}) }
    this.getCoopanion = options.getCoopanion || (() => undefined)
    this.getSessionController = options.getSessionController || (() => undefined)
    this.getVoiceMute = options.getVoiceMute
      || (() => httpGetJson(`http://${this.cfg.voiceHost}:${this.cfg.voicePort}/voice-mute`, this.cfg.voiceCheckTimeoutMs))
    this.pinPath = options.pinPath || defaultPinPath()
    this.readPin = options.readPin || (() => {
      try {
        const parsed = JSON.parse(fs.readFileSync(this.pinPath, 'utf8'))
        return validSessionId(parsed?.sessionId) ? parsed.sessionId : null
      } catch {
        return null
      }
    })
    this.writePin = options.writePin || ((sessionId) => {
      if (!this.pinPath) return
      fs.mkdirSync(path.dirname(this.pinPath), { recursive: true })
      const tmp = `${this.pinPath}.${process.pid}.tmp`
      fs.writeFileSync(tmp, JSON.stringify({ sessionId }, null, 2) + '\n', 'utf8')
      fs.renameSync(tmp, this.pinPath)
    })
    this.now = options.now || (() => Date.now())
    this.setInterval = options.setInterval || ((fn, ms) => setInterval(fn, ms))
    this.clearInterval = options.clearInterval || ((timer) => clearInterval(timer))
    // 默认开启；传 defaultEnabled:false 可回到「默认关闭、手动 listen_on」的用法
    this.defaultEnabled = options.defaultEnabled !== false

    this.enabled = false
    this.timer = null
    this.busy = false
    this.lastSeenId = ''
    this.pending = null
    this.suppress = null
    this.lastNotifiedAt = 0
    this.lastResumeAt = 0
    this.paused = null
    this.resumePending = null
    this.lastDelivered = null
    this.lastSkip = null
    this.lastSuppressed = null
    this.lastCandidate = null
    this.startedAt = 0
    this.counters = this.#emptyCounters()

    this.onSelfAction = (event) => {
      if (!this.enabled) return
      const action = String(event?.action || 'self')
      this.suppress = { action, at: this.now(), ttl: this.cfg.selfTtlMs, expected: '' }
    }
    this.onSelfResult = (event) => {
      if (!this.enabled || !this.suppress) return
      const action = String(event?.action || this.suppress.action || 'self')
      const res = event?.result || {}
      const now = this.now()
      const es = this.#readElog()
      const currentId = es && es.available && validSongId(es.songId) ? String(es.songId) : ''
      if (!res.ok) {
        // 动作失败：如果曲目已经变了，同样算自己刚才那次操作造成的；否则立刻解除，
        // 免得下一次伙伴手动换歌被误吞。
        if (currentId && this.lastSeenId && currentId !== this.lastSeenId) {
          this.lastSeenId = currentId
          this.pending = null
          this.counters.suppressedSelf++
          this.lastSuppressed = { action, songId: currentId, at: now }
        }
        this.suppress = null
        return
      }
      const isStep = action === 'next' || action === 'prev'
      if (isStep) {
        // 上一首/下一首的结果里 now 往往还是「按键前」的旧曲（客户端热键是异步生效的），
        // 不能拿它当目标，也不能因为当前日志还是旧曲就提前解除抑制。
        // 结果返回时日志若已经换了 → 这次变化就是自己按键造成的，吞掉；
        // 否则保留一个短窗口，只等紧随其后的那一次变化。
        if (currentId && currentId !== this.lastSeenId) {
          this.lastSeenId = currentId
          this.pending = null
          this.suppress = null
          this.counters.suppressedSelf++
          this.lastSuppressed = { action, songId: currentId, at: now }
          return
        }
        this.suppress = {
          action,
          at: now,
          ttl: Math.min(this.cfg.selfTtlMs, 3000),
          expected: '',
        }
        return
      }
      const target = String(res.targetSong?.id ?? res.targetId ?? res.firstSong?.id ?? '')
      if (target && currentId === target) {
        this.lastSeenId = currentId
        this.pending = null
        this.suppress = null
        this.counters.suppressedSelf++
        this.lastSuppressed = { action, songId: currentId, at: now }
        return
      }
      // 指令已交付但日志还没追上目标曲目：只对「目标 songId」保持抑制；
      // 没有明确目标的其它自操作维持通用抑制，交给 tick 看到变化时吞掉。
      this.suppress = {
        action,
        at: now,
        ttl: target ? Math.max(this.cfg.selfTtlMs, 9000) : this.cfg.selfTtlMs,
        expected: validSongId(target) ? target : '',
      }
    }
    this.player?.on?.('self-action', this.onSelfAction)
    this.player?.on?.('self-action-result', this.onSelfResult)
    if (this.defaultEnabled) this.enable()
  }

  #emptyCounters() {
    return {
      delivered: 0,
      suppressedSelf: 0,
      skippedCooldown: 0,
      skippedNotPlaying: 0,
      skippedPetOffline: 0,
      skippedVoiceBusy: 0,
      skippedVoiceCheckFailed: 0,
      skippedNoTarget: 0,
      skippedStale: 0,
      failed: 0,
      skippedResumeShort: 0,
      skippedResumeSeek: 0,
      skippedResumeCooldown: 0,
    }
  }

  #readElog() {
    try {
      return this.player?.elog?.getState?.() || null
    } catch {
      return null
    }
  }

  #skip(reason, detail = {}) {
    const now = this.now()
    this.lastSkip = { reason, at: now, ...detail }
    if (reason in this.counters) this.counters[reason]++
    else this.counters.skippedStale++
  }

  enable() {
    if (this.enabled) return this.status()
    this.enabled = true
    this.startedAt = this.now()
    this.lastSeenId = ''
    this.pending = null
    this.suppress = null
    this.lastNotifiedAt = 0
    this.lastResumeAt = 0
    this.paused = null
    this.resumePending = null
    this.lastDelivered = null
    this.lastSkip = null
    this.lastSuppressed = null
    this.lastCandidate = null
    this.counters = this.#emptyCounters()
    if (!this.timer) {
      this.timer = this.setInterval(() => {
        this.tick().catch((err) => this.log(`tick 失败：${cleanText(err?.message ?? err, 160)}`))
      }, this.cfg.pollMs)
      this.timer?.unref?.()
    }
    this.log('陪听已开启（默认开启；listen_off 可临时关闭）')
    return this.status()
  }

  disable() {
    const was = this.enabled
    this.enabled = false
    this.pending = null
    this.suppress = null
    if (this.timer) {
      try {
        this.clearInterval(this.timer)
      } catch {
        /* ignore */
      }
      this.timer = null
    }
    if (was) this.log('陪听已关闭')
    return this.status()
  }

  stop() {
    this.disable()
    try {
      this.player?.off?.('self-action', this.onSelfAction)
      this.player?.off?.('self-action-result', this.onSelfResult)
    } catch {
      /* ignore */
    }
  }

  #publicCurrent(es) {
    if (!es || !es.available || !es.track) return null
    return {
      songId: String(es.songId || ''),
      title: cleanText(es.track.title, 120),
      artist: cleanText(es.track.artist, 120),
      album: cleanText(es.track.album, 120),
      playing: es.playing === true,
      positionMs: Math.max(0, Math.round(Number(es.positionMs) || 0)),
      durationMs: Math.max(0, Math.round(Number(es.durationMs) || 0)),
    }
  }

  status() {
    const es = this.#readElog()
    const current = this.#publicCurrent(es)
    const base = {
      enabled: this.enabled,
      runtimeOnly: true,
      defaultEnabled: this.defaultEnabled,
      listening: this.enabled && !!(es && es.available && es.track),
      elogAvailable: !!(es && es.available),
      current,
      pending: this.pending
        ? { songId: this.pending.id, title: this.pending.title, artist: this.pending.artist, observedAt: this.pending.observedAt }
        : null,
      suppressOwnAction: this.suppress ? { action: this.suppress.action, at: this.suppress.at } : null,
      lastNotifiedAt: this.lastNotifiedAt || null,
      lastDelivered: this.lastDelivered,
      lastSkip: this.lastSkip,
      lastCandidate: this.lastCandidate,
      lastSuppressed: this.lastSuppressed,
      counters: { ...this.counters },
      settings: {
        pollMs: this.cfg.pollMs,
        settleMs: this.cfg.settleMs,
        cooldownMs: this.cfg.cooldownMs,
        selfTtlMs: this.cfg.selfTtlMs,
        resumeComment: this.cfg.resumeComment,
        resumeMinPauseMs: this.cfg.resumeMinPauseMs,
        resumeSettleMs: this.cfg.resumeSettleMs,
        resumeCooldownMs: this.cfg.resumeCooldownMs,
        chatCwd: this.cfg.chatCwd || '',
        assistantName: this.cfg.assistantName || '助手',
        pinEnabled: !!this.pinPath,
      },
    }
    return base
  }

  /**
   * 轮询一次。可以显式传时间戳，方便单元测试不 sleep。
   * 返回 true 表示这次把一条事件成功投递出去了。
   */
  async tick(now = this.now()) {
    if (!this.enabled || this.busy) return false
    const es = this.#readElog()
    if (!es || !es.available || !es.track || !validSongId(es.songId)) return false
    const id = String(es.songId)
    const title = cleanText(es.track.title, 120)
    const artist = cleanText(es.track.artist, 120)

    // 第一次看到有效曲目只建立基线：绝不为已经在放的歌、或启动时从旧日志读到的歌触发。
    if (!this.lastSeenId) {
      this.lastSeenId = id
      this.pending = null
      this.lastCandidate = { songId: id, title, artist, at: now, kind: 'baseline' }
      return false
    }

    // 自己的点歌/切歌：吞掉这次变化，不伪装成伙伴手动换歌。
    if (this.suppress) {
      if (now - this.suppress.at > this.suppress.ttl) {
        this.suppress = null
      } else if (id === this.lastSeenId) {
        return false
      } else if (this.suppress.expected && this.suppress.expected !== id) {
        // 等自己点的那首时，伙伴先手动切到了另一首：按伙伴的手动换歌处理。
        this.suppress = null
      } else {
        const action = this.suppress.action
        this.lastSeenId = id
        this.pending = null
        this.suppress = null
        this.counters.suppressedSelf++
        this.lastSuppressed = { action, songId: id, title, artist, at: now }
        this.lastCandidate = { songId: id, title, artist, at: now, kind: 'self' }
        return false
      }
    }

    if (id !== this.lastSeenId) {
      this.lastSeenId = id
      this.paused = null
      this.resumePending = null
      this.pending = {
        id,
        title,
        artist,
        durationMs: Math.max(0, Number(es.durationMs) || 0),
        observedAt: now,
        playingAt: es.playing ? now : 0,
      }
      this.lastCandidate = { songId: id, title, artist, at: now, kind: 'changed' }
    } else if (this.pending && this.pending.id === id) {
      if (title) this.pending.title = title
      if (artist) this.pending.artist = artist
      if (Number(es.durationMs) > 0) this.pending.durationMs = Number(es.durationMs)
    }

    const p = this.pending
    if (!p || p.id !== id) {
      // 换歌稳定之后（pending 已清空）才观察「同曲暂停 → 继续/重新播放」。
      // 切歌瞬间的缓冲/非播放态仍由上面的 pending 逻辑处理，不当作暂停反馈。
      if (!this.cfg.resumeComment || (p && p.id === id)) return false
      if (!es.playing) {
        if (!this.paused || this.paused.id !== id) {
          this.paused = {
            id,
            pausedAt: now,
            positionMs: Math.max(0, Number(es.positionMs) || 0),
            title,
            artist,
          }
          // 重新暂停时，丢弃尚未投递的续播观察；以这次暂停为准。
          if (this.resumePending && this.resumePending.id === id) this.resumePending = null
        }
        return false
      }
      const positionMs = Math.max(0, Number(es.positionMs) || 0)
      const durationMs = Math.max(0, Number(es.durationMs) || 0)
      if (this.paused && this.paused.id === id) {
        const prev = this.paused
        const pausedFor = now - prev.pausedAt
        const pausedAtPos = prev.positionMs
        this.paused = null
        if (pausedFor < this.cfg.resumeMinPauseMs) {
          this.counters.skippedResumeShort++
          this.lastCandidate = { songId: id, title, artist, at: now, kind: 'resume-too-short' }
          return false
        }
        if (Math.abs(positionMs - pausedAtPos) > this.cfg.resumeSeekToleranceMs) {
          this.counters.skippedResumeSeek++
          this.lastCandidate = { songId: id, title, artist, at: now, kind: 'resume-seek' }
          return false
        }
        this.resumePending = {
          id,
          title: title || prev.title || '',
          artist: artist || prev.artist || '',
          durationMs,
          pausedAt: prev.pausedAt,
          pausedMs: pausedFor,
          resumedAt: now,
          positionMs,
        }
        this.lastCandidate = { songId: id, title: this.resumePending.title, artist: this.resumePending.artist, at: now, kind: 'resume' }
        return false
      }
      const rp = this.resumePending
      if (!rp || rp.id !== id) return false
      if (title) rp.title = title
      if (artist) rp.artist = artist
      if (durationMs > 0) rp.durationMs = durationMs
      if (now - rp.resumedAt < this.cfg.resumeSettleMs) return false
      this.resumePending = null
      if (this.lastResumeAt && now - this.lastResumeAt < this.cfg.resumeCooldownMs) {
        this.#skip('skippedResumeCooldown', { songId: id })
        return false
      }
      const snapshot = {
        id,
        title: rp.title,
        artist: rp.artist,
        durationMs: rp.durationMs,
        positionMs,
        observedAt: rp.resumedAt,
        kind: 'resume',
        pausedMs: rp.pausedMs,
      }
      this.busy = true
      try {
        const ok = await this.#deliver(snapshot, now)
        if (ok) {
          this.lastNotifiedAt = this.now()
          this.lastResumeAt = now
        }
        return ok
      } finally {
        this.busy = false
      }
    }

    if (!es.playing) {
      // 切歌瞬间客户端日志可能出现短暂非播放态（缓冲/切轨）。最长等待窗口内
      // 保留 pending；恢复播放后从恢复时刻重新计满 settleMs，超过窗口才放弃。
      p.playingAt = 0
      if (now - p.observedAt >= this.cfg.maxWaitMs) {
        this.pending = null
        this.#skip('skippedNotPlaying', { songId: id })
      }
      return false
    }
    if (!p.playingAt) p.playingAt = now

    const age = now - p.observedAt
    if (now - p.playingAt < this.cfg.settleMs) return false
    const hasMeta = !!p.title
    if (!hasMeta && age < this.cfg.metaWaitMs) return false

    if (this.lastNotifiedAt && now - this.lastNotifiedAt < this.cfg.cooldownMs) {
      this.pending = null
      this.#skip('skippedCooldown', { songId: id })
      return false
    }

    const snapshot = {
      id,
      title: p.title,
      artist: p.artist,
      durationMs: p.durationMs,
      positionMs: Math.max(0, Number(es.positionMs) || 0),
      observedAt: p.observedAt,
    }
    this.pending = null
    this.busy = true
    try {
      const ok = await this.#deliver(snapshot, now)
      if (ok) this.lastNotifiedAt = this.now()
      return ok
    } finally {
      this.busy = false
    }
  }

  #petVisible() {
    let pet
    try {
      pet = this.getCoopanion()
    } catch {
      return false
    }
    if (!pet || typeof pet.status !== 'function') return false
    try {
      const st = pet.status()
      return !!(st && st.phase === 'running' && st.visible === true && st.suspended !== true)
    } catch {
      return false
    }
  }

  #eligible(item) {
    if (!item || !validSessionId(item.sessionId)) return false
    // chatCwd 为空时跟随 DSH 当前可用的任意工作区；只有显式配置了目录才过滤。
    const wanted = normalizeCwd(this.cfg.chatCwd)
    if (wanted && normalizeCwd(item.cwd) !== wanted) return false
    if (item.origin === 'subagent' || item.origin === 'side') return false
    if (item.deleted === true || item.archived === true || item.hidden === true) return false
    return true
  }

  async #resolveTarget(controller) {
    let listed
    try {
      listed = await controller.list({})
    } catch (err) {
      throw new Error(`list failed: ${cleanText(err?.message ?? err, 120)}`)
    }
    const items = Array.isArray(listed?.items) ? listed.items : []
    const eligible = items
      .filter((item) => this.#eligible(item))
      .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    if (eligible.length === 0) return null
    let pinned = null
    try {
      pinned = this.readPin()
    } catch {
      pinned = null
    }
    const ordered = []
    if (pinned) {
      const hit = eligible.find((item) => item.sessionId === pinned)
      if (hit) ordered.push(hit)
    }
    for (const item of eligible) {
      if (!ordered.some((x) => x.sessionId === item.sessionId)) ordered.push(item)
    }
    for (const item of ordered) {
      try {
        const found = await controller.resolveAgent(item.sessionId)
        if (found && !found.error && found.agent && typeof found.agent.followup === 'function') {
          if (item.sessionId !== pinned) {
            try {
              this.writePin(item.sessionId)
            } catch (err) {
              this.log(`写聊天 pin 失败：${cleanText(err?.message ?? err, 100)}`)
            }
          }
          return { sessionId: item.sessionId, agent: found.agent, rebound: item.sessionId !== pinned }
        }
      } catch {
        /* 这个会话不可用，尝试下一个候选 */
      }
    }
    return null
  }

  #eventText(snapshot, at) {
    const persona = cleanText(this.cfg.assistantName, 40) || '助手'
    const title = snapshot.title || '歌名暂未识别'
    const artist = snapshot.artist || '歌手暂未识别'
    const total = snapshot.durationMs > 0 ? ` / ${clock(snapshot.durationMs)}` : ''
    if (snapshot.kind === 'resume') {
      const pausedSec = Math.max(1, Math.round((Number(snapshot.pausedMs) || 0) / 1000))
      return [
        '【陪听事件 · 暂停后又继续播放了】（同一首歌，不是换歌）',
        `这不是伙伴发来的话，而是陪听插件读到本机网易云把同一首歌暂停了约 ${pausedSec} 秒后又继续/重新播放，自动送来的事件。`,
        `现在播放：《${title}》${artist ? ` - ${artist}` : ''}`,
        `真实进度：${clock(snapshot.positionMs)}${total}（来自网易云客户端日志 elog，songId=${snapshot.id}）`,
        `事件时间：${localTime(at)}`,
        `请以${persona}的身份，用一句话（约15~40字）自然接上，像朋友回到刚才那首歌一样说一句真实的听感；不要重复报歌名和进度，不要调用 web_search 或任何工具，不要编造歌词/评论，也不要操作播放器。`,
        '这条回复会被自动朗读；请只说这一小句，不要用 pet_say 另行冒泡，不要分点或长篇解释。',
      ].join('\n')
    }
    return [
      '【陪听事件 · 本机网易云真的换歌了】',
      '这不是伙伴发来的话，而是 cloudmusic-player 的陪听插件读到本机网易云确实换到了另一首歌，自动送来的事件；你刚才没有点歌或切歌。',
      `现在播放：《${title}》${artist ? ` - ${artist}` : ''}`,
      `真实进度：${clock(snapshot.positionMs)}${total}（来自网易云客户端日志 elog，songId=${snapshot.id}）`,
      `事件时间：${localTime(at)}`,
      `请以${persona}的身份主动陪听，不要只报歌名和进度：`,
      '先用 web_search / web_fetch 查这首歌、歌手、歌词或创作背景，并看看网上的听众评论/网友评价（可搜索“歌名 歌手 评论 / 热评 / 评价”）。',
      '把真实播放信息、查到的资料和网友评论结合起来，用你自己的立场和感受多聊几句：说说你欣赏什么、哪里打动你或你不喜欢什么、让你联想到什么，让评论有你的观点和温度。',
      '查不到资料或评论就如实说没查到，再谈你此刻真实的听感；不要编造歌词、背景、评论或听歌偏好，不要操作播放器，也不要说这首歌是你点/你换的。',
    ].join('\n')
  }

  async #deliver(snapshot, now) {
    // 1) 桌宠在线且可见（被隐藏/暂停/休眠就不打扰）
    if (!this.#petVisible()) {
      this.#skip('skippedPetOffline', { songId: snapshot.id })
      return false
    }
    // 2) 语音占用时保持安静（沿用 Coopanion 本机 /voice-mute 回环信号）
    let mute
    try {
      mute = await this.getVoiceMute()
    } catch {
      this.#skip('skippedVoiceCheckFailed', { songId: snapshot.id })
      return false
    }
    if (!mute || mute.muted !== false) {
      // 只有明确 { muted: false } 才继续；拿不准就安静跳过，不冒泡。
      this.#skip(mute && mute.muted === true ? 'skippedVoiceBusy' : 'skippedVoiceCheckFailed', { songId: snapshot.id })
      return false
    }

    // 3) 找到 DSH 当前可用的聊天（优先现有 pin，失效则重绑到最近活跃的可用聊天）
    let controller
    try {
      controller = this.getSessionController()
    } catch {
      controller = undefined
    }
    if (!controller || typeof controller.list !== 'function' || typeof controller.resolveAgent !== 'function') {
      this.#skip('skippedNoTarget', { songId: snapshot.id })
      this.log('投递跳过：sessionController 不可用')
      return false
    }
    let target
    try {
      target = await this.#resolveTarget(controller)
    } catch (err) {
      this.#skip('skippedNoTarget', { songId: snapshot.id })
      this.log(`投递跳过：找不到可用聊天（${cleanText(err?.message ?? err, 120)}）`)
      return false
    }
    if (!target) {
      this.#skip('skippedNoTarget', { songId: snapshot.id })
      return false
    }

    // 4) 投递前最后确认：仍然开着、曲目没又被换走、也没变成自己的操作。
    if (!this.enabled) return false
    const live = this.#readElog()
    if (!live || !live.available || String(live.songId) !== snapshot.id || !live.playing) {
      this.#skip('skippedStale', { songId: snapshot.id })
      return false
    }
    if (this.suppress) {
      this.#skip('skippedStale', { songId: snapshot.id, cause: 'self-action' })
      return false
    }
    // 用最新日志更新进度；元数据以稳定观察到的为准，仅当原来为空时尝试用已知真名补全。
    snapshot.positionMs = Math.max(0, Number(live.positionMs) || snapshot.positionMs || 0)
    if (live.track?.title) snapshot.title = cleanText(live.track.title, 120)
    if (live.track?.artist) snapshot.artist = cleanText(live.track.artist, 120)
    if (!snapshot.title || !snapshot.artist) {
      const dn = this.player?.dailyNames
      const known = dn && dn.until > now ? dn.names?.get?.(snapshot.id) : null
      if (known) {
        if (!snapshot.title) snapshot.title = cleanText(known.title, 120)
        if (!snapshot.artist) snapshot.artist = cleanText(known.artist, 120)
      }
    }
    // elog 的 started 事件常常只有 songId/时长，没有歌名歌手；窗口标题车道
    // 稍后才认出曲目。这里只在仍缺元数据时向 PlayerService 要一次合并后的
    // 最新状态，并核对 songId 必须是同一首，避免把上一首/别的歌的名字带进来。
    if ((!snapshot.title || !snapshot.artist) && typeof this.player?.state === 'function') {
      try {
        const liveState = await this.player.state({ fresh: true })
        const cur = liveState && liveState.now
        if (cur && String(cur.songId) === String(snapshot.id)) {
          if (!snapshot.title && cur.title) snapshot.title = cleanText(cur.title, 120)
          if (!snapshot.artist && cur.artist) snapshot.artist = cleanText(cur.artist, 120)
        }
      } catch (err) {
        this.log(`补全歌名失败：${cleanText(err?.message ?? err, 120)}`)
      }
    }
    if (Number(live.durationMs) > 0) snapshot.durationMs = Number(live.durationMs)

    const text = this.#eventText(snapshot, now)
    try {
      await target.agent.followup({ role: 'user', content: [{ type: 'text', text }], source: { kind: this.cfg.sourceKind } })
    } catch (err) {
      this.counters.failed++
      this.lastSkip = { reason: 'failed', at: this.now(), songId: snapshot.id }
      this.log(`投递事件失败：${cleanText(err?.message ?? err, 160)}`)
      return false
    }
    this.counters.delivered++
    this.lastDelivered = {
      songId: snapshot.id,
      title: snapshot.title,
      artist: snapshot.artist,
      kind: snapshot.kind || 'change',
      ...(snapshot.kind === 'resume' ? { pausedMs: snapshot.pausedMs } : {}),
      at: now,
      sessionId: target.sessionId,
      rebound: !!target.rebound,
    }
    this.log(`${snapshot.kind === 'resume' ? '已投递续播事件' : '已投递换歌事件'}：songId=${snapshot.id}`)
    return true
  }
}
