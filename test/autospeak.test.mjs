import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import {
  buildTtsRequestBody,
  createAutoSpeak,
  extractPetSaySpeech,
  isProcessAlive,
  readEngineLock,
  releaseEngineLock,
  splitForSpeech,
  tryAcquireEngineLock,
  writeEngineLock,
} from '../plugins/dfy-voice/autospeak.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function startMuteServer(getMuted) {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ muted: getMuted() }))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  const { port } = server.address()
  return {
    url: `http://127.0.0.1:${port}/voice-mute`,
    close: () => new Promise((resolve) => {
      server.closeAllConnections?.()
      server.close(resolve)
    }),
  }
}

async function waitFor(predicate, timeoutMs = 3000, hint = '') {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error(`waitFor timeout ${hint}`)
    await sleep(10)
  }
}

function makeRig({ acfg = {}, deps = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autospeak-test-'))
  const outDir = path.join(dir, 'out')
  const cfg = {
    outDir,
    serviceUrl: 'http://127.0.0.1:1',
    autoSpeak: {
      enabled: true,
      outDir: path.join(outDir, 'auto-voice'),
      ttsLogDir: path.join(outDir, 'tts-logs'),
      muteProbeUrl: '',
      prewarm: false,
      ...acfg,
    },
  }
  const auto = createAutoSpeak({ cfg, ensureRvc: async () => {}, deps })
  const log = () => {
    try {
      return fs.readFileSync(path.join(outDir, 'auto-speak.log'), 'utf8')
    } catch {
      return ''
    }
  }
  const cleanup = () => {
    try {
      auto.dispose()
    } catch {
      /* 忽略 */
    }
    fs.rmSync(dir, { recursive: true, force: true })
  }
  return { auto, log, cleanup }
}

function emitTurn(auto, text, turn = 1, sid = 's1') {
  const session = { id: sid, header: {} }
  auto.onSessionEvent(session, {
    type: 'assistant/message',
    data: { turn, step: 1, message: { content: [{ type: 'text', text }] } },
  })
  auto.onSessionEvent(session, {
    type: 'turn/end',
    data: { turn, reason: { kind: 'completed' } },
  })
}

test('splitForSpeech：空文本、短回复单片、长回复首块短且内容完整', () => {
  assert.deepEqual(splitForSpeech(''), [])
  assert.deepEqual(splitForSpeech('   '), [])
  const short = '你好呀，今天天气不错。'
  assert.deepEqual(splitForSpeech(short), [short])

  const long = '今天天气真不错，我们一起去海边散步吧。下午太阳很好，海风也很温柔！晚上回来还可以吃一顿热腾腾的晚饭，然后美美地睡一觉。明天还要早起去看日出呢。'
  const chunks = splitForSpeech(long, { firstChunkChars: 24, chunkChars: 60 })
  assert.ok(chunks.length >= 2, `应切成多块：${JSON.stringify(chunks)}`)
  assert.ok(Array.from(chunks[0]).length <= 24)
  for (const c of chunks) {
    assert.ok(c.length > 0)
    assert.ok(Array.from(c).length <= 60, `块超长：${c}`)
  }
  assert.equal(chunks.join('').replace(/\s+/g, ''), long.replace(/\s+/g, ''))
})

test('TTS 请求默认走 GPU 并行推理（parallel_infer=true / batch_size=8 / cut5），可配置覆盖', () => {
  const body = buildTtsRequestBody('你好呀。', { refAudio: 'r.wav', promptText: 'p' })
  assert.equal(body.text_split_method, 'cut5')
  assert.equal(body.batch_size, 8)
  assert.equal(body.parallel_infer, true)
  assert.equal(body.streaming_mode, 0)
  const over = buildTtsRequestBody('你好呀。', { batchSize: 4, parallelInfer: false, textSplitMethod: 'cut2' })
  assert.equal(over.batch_size, 4)
  assert.equal(over.parallel_infer, false)
  assert.equal(over.text_split_method, 'cut2')
})

test('splitForSpeech：不拆小数/版本号，超长英文按空格切且不丢词，过短句尾会与后句合并', () => {
  const decimal = '版本 3.14 已发布。价格 2.0 也稳定。'
  assert.deepEqual(splitForSpeech(decimal, { firstChunkChars: 24, chunkChars: 60 }), [decimal])

  const en = 'This is a long English sentence without punctuation and it should be split at spaces rather than inside words for the speech pipeline test.'
  const enChunks = splitForSpeech(en, { firstChunkChars: 24, chunkChars: 40 })
  assert.ok(enChunks.length >= 3, JSON.stringify(enChunks))
  assert.ok(Array.from(enChunks[0]).length <= 24)
  for (const c of enChunks) assert.ok(Array.from(c).length <= 40)
  assert.deepEqual(enChunks.join(' ').split(/\s+/), en.split(/\s+/))

  const tiny = '好。接下来这一句话特别长没有逗号一直说到超过首批二十四个字的上限为止看看怎么切分吧。'
  const tinyChunks = splitForSpeech(tiny, { firstChunkChars: 24, chunkChars: 60 })
  assert.ok(tinyChunks.length >= 2)
  assert.equal(Array.from(tinyChunks[0]).length, 24)
  assert.ok(tinyChunks[0].startsWith('好。'))
  assert.ok(!tinyChunks.includes('好。'))
  assert.equal(tinyChunks.join(''), tiny)
})

test('分句流水线：第一块就绪即播放，同时后台合成下一块，按序播完全部', async () => {
  const events = []
  let synthCount = 0
  const text = '第一句要读出来，后面还有内容要接着说。第二句也不短，继续往下讲一讲吧。第三句用来凑够多块，让流水线展示并行合成。第四句收个尾，保证块数足够多。'
  const acfg = { firstChunkChars: 18, chunkChars: 24 }
  const expected = splitForSpeech(text, { firstChunkChars: 18, chunkChars: 24 })
  assert.ok(expected.length >= 3, `需要至少 3 块，实际 ${expected.length}: ${JSON.stringify(expected)}`)
  const deps = {
    synthesize: async (t, signal) => {
      const i = synthCount++
      events.push(`synth-start-${i}`)
      await sleep(i === 0 ? 2 : 60)
      if (signal?.aborted) throw new Error('aborted')
      events.push(`synth-done-${i}`)
      return { file: `C:\\fake\\chunk-${i}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      const i = Number(String(file).match(/chunk-(\d+)/)[1])
      events.push(`play-start-${i}`)
      await sleep(15)
      events.push(`play-end-${i}`)
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg, deps })
  try {
    emitTurn(rig.auto, text, 1)
    await waitFor(() => events.filter((e) => e.startsWith('play-end-')).length === expected.length, 5000, events.join(','))
    assert.equal(events.filter((e) => e.startsWith('synth-start-')).length, expected.length)
    assert.deepEqual(
      events.filter((e) => e.startsWith('play-start-')).map((e) => Number(e.split('-')[2])),
      expected.map((_, i) => i),
    )
    const idxPlay0 = events.indexOf('play-start-0')
    const idxSynth1Done = events.indexOf('synth-done-1')
    assert.ok(idxPlay0 >= 0 && idxPlay0 < idxSynth1Done, `第一块开播应早于第二块合成完成：${events.join(',')}`)
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    const log = rig.log()
    assert.match(log, /分句播放开始 session=s1 turn=1 chunk=1\/\d+/)
    assert.match(log, /首声延迟 session=s1 turn=1 ms=\d+ chunk=1\/\d+/)
    assert.match(log, /分句播放结束 session=s1 turn=1 chunk=1\/\d+ exit=0/)
    assert.match(log, /播放结束 exit=0 session=s1 turn=1 chunks=\d+/)
    assert.doesNotMatch(log, /分句合成失败/)
  } finally {
    rig.cleanup()
  }
})

test('短回复仍是单块：只合成一次、播放一次', async () => {
  const texts = []
  const plays = []
  const deps = {
    synthesize: async (t) => {
      texts.push(t)
      return { file: `C:\\fake\\chunk-${texts.length - 1}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      return { ok: true }
    },
  }
  const rig = makeRig({ deps })
  try {
    emitTurn(rig.auto, '收到啦。', 3)
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    assert.deepEqual(texts, ['收到啦。'])
    assert.equal(plays.length, 1)
    assert.match(rig.log(), /chunk=1\/1/)
  } finally {
    rig.cleanup()
  }
})

test('打断：正在播放时取消当前播放，终止在合成分块且不再合成/播放剩余块', async () => {
  const text = '第一句话我们正在播放。第二句话还在后台合成中。第三句话绝对不应该被合成或播放。'
  const acfg = { firstChunkChars: 12, chunkChars: 12 }
  const expected = splitForSpeech(text, { firstChunkChars: 12, chunkChars: 12 })
  assert.ok(expected.length >= 3)
  const synthCalls = []
  const playCalls = []
  const deps = {
    synthesize: async (t, signal) => {
      const i = synthCalls.length
      synthCalls.push(t)
      if (i === 0) return { file: `C:\\fake\\chunk-${i}.wav`, ms: 1, rvcOk: true }
      await new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('aborted'))
        const timer = setTimeout(() => {
          cleanup()
          resolve()
        }, 150)
        const onAbort = () => {
          cleanup()
          reject(new Error('aborted'))
        }
        const cleanup = () => {
          clearTimeout(timer)
          signal?.removeEventListener('abort', onAbort)
        }
        signal?.addEventListener('abort', onAbort, { once: true })
      })
      return { file: `C:\\fake\\chunk-${i}.wav`, ms: 1, rvcOk: true }
    },
    playFile: (file) => {
      const i = Number(String(file).match(/chunk-(\d+)/)[1])
      playCalls.push(i)
      if (i === 0) return new Promise(() => {})
      return Promise.resolve({ ok: true })
    },
  }
  const rig = makeRig({ acfg, deps })
  try {
    emitTurn(rig.auto, text, 2)
    await waitFor(() => playCalls.length === 1 && synthCalls.length >= 2, 2000, `play=${playCalls.length} synth=${synthCalls.length}`)
    rig.auto.interrupt('测试打断')
    await waitFor(() => rig.log().includes('播放被打断 session=s1 turn=2'), 2000, rig.log())
    await sleep(100)
    assert.deepEqual(playCalls, [0])
    assert.equal(synthCalls.length, 2)
    const log = rig.log()
    assert.match(log, /打断当前播放（测试打断）/)
    assert.match(log, /播放被打断 session=s1 turn=2/)
    assert.match(log, /合成已取消 session=s1 turn=2/)
    assert.doesNotMatch(log, /播放结束 exit=0 session=s1 turn=2/)
  } finally {
    rig.cleanup()
  }
})

