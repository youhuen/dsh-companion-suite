// 陪听换歌事件：离线单测。不碰真实网易云、不写真实聊天、不发任何网络请求。
import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { ListenService, LISTEN_DEFAULTS } from '../lib/listen.mjs'

const SESSION_A = 'session-636a9791-aaaa-bbbb-cccc-1234567890ab'
const SESSION_B = 'session-77777777-aaaa-bbbb-cccc-1234567890ab'

function song(id, title, artist, extra = {}) {
  return {
    available: true,
    songId: String(id),
    track: { title, artist, album: '' },
    playing: true,
    positionMs: 1000,
    durationMs: 200000,
    ...extra,
  }
}

function harness(overrides = {}) {
  const player = new EventEmitter()
  let state = song('1001', '起点的歌', '起点歌手')
  player.elog = { getState: () => state }
  const timer = { fn: null, ms: 0, cleared: false }
  const sent = []
  let pin = SESSION_A
  const writes = []
  const logs = []
  let nowMs = 1_000_000
  const items = overrides.items || [
  { sessionId: SESSION_A, cwd: 'C:\\Workspace\\ChatRoom', updatedAt: 200, origin: 'user' },
  { sessionId: SESSION_B, cwd: 'c:/workspace/chatroom/', updatedAt: 100, origin: 'user' },
  { sessionId: 'subagent-1', cwd: 'C:\\Workspace\\ChatRoom', updatedAt: 300, origin: 'subagent' },
  { sessionId: 'elsewhere', cwd: 'C:\\Workspace\\Daily', updatedAt: 400, origin: 'user' },
  ]
  const agents = overrides.agents || {
    [SESSION_A]: { followup: async (payload) => { sent.push({ sessionId: SESSION_A, payload }) } },
    [SESSION_B]: { followup: async (payload) => { sent.push({ sessionId: SESSION_B, payload }) } },
  }
  const service = new ListenService({
    player,
    config: overrides.config,
    defaultEnabled: overrides.defaultEnabled,
    log: (m) => logs.push(m),
    now: () => nowMs,
    setInterval: (fn, ms) => { timer.fn = fn; timer.ms = ms; return timer },
    clearInterval: () => { timer.cleared = true },
    getCoopanion: () => (overrides.pet ? overrides.pet() : { status: () => ({ phase: 'running', visible: true, suspended: false }) }),
    getVoiceMute: overrides.getVoiceMute || (async () => ({ muted: false })),
    getSessionController: () => (overrides.controller === undefined
      ? {
          list: async () => ({ items }),
          resolveAgent: async (id) => {
            const agent = agents[id]
            return agent ? { agent } : { error: 'not loaded' }
          },
        }
      : overrides.controller),
    readPin: () => pin,
    writePin: (id) => { writes.push(id); pin = id },
  })
  return {
    player, service, timer, sent, writes, logs,
    setState: (next) => { state = next },
    getPin: () => pin,
    setPin: (id) => { pin = id },
    advance: (ms) => { nowMs += ms },
    now: () => nowMs,
  }
}

test('默认开启：构造即装 150ms 定时器，status 标 defaultEnabled:true，首次 tick 只建基线不冒泡', async () => {
  const h = harness()
  assert.equal(h.service.enabled, true)
  assert.equal(typeof h.timer.fn, 'function')
  assert.equal(h.timer.ms, 150)
  assert.equal(await h.service.tick(), false)
  const st = h.service.status()
  assert.equal(st.enabled, true)
  assert.equal(st.defaultEnabled, true)
  assert.equal(st.runtimeOnly, true)
  assert.equal(st.current.title, '起点的歌')
  assert.equal(st.listening, true)
  assert.equal(h.sent.length, 0)
})

test('enable 幂等：重复 enable 不重置定时器；stop 后关闭', async () => {
  const h = harness()
  const fn = h.timer.fn
  assert.equal(h.timer.ms, 150)
  assert.equal(h.service.enabled, true)
  h.service.enable()
  assert.equal(h.timer.fn, fn)
  h.service.stop()
  assert.equal(h.timer.cleared, true)
  assert.equal(h.service.enabled, false)
})

