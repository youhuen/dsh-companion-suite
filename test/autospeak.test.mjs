import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createAutoSpeak, extractPetSaySpeech, splitForSpeech } from '../plugins/dfy-voice/autospeak.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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
