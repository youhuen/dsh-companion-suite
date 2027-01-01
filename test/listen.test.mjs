// 陪听换歌事件（自有 lib/listen.mjs 的配置化版本）：离线假播放器/客户端日志/会话控制器。
// 不读本机网易云、不连桌宠、不写真实 pin 文件。
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { ListenService, LISTEN_DEFAULTS } from '../plugins/cloudmusic/lib/listen.mjs'

function makeHarness(options = {}) {
  let clock = options.start || 1000
  const player = new EventEmitter()
  const state = {
    elog: options.elog || { available: true, songId: '101', track: { title: '旧歌', artist: '旧歌手' }, playing: true, positionMs: 1000, durationMs: 200000 },
  }
  player.elog = { getState: () => state.elog }
  const followups = []
  const resolveCalls = []
  const pins = []
  let controller = options.controller === undefined
    ? {
        list: async () => ({ items: options.items || [{ sessionId: 's-chat', cwd: 'C:\\Workspace\\Chat', updatedAt: 10, origin: 'user' }] }),
        resolveAgent: async (id) => {
          resolveCalls.push(id)
          if (options.failResolve && options.failResolve.has(id)) return { error: 'gone' }
          return { agent: { followup: async (payload) => { followups.push(payload); if (options.followupError) throw new Error(options.followupError) } } }
        },
      }
    : options.controller
  const timers = { created: 0, cleared: 0 }
  const logs = []
  const getCoopanion = options.getCoopanion || (() => ({ status: () => ({ phase: 'running', visible: true, suspended: false }) }))
  const getVoiceMute = options.getVoiceMute || (async () => ({ muted: false }))
  const getSessionController = options.getSessionController || (() => controller)
  const readPin = options.readPin || (() => null)
  const writePin = options.writePin || ((id) => { pins.push(id) })
  const svc = new ListenService({
    player,
    defaultEnabled: options.defaultEnabled,
    log: (m) => logs.push(m),
    getCoopanion,
    getSessionController,
    getVoiceMute,
    readPin,
    writePin,
    now: () => clock,
    setInterval: (fn, ms) => { timers.created += 1; return { fn, ms, unref() {} } },
    clearInterval: () => { timers.cleared += 1 },
    config: options.config || {},
  })
  return {
    svc, player, state, followups, resolveCalls, pins, timers, logs,
    setController(c) { controller = c },
    async tickAt(t) { clock = t; return svc.tick(t) },
    async setTrack(songId, over = {}) {
      state.elog = {
        available: true,
        songId: String(songId),
        track: { title: over.title ?? `歌${songId}`, artist: over.artist ?? `歌手${songId}` },
        playing: over.playing === undefined ? true : over.playing,
        positionMs: over.positionMs ?? 1000,
        durationMs: over.durationMs ?? 200000,
      }
    },
    async toStable(newId, startAt, over = {}) {
      // 新曲在 startAt 首次出现，稳定 settleMs 后在 startAt+settleMs 调用 tick。
      await this.setTrack(newId, over)
      await this.tickAt(startAt)
      return this.tickAt(startAt + (options.config?.settleMs ?? LISTEN_DEFAULTS.settleMs))
    },
  }
}

test('默认开启、仅本次运行有效；缺省配置跟随 DSH 可用会话（不写死个人聊天目录或助手名）', async () => {
  assert.equal(LISTEN_DEFAULTS.chatCwd, '')
  assert.equal(LISTEN_DEFAULTS.assistantName, '助手')
  const h = makeHarness()
  assert.equal(h.svc.enabled, true)
  assert.equal(h.timers.created, 1)
  const st = h.svc.status()
  assert.equal(st.enabled, true)
  assert.equal(st.runtimeOnly, true)
  assert.equal(st.defaultEnabled, true)
  assert.equal(st.settings.chatCwd, '')
  assert.equal(st.settings.assistantName, '助手')
  assert.equal(st.listening, true)
  // 开启时正在放的歌只当基线，不冒泡
  assert.equal(await h.tickAt(1000), false)
  assert.equal(h.followups.length, 0)
  assert.equal(h.svc.counters.delivered, 0)
  // 再次开启幂等：不重复注册 timer
  h.svc.enable()
  assert.equal(h.svc.enabled, true)
  assert.equal(h.timers.created, 1)
  // 关闭清定时器
  h.svc.disable()
  assert.equal(h.svc.enabled, false)
  assert.equal(h.timers.cleared, 1)
  assert.equal(h.timers.created, 1)
  // 新实例（相当于重启/重载）恢复默认开启，旧曲/旧候选不补发
  const h2 = makeHarness()
  assert.equal(h2.svc.enabled, true)
  assert.equal(h2.timers.created, 1)
  assert.equal(h2.followups.length, 0)
  assert.equal(await h2.tickAt(1000), false)
  assert.equal(h2.followups.length, 0)
})