test('defaultEnabled:false 时保持旧行为：默认关闭、不装定时器、关闭时 tick/自操作事件都不做事；手动 enable 仍可用', async () => {
  const h = harness({ defaultEnabled: false })
  assert.equal(h.service.enabled, false)
  assert.equal(h.timer.fn, null)
  assert.equal(await h.service.tick(), false)
  h.player.emit('self-action', { action: 'play_song' })
  assert.equal(h.service.suppress, null)
  const st = h.service.status()
  assert.equal(st.enabled, false)
  assert.equal(st.defaultEnabled, false)
  assert.equal(st.current.title, '起点的歌')
  assert.equal(h.sent.length, 0)
  h.service.enable()
  assert.equal(h.service.enabled, true)
  assert.equal(typeof h.timer.fn, 'function')
  assert.equal(h.timer.ms, 150)
  const fn = h.timer.fn
  h.service.enable()
  assert.equal(h.timer.fn, fn)
  h.service.stop()
  assert.equal(h.service.enabled, false)
})

test('开启时正在放的歌只当基线，不冒泡；短暂停顿/拖进度/调音量/重复日志都不触发', async () => {
  const h = harness()
  h.service.enable()
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.lastCandidate.kind, 'baseline')
  h.advance(5000)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: 2000 }))
  assert.equal(await h.service.tick(), false)
  // 短于 resumeMinPauseMs(1000ms) 的短暂停顿只算缓冲/误触，不触发续播反馈
  h.advance(300)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 2200 }))
  assert.equal(await h.service.tick(), false)
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 9000 }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.delivered, 0)
  assert.equal(h.service.counters.skippedResumeShort, 1)
})

test('伙伴手动换到另一首，稳定播放 1 秒后只投递一次真实事件到配置的聊天工作区当前聊天', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.advance(1000)
  h.setState(song('2002', '夜生香', 'Kira', { positionMs: 1200, durationMs: 185125 }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.pending.id, '2002')
  assert.equal(h.sent.length, 0)
  h.advance(400)
  h.setState(song('2002', '夜生香', 'Kira', { positionMs: 1600, durationMs: 185125 }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  h.advance(600)
  h.setState(song('2002', '夜生香', 'Kira', { positionMs: 2200, durationMs: 185125 }))
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 1)
  const msg = h.sent[0]
  assert.equal(msg.sessionId, SESSION_A)
  assert.equal(msg.payload.role, 'user')
  assert.equal(msg.payload.source.kind, LISTEN_DEFAULTS.sourceKind)
  assert.equal(msg.payload.content.length, 1)
  assert.equal(msg.payload.content[0].type, 'text')
  const text = msg.payload.content[0].text
  assert.match(text, /夜生香/)
  assert.match(text, /Kira/)
  assert.match(text, /0:02 \/ 3:05/)
  assert.match(text, /songId=2002/)
  assert.match(text, /elog/)
  assert.match(text, /不是你点\/你换的|你刚才没有点歌或切歌/)
  assert.equal(h.service.pending, null)
  assert.equal(h.service.counters.delivered, 1)
  assert.equal(h.service.lastDelivered.title, '夜生香')
  assert.equal(h.service.lastDelivered.artist, 'Kira')
  // 同曲继续播不会再发
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 1)
})

test('连续狂切歌：8 秒冷却内第二首被安静跳过不补发，冷却过后才可再投递', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.setState(song('2002', '第一首', '甲'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 1)
  // 立刻又换一首
  h.advance(500)
  h.setState(song('3003', '第二首', '乙'))
  await h.service.tick()
  h.advance(1200)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 1)
  assert.equal(h.service.lastSkip.reason, 'skippedCooldown')
  assert.equal(h.service.counters.skippedCooldown, 1)
  // 冷却过了，同曲不会补发
  h.advance(10000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 1)
  // 冷却后真的再手动换歌才发
  h.setState(song('4004', '第三首', '丙'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 2)
  assert.match(h.sent[1].payload.content[0].text, /第三首/)
})

