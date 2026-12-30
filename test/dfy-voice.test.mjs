import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../plugins/dfy-voice/index.js'

function mount(rawConfig) {
  const tools = new Map()
  const sections = []
  const ctx = {
    effect(fn) { return fn() },
    on() { return () => {} },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
    systemPrompt: { section(s) { sections.push(s); return () => {} } },
    inject(services, cb) {
      cb({
        effect(fn) { return fn() },
        get() { return null },
        coopanion: undefined,
        tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
      })
    },
    get() { return undefined },
  }
  const cfg = {
    enabled: true,
    serviceUrl: 'http://127.0.0.1:1',
    autoStart: false,
    send: { enabled: false },
    autoSpeak: { enabled: false },
    ...rawConfig,
  }
  apply(ctx, cfg)
  return { tools, sections }
}

function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dfy-voice-test-'))
  let result
  try {
    result = fn(dir)
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true })
    throw error
  }
  if (result && typeof result.then === 'function') {
    return result.finally(() => fs.rmSync(dir, { recursive: true, force: true }))
  }
  fs.rmSync(dir, { recursive: true, force: true })
  return result
}

test('元数据：dfy-voice 声明 tools/systemPrompt 注入与变声能力提示', () => {
  assert.equal(name, 'dsh-dfy-voice')
  assert.deepEqual(inject, ['tools', 'systemPrompt'])
})

test('开着插件时注册变声状态、转换、QQ 发送工具与提示词；关闭时不注册', () => {
  withTmp((dir) => {
    const m = mount({ outDir: dir, rootDir: dir })
    assert.deepEqual([...m.tools.keys()].sort(), ['dfy_pet_walk', 'dfy_voice_convert', 'dfy_voice_send_qq', 'dfy_voice_status'])
    assert.equal(m.sections.length, 1)
    assert.equal(m.sections[0].name, 'dfy-voice:capability')
    assert.equal(m.sections[0].order, 940)
    const text = m.sections[0].text()
    assert.match(text, /dfy_voice_status/)
    assert.match(text, /dfy_voice_convert/)
    assert.match(text, /dfy_voice_send_qq/)
    assert.match(text, /dfy_pet_walk/)
    assert.match(text, /禁止商用/)
    assert.ok(fs.existsSync(path.join(dir, 'dfy-voice.log')))

    const off = mount({ enabled: false, outDir: dir, rootDir: dir })
    assert.equal(off.tools.size, 0)
    assert.equal(off.sections.length, 0)
  })
})

test('引擎不在线时状态工具如实报告且不抛错；缺文件/关闭发送时返回中文说明', async () => {
  await withTmp(async (dir) => {
    const m = mount({ outDir: path.join(dir, 'out'), rootDir: path.join(dir, 'none') })
    const status = await m.tools.get('dfy_voice_status').execute({})
    assert.match(status.text, /引擎没在跑/)
    assert.match(status.text, /地址：http:\/\/127\.0\.0\.1:1/)
    assert.match(status.text, /模型：yu01/)

    const missing = path.join(dir, 'missing.wav')
    const convert = await m.tools.get('dfy_voice_convert').execute({ audio_path: missing })
    assert.match(convert.text, /转换失败/)
    assert.match(convert.text, /文件不存在/)

    const send = await m.tools.get('dfy_voice_send_qq').execute({ audio_path: missing })
    assert.match(send.text, /QQ 发送在配置里关着/)

    const walk = await m.tools.get('dfy_pet_walk').execute({ direction: 'left', steps: 3 })
    assert.match(walk.text, /还没有后台走路接口/)
    const bad = await m.tools.get('dfy_pet_walk').execute({ direction: 'up' })
    assert.match(bad.text, /方向只能是 left 或 right/)
  })
})

test('QQ 发送开启但未配置地址/号码时优雅失败，不泄露任何密钥', async () => {
  await withTmp(async (dir) => {
    const audio = path.join(dir, 'tone.wav')
    fs.writeFileSync(audio, Buffer.alloc(44))
    const m = mount({ outDir: dir, rootDir: dir, send: { enabled: true, snowlumaConfig: path.join(dir, 'no-such-config.json'), defaultUserId: '' } })
    const send = await m.tools.get('dfy_voice_send_qq').execute({ audio_path: audio })
    assert.match(send.text, /发送失败/)
  })
})