test('defaultEnabled:false 时保持旧行为：默认关闭、不装定时器，手动 enable 后仍可用', async () => {
  const h = makeHarness({ defaultEnabled: false })
  assert.equal(h.svc.enabled, false)
  assert.equal(h.timers.created, 0)
  const st = h.svc.status()
  assert.equal(st.enabled, false)
  assert.equal(st.defaultEnabled, false)
  // 未开启时换歌不投递、不计候选
  assert.equal(await h.tickAt(1000), false)
  await h.toStable('202', 2000)
  assert.equal(h.followups.length, 0)
  h.svc.enable()
  assert.equal(h.svc.enabled, true)
  assert.equal(h.timers.created, 1)
})

test('基线不冒泡：开启时已经在放的歌不发；真正手动换歌并稳定播放后才发一条真实信息', async () => {
  const h = makeHarness()
  h.svc.enable()
  h.svc.enable() // 幂等：重复 enable 不清空已有基线/不重复注册 timer
  assert.equal(h.timers.created, 1)
  // 第一次 tick 只建立基线
  assert.equal(await h.tickAt(1000), false)
  assert.equal(h.followups.length, 0)
  assert.equal(h.svc.status().lastCandidate.kind, 'baseline')
  // 同一首歌暂停继续、拖进度、重复日志：都不是换歌
  h.state.elog = { ...h.state.elog, playing: false, positionMs: 0 }
  assert.equal(await h.tickAt(1500), false)
  h.state.elog = { ...h.state.elog, playing: true, positionMs: 5000 }
  assert.equal(await h.tickAt(1800), false)
  assert.equal(await h.tickAt(9000), false)
  assert.equal(h.followups.length, 0)
  // 换到 202，尚未稳定不发
  await h.setTrack('202', { title: '新歌', artist: '新歌手', positionMs: 4200, durationMs: 180000 })
  assert.equal(await h.tickAt(10000), false)
  assert.equal(h.svc.status().pending?.songId, '202')
  assert.equal(await h.tickAt(10800), false, '未满 settleMs 不发')
  assert.equal(h.followups.length, 0)
  assert.equal(await h.tickAt(11000), true)
  assert.equal(h.followups.length, 1)
  const payload = h.followups[0]
  assert.equal(payload.source.kind, LISTEN_DEFAULTS.sourceKind)
  assert.equal(payload.content[0].type, 'text')
  const text = payload.content[0].text
  assert.match(text, /【陪听事件 · 本机网易云真的换歌了】/)
  assert.match(text, /现在播放：《新歌》 - 新歌手/)
  assert.match(text, /真实进度：0:04 \/ 3:00（来自网易云客户端日志 elog，songId=202）/)
  assert.match(text, /cloudmusic-player/)
  assert.match(text, /不要操作播放器/)
  // 助手人设称呼可配置
  const custom = makeHarness({ config: { assistantName: '小助手测试名' } })
  custom.svc.enable()
  await custom.tickAt(1000)
  await custom.toStable('202', 2000)
  assert.equal(custom.followups.length, 1)
  assert.match(custom.followups[0].content[0].text, /以小助手测试名的身份主动陪听/)
  // 发出后同一首继续/暂停继续都不重复
  h.state.elog = { ...h.state.elog, positionMs: 9000 }
  assert.equal(await h.tickAt(11500), false)
  h.state.elog = { ...h.state.elog, playing: false }
  assert.equal(await h.tickAt(12000), false)
  h.state.elog = { ...h.state.elog, playing: true }
  assert.equal(await h.tickAt(12500), false)
  assert.equal(await h.tickAt(30000), false)
  assert.equal(h.followups.length, 1)
  assert.equal(h.svc.counters.delivered, 1)
  assert.equal(h.svc.status().lastDelivered.songId, '202')
})