test('桌宠不在线/隐藏/暂停：安静跳过不投递', async () => {
  for (const st of [
    { phase: 'stopped', visible: true, suspended: false },
    { phase: 'running', visible: false, suspended: false },
    { phase: 'running', visible: true, suspended: true },
    null,
  ]) {
    const h = harness({ pet: () => ({ status: () => st }) })
    h.service.enable()
    await h.service.tick()
    h.setState(song('2002', '隐秘的歌', '某歌手'))
    await h.service.tick()
    h.advance(1001)
    assert.equal(await h.service.tick(), false)
    assert.equal(h.sent.length, 0)
    assert.equal(h.service.lastSkip.reason, 'skippedPetOffline')
    assert.equal(h.service.counters.skippedPetOffline, 1)
  }
})

test('语音占用/语音状态拿不准：保持安静，不冒泡', async () => {
  let mode = 'busy'
  const h = harness({
    getVoiceMute: async () => {
      if (mode === 'busy') return { muted: true }
      if (mode === 'unknown') return { ok: true }
      throw new Error('connect ECONNREFUSED')
    },
  })
  h.service.enable()
  await h.service.tick()
  h.setState(song('2002', '安静的歌', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.lastSkip.reason, 'skippedVoiceBusy')
  h.advance(10000)
  h.setState(song('3003', '下一首', '某歌手'))
  mode = 'unknown'
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.lastSkip.reason, 'skippedVoiceCheckFailed')
  h.advance(10000)
  h.setState(song('4004', '再下一首', '某歌手'))
  mode = 'throw'
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.lastSkip.reason, 'skippedVoiceCheckFailed')
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.skippedVoiceBusy, 1)
  assert.equal(h.service.counters.skippedVoiceCheckFailed, 2)
})

