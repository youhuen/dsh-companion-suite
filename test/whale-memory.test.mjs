import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../plugins/whale-memory/index.js'

const FAKE_RUNTIME = `// 测试桩：模拟外部 little-whale-memory 的 memory.py CLI（仅测试用，不是上游源码）
const args = process.argv.slice(2)
const sub = args.find((a) => ['render', 'recall', 'remember', 'diary', 'stats'].includes(a)) || ''
if (sub === 'render') {
  process.stdout.write('【你想到的旧事】\\n- 旧事一：别把蒸馏水当矿泉水')
} else if (sub === 'recall') {
  process.stdout.write(JSON.stringify([{ text: '旧事一：别把蒸馏水当矿泉水', raw: '原文细节：那一年把蒸馏水当矿泉水喝下去的完整故事' }, { text: '旧事二：周五要早睡' }]))
} else if (sub === 'remember') {
  process.stdout.write('已记住这一条（测试桩）')
} else if (sub === 'diary') {
  process.stdout.write('日记已追加（测试桩）')
} else if (sub === 'stats') {
  process.stdout.write(JSON.stringify({ total: 2, core: 0, active: 2 }))
} else {
  process.stderr.write('unknown subcommand')
  process.exitCode = 2
}
`

function makeCtx() {
  const tools = new Map()
  const handlers = new Map()
  const sections = []
  const ctx = {
    effect(fn) { return fn() },
    on(event, fn, options) {
      if (!handlers.has(event)) handlers.set(event, [])
      handlers.get(event).push({ fn, options })
      return () => {}
    },
    tools: { register(tool) { tools.set(tool.name, tool); return () => {} } },
    systemPrompt: { section(s) { sections.push(s); return () => {} } },
  }
  return { ctx, tools, handlers, sections }
}

function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dfy-whale-memory-'))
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

test('元数据：声明注入 tools/systemPrompt，未安装时仍可加载并注册四个工具', () => {
  assert.equal(name, 'dsh-whale-memory')
  assert.deepEqual(inject, ['tools', 'systemPrompt'])
  withTmp((dir) => {
    const { ctx, tools, handlers, sections } = makeCtx()
    apply(ctx, { frameworkDir: path.join(dir, 'not-installed'), pythonExe: process.execPath })
    assert.deepEqual([...tools.keys()].sort(), ['whale_memory_diary', 'whale_memory_recall', 'whale_memory_remember', 'whale_memory_status'])
    assert.equal(handlers.get('agent/pre-step')?.length, 1)
    assert.equal(sections.length, 1)
    assert.equal(sections[0].text(), '')
  })
})

test('未安装时四个工具返回统一中文未就绪说明，不抛错；pre-step 原样放行', async () => {
  await withTmp(async (dir) => {
    const { ctx, tools, handlers } = makeCtx()
    apply(ctx, { frameworkDir: path.join(dir, 'missing'), pythonExe: process.execPath })
    for (const [tool, args] of [
      ['whale_memory_recall', { query: '旧事' }],
      ['whale_memory_remember', { text: '一件旧事' }],
      ['whale_memory_diary', { content: '今天的日记' }],
      ['whale_memory_status', {}],
    ]) {
      const out = await tools.get(tool).execute(args)
      assert.match(out.text, /小鲸鱼记忆未就绪/)
      assert.match(out.text, /little-whale-memory/)
    }
    const handler = handlers.get('agent/pre-step')[0].fn
    const decision = { kind: 'messages', messages: [] }
    const same = await handler({ step: 1, messages: [{ role: 'user', content: [{ type: 'text', text: '你好' }] }] }, async () => decision)
    assert.equal(same, decision)
  })
})