test('去重与冷却：冷却内换歌只记跳过、不排队补发；冷却后新的手动换歌可正常投递', async () => {
  const h = makeHarness()
  h.svc.enable()
  await h.tickAt(1000) // 基线 101
  assert.equal(await h.toStable('202', 2000), true) // lastNotifiedAt=clock=1000+1000=2000? 见下
  const firstCount = h.followups.length
  assert.equal(firstCount, 1)
  // 冷却内换到 303
  await h.setTrack('303')
  await h.tickAt(3000)
  assert.equal(await h.tickAt(4100), false)
  assert.equal(h.followups.length, 1)
  assert.equal(h.svc.status().lastSkip.reason, 'skippedCooldown')
  assert.equal(h.svc.counters.skippedCooldown, 1)
  // 冷却过去后同曲 303 也不会补发（pending 已丢弃，lastSeenId 已是 303）
  assert.equal(await h.tickAt(15000), false)
  assert.equal(await h.tickAt(30000), false)
  assert.equal(h.followups.length, 1)
  // 冷却后再换 404 正常发
  assert.equal(await h.toStable('404', 31000), true)
  assert.equal(h.followups.length, 2)
  assert.match(h.followups[1].content[0].text, /《歌404》/)
})

test('自己的点歌/下一首触发的换歌被吞掉，不会当伙伴手动换歌；随后伙伴手动换歌仍能通知', async () => {
  const h = makeHarness()
  h.svc.enable()
  await h.tickAt(1000) // baseline 101
  // 自己点歌 303：结果返回时日志还未追上 → 保留 expected 抑制
  h.player.emit('self-action', { action: 'play_song' })
  h.player.emit('self-action-result', { action: 'play_song', result: { ok: true, targetSong: { id: '303' } } })
  assert.equal(h.svc.status().suppressOwnAction.action, 'play_song')
  await h.setTrack('303')
  assert.equal(await h.tickAt(1500), false, '自己换的歌第一眼就吞掉，不进入 pending')
  assert.equal(await h.tickAt(2600), false)
  assert.equal(await h.tickAt(5000), false)
  assert.equal(h.followups.length, 0)
  assert.equal(h.svc.counters.suppressedSelf, 1)
  assert.equal(h.svc.status().lastSuppressed.songId, '303')
  assert.equal(h.svc.status().suppressOwnAction, null)
  // 抑制解除后，伙伴手动换到 404 仍正常
  assert.equal(await h.toStable('404', 6000), true)
  assert.equal(h.followups.length, 1)
  assert.equal(h.svc.status().lastDelivered.songId, '404')
  // 竞态：next 返回旧曲但日志已经变了 → 立即吞掉，不残留抑制
  h.player.emit('self-action', { action: 'next' })
  await h.setTrack('505')
  h.player.emit('self-action-result', { action: 'next', result: { ok: true, now: { id: '404' } } })
  assert.equal(h.svc.counters.suppressedSelf, 2)
  assert.equal(h.svc.status().suppressOwnAction, null)
  await h.tickAt(17000)
  assert.equal(await h.tickAt(18100), false)
  assert.equal(h.followups.length, 1)
  // 动作失败且曲目未变：立刻解除抑制，下一次手动换歌不被误吞
  h.player.emit('self-action', { action: 'play_song' })
  h.player.emit('self-action-result', { action: 'play_song', result: { ok: false, error: 'busy' } })
  assert.equal(h.svc.status().suppressOwnAction, null)
  assert.equal(await h.toStable('606', 19000), true)
  assert.equal(h.followups.length, 2)
})

test('桌宠检测不到/不可见/被挂起：安静跳过不报错、不补发；恢复后只有新的换歌才通知', async () => {
  for (const variant of ['missing', 'hidden', 'suspended', 'throws']) {
    const getCoopanion = variant === 'missing' ? () => undefined
      : variant === 'throws' ? () => { throw new Error('service down') }
      : () => ({ status: () => ({ phase: 'running', visible: variant === 'hidden' ? false : true, suspended: variant === 'suspended' }) })
    const h = makeHarness({ getCoopanion })
    h.svc.enable()
    await h.tickAt(1000)
    assert.equal(await h.toStable('202', 2000), false, variant)
    assert.equal(h.followups.length, 0, variant)
    assert.equal(h.svc.status().lastSkip.reason, 'skippedPetOffline', variant)
    assert.equal(h.svc.counters.skippedPetOffline, 1, variant)
    assert.equal(h.svc.status().pending, null, variant)
    // 同一首 202 后来不补发
    assert.equal(await h.tickAt(10000), false, variant)
    assert.equal(await h.tickAt(20000), false, variant)
    assert.equal(h.followups.length, 0, variant)
  }
})