test('配置了 chatCwd 时只看该工作区的可用聊天；忽略 subagent/别的工作区；pin 失效时绑到最近活跃可用会话', async () => {
  const h = harness({
    agents: {
      [SESSION_B]: { followup: async (payload) => { h.sent.push({ sessionId: SESSION_B, payload }) } },
    },
  })
  h.setPin('session-dead')
  h.service.enable()
  await h.service.tick()
  h.setState(song('2002', '别的歌', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 1)
  assert.equal(h.sent[0].sessionId, SESSION_B)
  assert.deepEqual(h.writes, [SESSION_B])
  assert.equal(h.service.lastDelivered.rebound, true)
})

test('没有可用目标/控制器缺失/都在别处：安静跳过，不抛错', async () => {
  for (const controller of [
    null,
      { list: async () => ({ items: [{ sessionId: 'x1', cwd: 'C:\\Workspace\\Daily', updatedAt: 1, origin: 'user' }] }), resolveAgent: async () => ({ error: 'no' }) },
    { list: async () => { throw new Error('list boom') }, resolveAgent: async () => ({ error: 'no' }) },
  ]) {
    const h = harness({ controller })
    h.service.enable()
    await h.service.tick()
    h.setState(song('2002', '没人听的歌', '某歌手'))
    await h.service.tick()
    h.advance(1001)
    assert.equal(await h.service.tick(), false)
    assert.equal(h.sent.length, 0)
    assert.equal(h.service.lastSkip.reason, 'skippedNoTarget')
    assert.equal(h.service.counters.skippedNoTarget, 1)
  }
})

test('投递失败如实计数、不更新成功时间；下次换歌仍可重试', async () => {
  let boom = true
  const sent = []
  const h = harness()
  h.service.enabled = true
  // 换成可控 controller
  h.service.getSessionController = () => ({
      list: async () => ({ items: [{ sessionId: SESSION_A, cwd: 'C:\\Workspace\\ChatRoom', updatedAt: 1, origin: 'user' }] }),
    resolveAgent: async () => ({
      agent: {
        followup: async (payload) => {
          if (boom) throw new Error('session unavailable')
          sent.push(payload)
        },
      },
    }),
  })
  await h.service.tick()
  h.setState(song('2002', '会失败的一首', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.counters.failed, 1)
  assert.equal(h.service.counters.delivered, 0)
  assert.equal(h.service.lastNotifiedAt, 0)
  assert.equal(h.service.lastSkip.reason, 'failed')
  boom = false
  h.setState(song('3003', '重试成功的一首', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.equal(sent.length, 1)
  assert.equal(h.service.counters.failed, 1)
  assert.equal(h.service.counters.delivered, 1)
})

test('自己用插件点歌/日推/切歌：看到目标曲目也吞掉，不算伙伴手动换歌', async () => {
  for (const [event, result, newId, title] of [
    ['play_song', { ok: true, targetId: '2002', targetSong: { id: '2002' } }, '2002', '夜生香'],
    ['next', { ok: true, now: { songId: '3003' } }, '3003', '下一首'],
    ['play_daily', { ok: true, firstSong: { id: '4004' } }, '4004', '日推第一首'],
  ]) {
    const h = harness()
    h.service.enable()
    await h.service.tick()
    h.player.emit('self-action', { action: event })
    assert.equal(h.service.suppress.action, event)
    h.setState(song(newId, title, '某歌手'))
    // 动作返回前日志先追上：tick 只吞掉
    assert.equal(await h.service.tick(), false)
    h.player.emit('self-action-result', { action: event, result })
    h.advance(5000)
    assert.equal(await h.service.tick(), false)
    assert.equal(h.sent.length, 0)
    assert.equal(h.service.counters.suppressedSelf, 1)
    assert.equal(h.service.lastSuppressed.songId, newId)
    // 之后伙伴手动换歌，照常通知
    h.advance(10000)
    h.setState(song('9009', '伙伴自己换的歌', '某歌手'))
    await h.service.tick()
    h.advance(1001)
    assert.equal(await h.service.tick(), true)
    assert.equal(h.sent.length, 1)
    assert.match(h.sent[0].payload.content[0].text, /伙伴自己换的歌/)
  }
})

test('自己点歌但动作先返回、日志后追上：只对目标 songId 保持抑制', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.emit('self-action', { action: 'play_song' })
  h.player.emit('self-action-result', { action: 'play_song', result: { ok: true, targetId: '2002', targetSong: { id: '2002' } } })
  assert.equal(h.service.suppress.expected, '2002')
  h.advance(300)
  h.setState(song('2002', '夜生香', 'Kira'))
  assert.equal(await h.service.tick(), false)
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.suppressedSelf, 1)
})

test('回归：next/prev 的返回里还是旧曲（客户端热键异步生效）时，不能提前解除抑制导致自己的切歌被当成手动换歌', async () => {
  for (const action of ['next', 'prev']) {
    const h = harness()
    h.service.enable()
    await h.service.tick()
    // 真实实测里 next 返回的 now 仍是按键前的 songId（1001），但新曲稍后才写进 elog
    h.player.emit('self-action', { action })
    h.player.emit('self-action-result', { action, result: { ok: true, now: { songId: '1001' } } })
    assert.equal(h.service.suppress?.action, action)
    assert.equal(h.service.suppress.expected, '')
    assert.ok(h.service.suppress.ttl <= 3000)
    h.advance(400)
    h.setState(song('1398663411', '冬眠', '司南'))
    assert.equal(await h.service.tick(), false)
    assert.equal(h.service.suppress, null)
    h.advance(5000)
    assert.equal(await h.service.tick(), false)
    assert.equal(h.sent.length, 0, `${action} 自己的切歌不应投递`)
    assert.equal(h.service.counters.delivered, 0)
    assert.equal(h.service.counters.suppressedSelf, 1)
    // 自己的操作被吞掉后，伙伴下一次手动换歌仍然正常通知
    h.setState(song('5005', '伙伴手动换的', '某歌手'))
    await h.service.tick()
    h.advance(1001)
    assert.equal(await h.service.tick(), true)
    assert.match(h.sent[0].payload.content[0].text, /伙伴手动换的/)
  }
})

test('next/prev 返回时日志已经换了：立即认定为自操作吞掉；按键没生效时抑制只保留短窗口不误伤伙伴', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.emit('self-action', { action: 'next' })
  h.setState(song('1398663411', '冬眠', '司南'))
  h.player.emit('self-action-result', { action: 'next', result: { ok: true, now: { songId: '1001' } } })
  assert.equal(h.service.suppress, null)
  assert.equal(h.service.counters.suppressedSelf, 1)
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)

  // 按键没生效（没有新曲）。短窗口过后伙伴手动换歌不应被吞。
  h.player.emit('self-action', { action: 'next' })
  h.player.emit('self-action-result', { action: 'next', result: { ok: true, now: { songId: '1398663411' } } })
  h.advance(3001)
  h.setState(song('5005', '窗口后伙伴手动换的', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[0].payload.content[0].text, /窗口后伙伴手动换的/)
})

test('等自己的目标时伙伴先手动切到另一首：不误吞伙伴的歌', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.emit('self-action', { action: 'play_song' })
  h.player.emit('self-action-result', { action: 'play_song', result: { ok: true, targetId: '2002' } })
  h.setState(song('5555', '伙伴中途手动换的', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[0].payload.content[0].text, /伙伴中途手动换的/)
})

test('自己点歌失败：立刻解除抑制，不吞掉伙伴下一次手动换歌', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.emit('self-action', { action: 'play_song' })
  h.player.emit('self-action-result', { action: 'play_song', result: { ok: false, error: 'not found' } })
  assert.equal(h.service.suppress, null)
  h.setState(song('6006', '伙伴换的下一首', '某歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[0].payload.content[0].text, /伙伴换的下一首/)
})

test('日志歌名/歌手暂时为空：先用 dailyNames 里真实歌名补全；都没有就如实标暂未识别', async () => {
  const h = harness()
  h.player.dailyNames = { until: h.now() + 60000, names: new Map([['2002', { title: '补全的真歌名', artist: '补全的歌手' }]]) }
  h.service.enable()
  await h.service.tick()
  h.setState(song('2002', '', ''))
  await h.service.tick()
  // 没歌名时多等一会儿补元数据，但仍只用日志车道自己的信息
  h.advance(1800)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[0].payload.content[0].text, /补全的真歌名/)
  assert.match(h.sent[0].payload.content[0].text, /补全的歌手/)
  // 第二首没有任何元数据
  h.advance(20000)
  h.setState(song('3003', '', ''))
  await h.service.tick()
  h.advance(1800)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[1].payload.content[0].text, /歌名暂未识别/)
  assert.match(h.sent[1].payload.content[0].text, /歌手暂未识别/)
})