test('卸载：正在合成时中止当前请求，不再启动后续块也不播放', async () => {
  const text = '第一句很长要慢慢合成，第二句也不短，第三句更在后面等着。'
  const acfg = { firstChunkChars: 12, chunkChars: 12 }
  const expected = splitForSpeech(text, { firstChunkChars: 12, chunkChars: 12 })
  assert.ok(expected.length >= 3)
  let synths = 0
  let plays = 0
  const deps = {
    synthesize: async (_t, signal) => {
      synths += 1
      await new Promise((resolve, reject) => {
        if (signal?.aborted) return reject(new Error('aborted'))
        const timer = setTimeout(() => {
          cleanup()
          resolve()
        }, 200)
        const onAbort = () => {
          cleanup()
          reject(new Error('aborted'))
        }
        const cleanup = () => {
          clearTimeout(timer)
          signal?.removeEventListener('abort', onAbort)
        }
        signal?.addEventListener('abort', onAbort, { once: true })
      })
      return { file: 'C:\\fake\\chunk-0.wav', ms: 1, rvcOk: true }
    },
    playFile: async () => {
      plays += 1
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg, deps })
  try {
    emitTurn(rig.auto, text, 4)
    await waitFor(() => synths === 1, 2000)
    rig.auto.dispose()
    await waitFor(() => rig.log().includes('自动朗读已停用'), 1000, rig.log())
    await sleep(120)
    assert.equal(synths, 1)
    assert.equal(plays, 0)
    assert.match(rig.log(), /合成已取消 session=s1 turn=4/)
  } finally {
    rig.cleanup()
  }
})