test('语音占用/拿不准/检测失败：宁可安静跳过也不在语音时插嘴；不补发；恢复后新换歌可发', async () => {
  for (const [label, voice] of [
    ['busy', async () => ({ muted: true })],
    ['unknown', async () => ({})],
    ['throws', async () => { throw new Error('voice port closed') }],
  ]) {
    let voiceState = voice
    const h = makeHarness({ getVoiceMute: () => voiceState() })
    h.svc.enable()
    await h.tickAt(1000)
    assert.equal(await h.toStable('202', 2000), false, label)
    assert.equal(h.followups.length, 0, label)
    const reason = label === 'busy' ? 'skippedVoiceBusy' : 'skippedVoiceCheckFailed'
    assert.equal(h.svc.status().lastSkip.reason, reason, label)
    assert.equal(h.svc.counters[reason], 1, label)
    // 语音恢复/检测正常后，旧曲不补发
    voiceState = async () => ({ muted: false })
    assert.equal(await h.tickAt(12000), false, label)
    assert.equal(await h.tickAt(15000), false, label)
    assert.equal(h.followups.length, 0, label)
    // 新换的歌才正常
    assert.equal(await h.toStable('303', 16000), true, label)
    assert.equal(h.followups.length, 1, label)
  }
})

test('目标会话解析：pin 优先；失效 pin 重绑到最新可用会话并写 pin；过滤隐藏/子代理/归档/失效会话', async () => {
  const items = [
    { sessionId: 's-side', cwd: 'C:\\Workspace\\Chat', updatedAt: 100, origin: 'side' },
    { sessionId: 's-sub', cwd: 'C:\\Workspace\\Chat', updatedAt: 90, origin: 'subagent' },
    { sessionId: 's-hidden', cwd: 'C:\\Workspace\\Chat', updatedAt: 80, origin: 'user', hidden: true },
    { sessionId: 's-archived', cwd: 'C:\\Workspace\\Chat', updatedAt: 70, origin: 'user', archived: true },
    { sessionId: 's-deleted', cwd: 'C:\\Workspace\\Chat', updatedAt: 60, origin: 'user', deleted: true },
    { sessionId: 's-other-cwd', cwd: 'C:\\Workspace\\Elsewhere', updatedAt: 55, origin: 'user' },
    { sessionId: 's-bad', cwd: 'C:/Workspace/Chat/', updatedAt: 50, origin: 'user' },
    { sessionId: 's-good', cwd: 'C:/Workspace/Chat/', updatedAt: 40, origin: 'user' },
  ]
  const h = makeHarness({ items, config: { chatCwd: 'C:/Workspace/Chat/' }, readPin: () => 's-gone', failResolve: new Set(['s-bad']) })
  h.svc.enable()
  await h.tickAt(1000)
  assert.equal(await h.toStable('202', 2000), true)
  assert.equal(h.followups.length, 1)
  assert.equal(h.svc.status().lastDelivered.sessionId, 's-good')
  assert.equal(h.svc.status().lastDelivered.rebound, true)
  assert.deepEqual(h.pins, ['s-good'])
  // 只尝试过 s-good 和失败的 s-bad，绝不解析被过滤的会话
  assert.deepEqual([...new Set(h.resolveCalls)].sort(), ['s-bad', 's-good'])
  assert.ok(!h.resolveCalls.includes('s-hidden') && !h.resolveCalls.includes('s-sub') && !h.resolveCalls.includes('s-archived') && !h.resolveCalls.includes('s-deleted') && !h.resolveCalls.includes('s-side') && !h.resolveCalls.includes('s-other-cwd'))
  // 有效 pin 优先于更新的会话，且不重复写 pin
  const pinned = makeHarness({ items, config: { chatCwd: 'C:/Workspace/Chat/' }, readPin: () => 's-bad', failResolve: new Set(['s-bad']) })
  // 说明：s-bad pin 失效时 resolveAgent 报错，退到 s-good 并重写 pin
  pinned.svc.enable()
  await pinned.tickAt(1000)
  assert.equal(await pinned.toStable('202', 2000), true)
  assert.equal(pinned.svc.status().lastDelivered.sessionId, 's-good')
  assert.deepEqual(pinned.pins, ['s-good'])
})