test('非日推手动换歌：日志没有歌名时从 PlayerService 合并状态补全，但 songId 对不上不采用', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.state = async () => ({ ok: true, now: { songId: '4004', title: '窗口认出的歌名', artist: '窗口认出的歌手' } })
  h.setState(song('4004', '', ''))
  await h.service.tick()
  h.advance(1800)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[0].payload.content[0].text, /《窗口认出的歌名》 - 窗口认出的歌手/)
  // 下一首 PlayerService 还没跟上车（或返回别的歌）：宁可暂未识别，也不借错名字
  h.advance(20000)
  h.setState(song('5005', '', ''))
  await h.service.tick()
  h.advance(1800)
  assert.equal(await h.service.tick(), true)
  assert.match(h.sent[1].payload.content[0].text, /歌名暂未识别/)
  assert.doesNotMatch(h.sent[1].payload.content[0].text, /窗口认出的歌名/)
})

test('新曲在最长等待内短暂暂停：恢复后重新稳定再投递一次；超时或一直没起播：放弃不通知；等待语音检查时歌被切走：投递前复核跳过', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  // 新歌先短暂播放一下、接着在稳定前暂停，但仍在 maxWaitMs 窗口内恢复
  h.setState(song('2002', '缓冲中暂停', '某歌手', { playing: false }))
  await h.service.tick()
  h.advance(100)
  h.setState(song('2002', '缓冲中暂停', '某歌手', { playing: true }))
  assert.equal(await h.service.tick(), false)
  h.advance(500)
  h.setState(song('2002', '缓冲中暂停', '某歌手', { playing: false }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.pending.id, '2002')
  assert.equal(h.service.counters.skippedNotPlaying, 0)
  h.advance(200)
  h.setState(song('2002', '缓冲中暂停', '某歌手', { playing: true }))
  assert.equal(await h.service.tick(), false)
  h.advance(999)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  h.advance(2)
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 1)
  assert.match(h.sent[0].payload.content[0].text, /《缓冲中暂停》/)
  assert.equal(h.service.counters.delivered, 1)
  assert.equal(h.service.counters.skippedNotPlaying, 0)

  // 在最长等待窗口内先播后暂停，但暂停到超过 maxWaitMs 才放弃；之后同曲恢复不补发
  h.setState(song('2102', '窗口内放弃', '某歌手', { playing: true }))
  await h.service.tick()
  h.advance(300)
  h.setState(song('2102', '窗口内放弃', '某歌手', { playing: false }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.pending.id, '2102')
  assert.equal(h.service.counters.skippedNotPlaying, 0)
  h.advance(3200)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.pending, null)
  assert.equal(h.service.lastSkip.reason, 'skippedNotPlaying')
  assert.equal(h.service.counters.skippedNotPlaying, 1)
  h.setState(song('2102', '窗口内放弃', '某歌手', { playing: true }))
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 1)

  // 一直没有起播：窗口到期放弃一次
  h.setState(song('3003', '一直没起播', '某歌手', { playing: false }))
  await h.service.tick()
  h.advance(3500)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.counters.skippedNotPlaying, 2)

  let release
  const gate = new Promise((r) => { release = r })
  const h2 = harness({ getVoiceMute: async () => { await gate; return { muted: false } } })
  h2.service.enable()
  await h2.service.tick()
  h2.setState(song('2002', '刚要投递', '某歌手'))
  await h2.service.tick()
  h2.advance(1001)
  const p = h2.service.tick()
  await new Promise((r) => setTimeout(r, 0))
  h2.setState(song('2002', '刚要投递', '某歌手', { playing: false }))
  release()
  assert.equal(await p, false)
  assert.equal(h2.service.lastSkip.reason, 'skippedStale')
  assert.equal(h2.sent.length, 0)
})