test('安装上游 CLI 后：命中时追加一条 source.kind=memory 的召回消息，重复不追加', async () => {
  await withTmp(async (dir) => {
    const frameworkDir = path.join(dir, 'runtime')
    fs.mkdirSync(path.join(frameworkDir, 'scripts'), { recursive: true })
    fs.writeFileSync(path.join(frameworkDir, 'scripts', 'memory.py'), FAKE_RUNTIME, 'utf8')
    const { ctx, tools, handlers, sections } = makeCtx()
    apply(ctx, { frameworkDir, pythonExe: process.execPath, timeZone: 'Asia/Shanghai' })
    assert.match(sections[0].text(), /whale_memory_remember/)
    const handler = handlers.get('agent/pre-step')[0].fn
    const decision = { kind: 'messages', messages: [] }
    const input = { step: 1, messages: [{ role: 'user', content: [{ type: 'text', text: '你还记得旧事吗' }] }] }
    const out = await handler(input, async () => decision)
    assert.equal(out.messages.length, 1)
    const injected = out.messages[0]
    assert.equal(injected.role, 'user')
    assert.equal(injected.source.kind, 'memory')
    assert.equal(injected.source.form, 'recall')
    assert.match(injected.content[0].text, /^【你想到的旧事】/)
    assert.match(injected.content[0].text, /蒸馏水/)
    // 第 2 步不注入
    const step2 = await handler({ ...input, step: 2 }, async () => decision)
    assert.equal(step2, decision)
    // 已含同块时不重复追加（热重载保护）
    const dup = await handler(input, async () => ({ kind: 'messages', messages: [...decision.messages, injected] }))
    assert.equal(dup.messages.filter((m) => m.source?.kind === 'memory').length, 1)
    // 状态统计可读
    const status = JSON.parse((await tools.get('whale_memory_status').execute({})).text)
    assert.equal(status.runtime.injections, 1)
  })
})

test('安装上游 CLI 后：recall/remember/diary 走真实命令并受每日上限约束', async () => {
  await withTmp(async (dir) => {
    const frameworkDir = path.join(dir, 'runtime')
    fs.mkdirSync(path.join(frameworkDir, 'scripts'), { recursive: true })
    fs.mkdirSync(path.join(frameworkDir, 'data'), { recursive: true })
    fs.writeFileSync(path.join(frameworkDir, 'scripts', 'memory.py'), FAKE_RUNTIME, 'utf8')
    const { ctx, tools } = makeCtx()
    apply(ctx, { frameworkDir, pythonExe: process.execPath, maxRememberPerDay: 1, maxDiaryPerDay: 1 })
    const recall = await tools.get('whale_memory_recall').execute({ query: '蒸馏水', top: 2 })
    assert.match(recall.text, /旧事一/)
    assert.match(recall.text, /原文细节/)
    assert.match(recall.text, /2\. 旧事二/)
    assert.match((await tools.get('whale_memory_recall').execute({ query: '' })).text, /没有搜索词/)
    assert.match((await tools.get('whale_memory_remember').execute({ text: '记住这个约定', level: 'important', tags: ['约定'], source: 'owner' })).text, /已记住/)
    assert.match((await tools.get('whale_memory_remember').execute({ text: '第二条' })).text, /今天已写满 1 条/)
    assert.match((await tools.get('whale_memory_remember').execute({ text: '' })).text, /没写内容|今天已写满/)
    assert.match((await tools.get('whale_memory_diary').execute({ content: '今天挺开心', mood: '开心' })).text, /今日第 1\/1 条/)
    assert.match((await tools.get('whale_memory_diary').execute({ content: '再写一条' })).text, /今天已写满 1 条/)
    assert.equal(fs.existsSync(path.join(frameworkDir, 'data', 'diaries.jsonl')), true)
  })
})

test('enabled=false 或 prompt=false 的边界行为', () => {
  withTmp((dir) => {
    const { ctx, sections } = makeCtx()
    apply(ctx, { enabled: false, prompt: false, frameworkDir: path.join(dir, 'x'), pythonExe: process.execPath })
    assert.equal(sections.length, 0)
  })
})