test('配置的聊天目录不存在/无匹配会话、会话服务缺失、全部失效：安全跳过不假称投递、不写 pin', async () => {
  // 目录无匹配
  const none = makeHarness({ config: { chatCwd: 'C:\\No\\Such\\ChatDir' } })
  none.svc.enable()
  await none.tickAt(1000)
  assert.equal(await none.toStable('202', 2000), false)
  assert.equal(none.followups.length, 0)
  assert.equal(none.svc.status().lastSkip.reason, 'skippedNoTarget')
  assert.equal(none.svc.counters.skippedNoTarget, 1)
  assert.deepEqual(none.pins, [])
  // 会话服务 undefined
  const noSvc = makeHarness({ getSessionController: () => undefined })
  noSvc.svc.enable()
  await noSvc.tickAt(1000)
  assert.equal(await noSvc.toStable('202', 2000), false)
  assert.equal(noSvc.followups.length, 0)
  assert.equal(noSvc.svc.status().lastSkip.reason, 'skippedNoTarget')
  assert.match(noSvc.logs.join('\n'), /sessionController 不可用/)
  // list 抛错
  const listErr = makeHarness({ controller: { list: async () => { throw new Error('rpc closed') }, resolveAgent: async () => ({}) } })
  listErr.svc.enable()
  await listErr.tickAt(1000)
  assert.equal(await listErr.toStable('202', 2000), false)
  assert.equal(listErr.svc.status().lastSkip.reason, 'skippedNoTarget')
  assert.equal(listErr.followups.length, 0)
  // 全部 resolveAgent 失败
  const allFail = makeHarness({ items: [{ sessionId: 's-a', cwd: 'C:\\Workspace\\Chat', updatedAt: 2, origin: 'user' }], failResolve: new Set(['s-a']) })
  allFail.svc.enable()
  await allFail.tickAt(1000)
  assert.equal(await allFail.toStable('202', 2000), false)
  assert.equal(allFail.svc.status().lastSkip.reason, 'skippedNoTarget')
  assert.deepEqual(allFail.pins, [])
  // 之后即使有可用会话，同曲不补发
  allFail.setController({ list: async () => ({ items: [{ sessionId: 's-b', cwd: 'C:\\Workspace\\Chat', updatedAt: 9, origin: 'user' }] }), resolveAgent: async () => ({ agent: { followup: async (p) => { allFail.followups.push(p) } } }) })
  assert.equal(await allFail.tickAt(13000), false)
  assert.equal(allFail.followups.length, 0)
})

test('投递失败如实计数；pin 写失败不阻止投递；投递前曲目又被换走/关闭时标记 stale 不发旧歌', async () => {
  const failing = makeHarness({ followupError: 'chat offline' })
  failing.svc.enable()
  await failing.tickAt(1000)
  assert.equal(await failing.toStable('202', 2000), false)
  assert.equal(failing.svc.counters.failed, 1)
  assert.equal(failing.svc.counters.delivered, 0)
  assert.equal(failing.svc.status().lastDelivered, null)
  assert.equal(failing.svc.status().lastSkip.reason, 'failed')
  // 同曲失败后不自动重试补发
  assert.equal(await failing.tickAt(11000), false)
  assert.equal(failing.followups.length, 1, '只尝试过那一次')
  assert.equal(failing.svc.counters.failed, 1)

  const pinFail = makeHarness({ writePin: () => { throw new Error('read-only fs') } })
  pinFail.svc.enable()
  await pinFail.tickAt(1000)
  assert.equal(await pinFail.toStable('202', 2000), true)
  assert.equal(pinFail.followups.length, 1)
  assert.match(pinFail.logs.join('\n'), /写聊天 pin 失败/)

  // 投递前歌已换走：在语音检查（异步）时改日志
  let hRef
  const stale = makeHarness({ getVoiceMute: async () => { await hRef.setTrack('303'); return { muted: false } } })
  hRef = stale
  stale.svc.enable()
  await stale.tickAt(1000)
  assert.equal(await stale.toStable('202', 2000), false)
  assert.equal(stale.followups.length, 0)
  assert.equal(stale.svc.status().lastSkip.reason, 'skippedStale')
  assert.equal(stale.svc.counters.skippedStale, 1)
})