test('关闭后不再观察；重新开启重新建立基线，不补发关闭期间的变化', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.setState(song('2002', '换了一首', '某歌手'))
  await h.service.tick()
  h.service.disable()
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.lastSkip, null)
  h.service.enable()
  assert.equal(h.service.lastSeenId, '')
  assert.equal(await h.service.tick(), false)
  h.advance(5000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
})

test('陪听事件提示：每首歌都要求联网查资料与网友评论，并说自己的看法，不只报歌名进度', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.setState(song('7007', '测试陪听歌', '测试歌手'))
  await h.service.tick()
  h.advance(1001)
  assert.equal(await h.service.tick(), true)
  const text = h.sent[0].payload.content[0].text
  assert.match(text, /web_search/)
  assert.match(text, /web_fetch/)
  assert.match(text, /评论/)
  assert.match(text, /自己的立场和感受/)
  assert.match(text, /不要只报歌名和进度/)
  assert.match(text, /查不到.*如实/)
  assert.doesNotMatch(text, /信息不够就简单说正在听这首/)
})

test('同曲暂停超过 1 秒后再继续：等稳定后投递一条续播事件，只读一句声音反馈，且不重复', async () => {
  const h = harness()
  h.setState(song('3003', '慢慢喜欢你', '莫文蔚'))
  h.service.enable()
  await h.service.tick()
  h.advance(5000)
  h.setState(song('3003', '慢慢喜欢你', '莫文蔚', { playing: false, positionMs: 2000 }))
  assert.equal(await h.service.tick(), false)
  h.advance(1500)
  h.setState(song('3003', '慢慢喜欢你', '莫文蔚', { playing: true, positionMs: 2200 }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.service.resumePending.pausedMs, 1500)
  h.advance(300)
  assert.equal(await h.service.tick(), false)
  h.advance(300)
  assert.equal(await h.service.tick(), true)
  assert.equal(h.sent.length, 1)
  const text = h.sent[0].payload.content[0].text
  assert.match(text, /暂停后又继续播放了/)
  assert.match(text, /同一首歌，不是换歌/)
  assert.match(text, /慢慢喜欢你/)
  assert.match(text, /莫文蔚/)
  assert.match(text, /15~40字/)
  assert.match(text, /不要调用 web_search/)
  assert.match(text, /自动朗读/)
  assert.match(text, /不要用 pet_say/)
  assert.equal(h.service.lastDelivered.kind, 'resume')
  assert.equal(h.service.lastDelivered.pausedMs, 1500)
  assert.equal(h.service.lastDelivered.songId, '3003')
  assert.equal(h.service.counters.delivered, 1)
  h.advance(5000)
  h.setState(song('3003', '慢慢喜欢你', '莫文蔚', { playing: true, positionMs: 7300 }))
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 1)
})