test('单块合成失败：跳过失败块，其余块按序继续播放', async () => {
  const text = '第一块正常合成并播放出来。第二块故意让它失败掉。第三块仍然可以正常播放，第四块收尾。'
  const acfg = { firstChunkChars: 8, chunkChars: 8 }
  const expected = splitForSpeech(text, { firstChunkChars: 8, chunkChars: 8 })
  assert.ok(expected.length >= 4)
  const playCalls = []
  let synthIdx = 0
  const deps = {
    synthesize: async () => {
      const i = synthIdx++
      if (i === 1) throw new Error('模拟合成错误')
      return { file: `C:\\fake\\chunk-${i}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      playCalls.push(Number(String(file).match(/chunk-(\d+)/)[1]))
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg, deps })
  try {
    emitTurn(rig.auto, text, 5)
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    assert.deepEqual(playCalls, expected.map((_, i) => i).filter((i) => i !== 1))
    assert.match(rig.log(), /分句合成失败 session=s1 turn=5 chunk=2\/\d+：模拟合成错误/)
  } finally {
    rig.cleanup()
  }
})

test('prewarm：开启时只预热一次，关闭或提前卸载时不预热', async () => {
  let calls = 0
  const rig = makeRig({
    acfg: { prewarm: true, prewarmDelayMs: 0 },
    deps: { ensureTts: async () => { calls += 1 } },
  })
  try {
    await waitFor(() => rig.log().includes('SYS 预热完成 GPT-SoVITS'), 2000, rig.log())
    await sleep(40)
    assert.equal(calls, 1)
    assert.match(rig.log(), /SYS 预热 GPT-SoVITS/)
  } finally {
    rig.cleanup()
  }

  let offCalls = 0
  const off = makeRig({
    acfg: { prewarm: false, prewarmDelayMs: 0 },
    deps: { ensureTts: async () => { offCalls += 1 } },
  })
  try {
    await sleep(60)
    assert.equal(offCalls, 0)
    assert.doesNotMatch(off.log(), /SYS 预热/)
  } finally {
    off.cleanup()
  }

  let disposedCalls = 0
  const early = makeRig({
    acfg: { prewarm: true, prewarmDelayMs: 80 },
    deps: { ensureTts: async () => { disposedCalls += 1 } },
  })
  try {
    early.auto.dispose()
    await sleep(140)
    assert.equal(disposedCalls, 0)
    assert.doesNotMatch(early.log(), /SYS 预热/)
  } finally {
    early.cleanup()
  }
})

test('extractPetSaySpeech：去掉分段动作与行内动作，只保留气泡文字', () => {
  assert.equal(extractPetSaySpeech(''), '')
  assert.equal(
    extractPetSaySpeech('第一句气泡。【happy】第二句<wave>也在气泡里，库...'),
    '第一句气泡。第二句也在气泡里，库...',
  )
  assert.equal(extractPetSaySpeech('【吃白饭】嗯，好吃！', 1200), '嗯，好吃！')
  assert.doesNotMatch(extractPetSaySpeech('好呀【spin】转一圈<happy>。'), /happy|spin|【|】|<|>/)
})

test('pet_say 气泡也自动朗读：成功结果回来才入队，动作标记不念；失败或已被新消息打断则不念', async () => {
  const spoken = []
  const deps = {
    synthesize: async (t) => {
      spoken.push(t)
      return { file: `C:\\fake\\pet-${spoken.length}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async () => ({ ok: true }),
  }
  const rig = makeRig({ deps })
  const session = { id: 's1', header: {} }
  const call = (callId, script) =>
    rig.auto.onSessionEvent(session, {
      type: 'tool/call',
      data: { turn: 7, step: 2, callId, name: 'pet_say', arguments: JSON.stringify({ script }) },
    })
  const result = (callId, { text = '桌宠气泡已安排（1 段）：…', isError = false } = {}) =>
    rig.auto.onSessionEvent(session, {
      type: 'tool/result',
      data: { message: { role: 'tool', toolCallId: callId, isError, content: [{ type: 'text', text }] } },
    })
  try {
    call('pet-ok', '摸摸头，好乖呀。【happy】第二句也要念！')
    await sleep(30)
    assert.equal(spoken.length, 0, '工具结果回来前不应念')
    result('pet-ok')
    await waitFor(() => spoken.length >= 1 && rig.log().includes('分句播放结束'), 2000, rig.log())
    const text = spoken.join('')
    assert.match(text, /摸摸头，好乖呀。/)
    assert.match(text, /第二句也要念！/)
    assert.doesNotMatch(text, /happy|【|】/)
    assert.match(rig.log(), /捕获气泡说话请求 session=s1 turn=7 callId=pet-ok/)
    assert.match(rig.log(), /捕获气泡朗读 session=s1 turn=7 callId=pet-ok/)
    assert.match(rig.log(), /入队气泡朗读 session=s1 callId=pet-ok/)

    const beforeFail = spoken.length
    call('pet-fail', '这个气泡其实没有发出去。')
    result('pet-fail', { text: '桌宠窗口没开或不可见', isError: true })
    await sleep(60)
    assert.equal(spoken.length, beforeFail, '失败的工具结果不应朗读')
    assert.match(rig.log(), /气泡没有成功发出，跳过朗读 session=s1 callId=pet-fail/)

    call('pet-aborted', '用户已经发了新消息，这句不该再念。')
    rig.auto.onSessionEvent(session, { type: 'user/message', data: {} })
    result('pet-aborted')
    await sleep(60)
    assert.equal(spoken.length, beforeFail, '被新消息打断的待发气泡不应朗读')
  } finally {
    rig.cleanup()
  }
})

test('targetCwd：只朗读目标工作区的根会话，其他工作区的传话不会打断朗读', async () => {
  const spoken = []
  const plays = []
  let releaseSynth = () => {}
  const deps = {
    synthesize: async (t, signal) => {
      const n = spoken.length + 1
      spoken.push(t)
      if (n === 1) {
        await new Promise((resolve, reject) => {
          releaseSynth = resolve
          const timer = setTimeout(resolve, 1000)
          const onAbort = () => {
            clearTimeout(timer)
            reject(new Error('aborted'))
          }
          if (signal?.aborted) return onAbort()
          signal?.addEventListener('abort', onAbort, { once: true })
        })
      }
      if (signal?.aborted) throw new Error('aborted')
      return { file: `C:\\fake\\cwd-${n}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { targetCwd: 'D:\\Workspace\\Chat' }, deps })
  try {
    const chat = { id: 'chat', header: { cwd: 'D:/Workspace/Chat' } }
    const daily = { id: 'daily', header: { cwd: 'D:\\Workspace\\Daily' } }
    rig.auto.onSessionEvent(daily, {
      type: 'assistant/message',
      data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: '日常的事不该念。' }] } },
    })
    rig.auto.onSessionEvent(daily, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } })
    await sleep(30)
    assert.equal(spoken.length, 0)

    rig.auto.onSessionEvent(chat, {
      type: 'assistant/message',
      data: { turn: 2, step: 1, message: { content: [{ type: 'text', text: '聊天这句要念出来。' }] } },
    })
    rig.auto.onSessionEvent(chat, { type: 'turn/end', data: { turn: 2, reason: { kind: 'completed' } } })
    await waitFor(() => spoken.length === 1, 2000, rig.log())

    rig.auto.onSessionEvent(daily, { type: 'turn/start', data: { turn: 2 } })
    rig.auto.onSessionEvent(daily, { type: 'user/message', data: {} })
    await sleep(40)
    releaseSynth()
    await waitFor(() => plays.length === 1 && rig.log().includes('播放结束 exit=0'), 3000, rig.log())
    assert.deepEqual(spoken, ['聊天这句要念出来。'])
    assert.deepEqual(plays, ['C:\\fake\\cwd-1.wav'])
    assert.doesNotMatch(rig.log(), /打断当前播放|合成已取消/)
  } finally {
    releaseSynth()
    rig.cleanup()
  }
})

test('静音打断：按住语音输入取消合成，松开后不补读、安静结束', async () => {
  let probeMuted = false
  const server = await startMuteServer(() => probeMuted)
  const spoken = []
  const plays = []
  const deps = {
    synthesize: async (t, signal) => {
      spoken.push(t)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1000)
        const onAbort = () => {
          clearTimeout(timer)
          reject(new Error('aborted'))
        }
        if (signal?.aborted) return onAbort()
        signal?.addEventListener('abort', onAbort, { once: true })
      })
      if (signal?.aborted) throw new Error('aborted')
      return { file: `C:\\fake\\mute-${spoken.length}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { muteProbeUrl: server.url }, deps })
  try {
    emitTurn(rig.auto, '这句话先憋着，按了语音键就作废。', 1)
    await waitFor(() => spoken.length === 1, 2000, rig.log())
    probeMuted = true
    await waitFor(() => rig.log().includes('桌宠按住语音输入，暂时静音自动朗读'), 2000, rig.log())
    assert.equal(plays.length, 0)
    probeMuted = false
    await sleep(350)
    assert.equal(spoken.length, 1)
    assert.equal(plays.length, 0)
    assert.match(rig.log(), /松开语音输入，恢复自动朗读（不补读）/)
    assert.doesNotMatch(rig.log(), /恢复被静音中断的朗读|暂存被静音中断/)
  } finally {
    rig.cleanup()
    await server.close()
  }
})

test('静音打断期间目标会话来了新消息：松开后也不补读旧句', async () => {
  let probeMuted = false
  const server = await startMuteServer(() => probeMuted)
  const spoken = []
  const plays = []
  const deps = {
    synthesize: async (t, signal) => {
      spoken.push(t)
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, 1000)
        const onAbort = () => {
          clearTimeout(timer)
          reject(new Error('aborted'))
        }
        if (signal?.aborted) return onAbort()
        signal?.addEventListener('abort', onAbort, { once: true })
      })
      if (signal?.aborted) throw new Error('aborted')
      return { file: `C:\\fake\\stale-${spoken.length}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { muteProbeUrl: server.url }, deps })
  const session = { id: 's1', header: {} }
  try {
    emitTurn(rig.auto, '旧句先憋着，等会儿说。', 1)
    await waitFor(() => spoken.length === 1, 2000, rig.log())
    probeMuted = true
    await waitFor(() => rig.log().includes('桌宠按住语音输入，暂时静音自动朗读'), 2000, rig.log())
    rig.auto.onSessionEvent(session, { type: 'user/message', data: {} })
    probeMuted = false
    await sleep(350)
    assert.equal(plays.length, 0)
  } finally {
    rig.cleanup()
    await server.close()
  }
})

test('气泡与最终回复近似但非同字：相似度达到 0.5 也跳过最终回复，同一轮只念一遍', async () => {
  const spoken = []
  const plays = []
  const deps = {
    synthesize: async (t) => {
      spoken.push(t)
      return { file: `C:\\fake\\dup-${spoken.length}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      return { ok: true }
    },
  }
  const rig = makeRig({ deps })
  const session = { id: 's1', header: {} }
  const bubble = '查清楚啦！是两处卡住：按住语音键会把没合成完的朗读取消后没补读，别的会话传话又会全局打断朗读。日常已经修好重载了，你现在别按语音键，发句话测试，首块大概七到十八秒出声，库...'
  const final = '查清楚啦！原因有两处：第一，按住语音键会取消还没合成完的朗读，松开后也不会补读；第二，别的会话发来消息，会打断正在进行的整个朗读。日常已经修好并重新加载了。你现在别按语音键，发句话测试，第一段声音大概七到十八秒后出来，库...'
  try {
    rig.auto.onSessionEvent(session, {
      type: 'tool/call',
      data: { turn: 22, step: 1, callId: 'pet-22', name: 'pet_say', arguments: JSON.stringify({ script: bubble }) },
    })
    rig.auto.onSessionEvent(session, {
      type: 'tool/result',
      data: { message: { role: 'tool', toolCallId: 'pet-22', isError: false, content: [{ type: 'text', text: '桌宠气泡已安排（1 段）：…' }] } },
    })
    await waitFor(() => plays.length >= 1 && rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    const bubbleSynthCount = spoken.length
    rig.auto.onSessionEvent(session, {
      type: 'assistant/message',
      data: { turn: 22, step: 3, message: { content: [{ type: 'text', text: final }] } },
    })
    rig.auto.onSessionEvent(session, { type: 'turn/end', data: { turn: 22, reason: { kind: 'completed' } } })
    await sleep(60)
    assert.ok(bubbleSynthCount >= 1)
    assert.equal(spoken.length, bubbleSynthCount, '最终回复近似气泡时不应第二次合成朗读')
    assert.equal(plays.length, bubbleSynthCount)
    assert.match(rig.log(), /跳过最终回复朗读（与气泡重复） session=s1 turn=22 sim=0\.\d+ threshold=0\.5/)
  } finally {
    rig.cleanup()
  }
})

function writeTestWav(file, samples = 800) {
  const dataLen = samples * 2
  const buf = Buffer.alloc(44 + dataLen)
  buf.write('RIFF', 0)
  buf.writeUInt32LE(36 + dataLen, 4)
  buf.write('WAVE', 8)
  buf.write('fmt ', 12)
  buf.writeUInt32LE(16, 16)
  buf.writeUInt16LE(1, 20)
  buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(40000, 24)
  buf.writeUInt32LE(80000, 28)
  buf.writeUInt16LE(2, 32)
  buf.writeUInt16LE(16, 34)
  buf.write('data', 36)
  buf.writeUInt32LE(dataLen, 40)
  for (let i = 0; i < samples; i++) buf.writeInt16LE((i % 100) * 20, 44 + i * 2)
  fs.writeFileSync(file, buf)
}

test('首块超时兜底：先播预缓存开场句，首块合成完再接上正文不丢句', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autospeak-opener-'))
  const opener = path.join(dir, 'opener.wav')
  fs.writeFileSync(opener, 'RIFF')
  const events = []
  const deps = {
    synthesize: async () => {
      events.push('synth-start')
      await sleep(90)
      events.push('synth-done')
      return { file: 'C:\\fake\\chunk-0.wav', ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      if (file === opener) {
        events.push('opener-start')
        await sleep(12)
        events.push('opener-end')
        return { ok: true }
      }
      events.push('chunk-start')
      await sleep(12)
      events.push('chunk-end')
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { firstChunkFallbackMs: 20, fallbackOpeners: [opener], firstChunkChars: 24, chunkChars: 60 }, deps })
  try {
    emitTurn(rig.auto, '只有一块的回复。', 1)
    await waitFor(() => events.includes('chunk-end'), 3000, events.join(','))
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    assert.ok(events.indexOf('opener-start') >= 0, events.join(','))
    assert.ok(events.indexOf('opener-start') < events.indexOf('synth-done'), events.join(','))
    assert.ok(events.indexOf('chunk-start') > events.indexOf('synth-done'), events.join(','))
    const log = rig.log()
    assert.match(log, /首块超时兜底/)
    assert.match(log, /播放兜底开场句/)
    assert.match(log, /兜底开场句播放结束 .* exit=0/)
    assert.match(log, /播放结束 exit=0 .* chunks=1/)
  } finally {
    rig.cleanup()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('bufferAllChunks：等所有分块合成完，合并成一个 WAV 一次播完，中间不断档', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'autospeak-merge-'))
  const events = []
  const playFiles = []
  let seq = 0
  const deps = {
    synthesize: async (text, signal, meta) => {
      events.push(`synth-start-${meta.index}`)
      await sleep(15 + meta.index * 10)
      const file = path.join(tmp, `chunk-${meta.index}.wav`)
      writeTestWav(file, 800 + meta.index * 100)
      seq += 1
      events.push(`synth-done-${meta.index}`)
      return { file, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      events.push('play')
      playFiles.push(file)
      await sleep(10)
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { bufferAllChunks: true, firstChunkChars: 8, chunkChars: 8 }, deps })
  try {
    emitTurn(rig.auto, '第一块内容。第二块内容。第三块内容。', 9)
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 2000, rig.log())
    assert.equal(seq, 3, '分块应逐块合成而不是同时并发打到单线程服务')
    assert.equal(playFiles.length, 1, '合并后只调用一次播放')
    const lastSynth = Math.max(...events.map((e, i) => (e.startsWith('synth-done') ? i : -1)))
    const playAt = events.indexOf('play')
    assert.ok(playAt > lastSynth, `开播必须晚于全部块合成完成：${events.join(',')}`)
    assert.match(rig.log(), /缓冲全部句块 .*chunks=3/)
    assert.match(rig.log(), /缓冲完成 .*chunks=3/)
    assert.match(rig.log(), /合并音频 .*chunks=3/)
    assert.match(rig.log(), /合并播放开始 .*file=.*turn9\.wav/)
    assert.match(rig.log(), /播放结束 exit=0 .*chunks=3/)
    const merged = fs.readFileSync(playFiles[0])
    assert.equal(merged.toString('ascii', 0, 4), 'RIFF')
    const expectedData = (900 + 1000 + 1100) * 2
    assert.equal(merged.readUInt32LE(4), 36 + expectedData)
    assert.equal(merged.readUInt32LE(40), expectedData)
    assert.equal(merged.length, 44 + expectedData)
  } finally {
    rig.cleanup()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test('开场句最多只播一次：配两条也只播第一条一遍，正文合成慢时安静等待不循环', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autospeak-opener-once-'))
  const opener1 = path.join(dir, 'opener-1.wav')
  const opener2 = path.join(dir, 'opener-2.wav')
  fs.writeFileSync(opener1, 'RIFF')
  fs.writeFileSync(opener2, 'RIFF')
  const events = []
  const openerPlays = []
  const deps = {
    synthesize: async () => {
      events.push('synth-start')
      await sleep(160)
      events.push('synth-done')
      return { file: 'C:\\fake\\slow-chunk.wav', ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      if (file === opener1 || file === opener2) {
        openerPlays.push(path.basename(file))
        events.push(`opener-start-${path.basename(file)}`)
        await sleep(12)
        events.push(`opener-end-${path.basename(file)}`)
        return { ok: true }
      }
      events.push('chunk-start')
      await sleep(10)
      events.push('chunk-end')
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { firstChunkFallbackMs: 20, fallbackOpeners: [opener1, opener2], firstChunkChars: 24, chunkChars: 60 }, deps })
  try {
    emitTurn(rig.auto, '只有一块的回复。', 1)
    await waitFor(() => rig.log().includes('播放结束 exit=0'), 3000, rig.log())
    assert.deepEqual(openerPlays, ['opener-1.wav'], '开场句只播第一条一次，不循环也不轮播')
    assert.ok(events.indexOf('opener-start-opener-1.wav') < events.indexOf('synth-done'))
    assert.ok(events.indexOf('opener-end-opener-1.wav') < events.indexOf('synth-done'))
    assert.ok(events.indexOf('chunk-start') > events.indexOf('synth-done'))
    assert.doesNotMatch(rig.log(), /round=2/)
    assert.equal(openerPlays.filter((f) => f === 'opener-1.wav').length, 1)
    assert.equal(openerPlays.filter((f) => f === 'opener-2.wav').length, 0)
  } finally {
    rig.cleanup()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('静音打断已开始播放：松开后安静结束，不补读', async () => {
  let probeMuted = false
  const server = await startMuteServer(() => probeMuted)
  const spoken = []
  const plays = []
  const deps = {
    synthesize: async (text) => {
      spoken.push(text)
      return { file: `C:\\fake\\resume-${spoken.length}.wav`, ms: 1, rvcOk: true }
    },
    playFile: async (file) => {
      plays.push(file)
      if (plays.length === 1) return new Promise(() => {})
      return { ok: true }
    },
  }
  const rig = makeRig({ acfg: { muteProbeUrl: server.url }, deps })
  try {
    emitTurn(rig.auto, '这轮被打断就安静结束，不补读。', 1)
    await waitFor(() => plays.length === 1 && rig.log().includes('播放开始'), 2000, rig.log())
    probeMuted = true
    await waitFor(() => rig.log().includes('打断当前播放（按住语音输入）'), 2000, rig.log())
    assert.equal(plays.length, 1)
    probeMuted = false
    await sleep(350)
    assert.equal(plays.length, 1)
    assert.equal(spoken.length, 1)
    assert.match(rig.log(), /松开语音输入，恢复自动朗读（不补读）/)
    assert.doesNotMatch(rig.log(), /恢复被静音中断的朗读|暂存被静音中断/)
  } finally {
    rig.cleanup()
    await server.close()
  }
})

test('引擎单实例锁：活进程持锁时拒绝，死进程或过期锁可接管并释放', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'autospeak-lock-'))
  const lockFile = path.join(dir, 'gpt-sovits.lock')
  try {
    const first = tryAcquireEngineLock(lockFile, process.pid)
    assert.equal(first.acquired, true)
    assert.equal(readEngineLock(lockFile).pid, process.pid)
    assert.equal(isProcessAlive(process.pid), true)

    const second = tryAcquireEngineLock(lockFile, 999999)
    assert.equal(second.acquired, false)
    assert.equal(second.owner, process.pid)

    writeEngineLock(lockFile, 999999)
    assert.equal(isProcessAlive(999999), false)
    const third = tryAcquireEngineLock(lockFile, process.pid)
    assert.equal(third.acquired, true)
    releaseEngineLock(lockFile, 999999)
    assert.equal(fs.existsSync(lockFile), true)
    releaseEngineLock(lockFile, process.pid)
    assert.equal(fs.existsSync(lockFile), false)

    fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, startedAt: Date.now() - 11 * 60 * 1000 }))
    const fourth = tryAcquireEngineLock(lockFile, 123456)
    assert.equal(fourth.acquired, true)
    assert.equal(readEngineLock(lockFile).pid, 123456)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