test('暂停不足 1 秒不触发续播反馈', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: 2000 }))
  await h.service.tick()
  h.advance(900)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 2100 }))
  assert.equal(await h.service.tick(), false)
  h.advance(2000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.skippedResumeShort, 1)
})

test('暂停后进度跳变（像切了位置/重新载入）不触发续播反馈', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: 2000 }))
  await h.service.tick()
  h.advance(2000)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 9000 }))
  assert.equal(await h.service.tick(), false)
  h.advance(2000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.skippedResumeSeek, 1)
})

test('续播反馈有 30 秒冷却：短时间连续暂停继续只投递第一次，冷却后再恢复', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  const pauseResume = async (pos) => {
    h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: pos }))
    await h.service.tick()
    h.advance(1500)
    h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: pos + 200 }))
    await h.service.tick()
    h.advance(600)
    return h.service.tick()
  }
  assert.equal(await pauseResume(2000), true)
  assert.equal(h.sent.length, 1)
  assert.equal(await pauseResume(5000), false)
  assert.equal(h.sent.length, 1)
  assert.equal(h.service.counters.skippedResumeCooldown, 1)
  h.advance(30001)
  assert.equal(await pauseResume(9000), true)
  assert.equal(h.sent.length, 2)
})

test('音乐插件自己的暂停/继续操作不会触发续播反馈', async () => {
  const h = harness()
  h.service.enable()
  await h.service.tick()
  h.player.emit('self-action', { action: 'pause' })
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: 2000 }))
  assert.equal(await h.service.tick(), false)
  h.advance(1500)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 2200 }))
  assert.equal(await h.service.tick(), false)
  h.advance(1000)
  assert.equal(await h.service.tick(), false)
  h.advance(7000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
  assert.equal(h.service.counters.delivered, 0)
})

test('resumeComment 关闭时不产生续播反馈', async () => {
  const h = harness({ config: { resumeComment: false } })
  h.service.enable()
  await h.service.tick()
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: false, positionMs: 2000 }))
  await h.service.tick()
  h.advance(1500)
  h.setState(song('1001', '起点的歌', '起点歌手', { playing: true, positionMs: 2200 }))
  await h.service.tick()
  h.advance(1000)
  assert.equal(await h.service.tick(), false)
  assert.equal(h.sent.length, 0)
})
