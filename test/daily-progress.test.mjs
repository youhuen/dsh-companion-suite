import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../plugins/daily-progress/index.js'

function mount(rawConfig) {
  const sections = []
  const disposers = []
  const ctx = {
    effect(fn) { const d = fn(); if (typeof d === 'function') disposers.push(d); return d },
    systemPrompt: { section(section) { sections.push(section); return () => {} } },
  }
  apply(ctx, rawConfig)
  return { sections, dispose: () => { for (const d of disposers.reverse()) d() } }
}

function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dfy-daily-progress-'))
  try { return fn(dir) } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

test('元数据：自研插件声明注入 systemPrompt', () => {
  assert.equal(name, 'dsh-daily-progress')
  assert.deepEqual(inject, ['systemPrompt'])
})

test('未配置工作区或进度卡时不注入任何内容', () => {
  withTmp((dir) => {
    const card = path.join(dir, 'card.md')
    fs.writeFileSync(card, '不应被读到', 'utf8')
    const empty = mount({})
    const cardOnly = mount({ cardPath: card })
    const wsOnly = mount({ targetWorkspace: dir })
    const assembly = { agent: { session: { header: { cwd: dir } } } }
    for (const m of [empty, cardOnly, wsOnly]) {
      assert.equal(m.sections.length, 1)
      assert.equal(m.sections[0].name, 'daily-progress:card')
      assert.equal(m.sections[0].interpolate, false)
      assert.equal(m.sections[0].text(assembly), '')
    }
  })
})

test('只对目标工作区注入：命中返回卡片内容，非目标工作区不注入', () => {
  withTmp((dir) => {
    const target = path.join(dir, 'chat-workspace')
    fs.mkdirSync(target)
    const card = path.join(dir, 'progress.md')
    fs.writeFileSync(card, '# 进度\n正在做套件 0.2.0', 'utf8')
    const m = mount({ targetWorkspace: target, cardPath: card })
    const section = m.sections[0]
    const hit = section.text({ agent: { session: { header: { cwd: target } } } })
    assert.match(hit, /【共享进度卡】/)
    assert.match(hit, /正在做套件 0\.2\.0/)
    assert.match(hit, /只读/)
    // Windows 路径大小写不敏感
    const cased = process.platform === 'win32' ? target.toUpperCase() : target
    assert.match(section.text({ agent: { session: { header: { cwd: cased } } } }), /正在做套件 0\.2\.0/)
    assert.equal(section.text({ agent: { session: { header: { cwd: path.join(dir, 'work') } } } }), '')
    assert.equal(section.text({ agent: { session: { header: { cwd: '' } } } }), '')
    assert.equal(section.text({}), '')
    // 只读现读：更新卡片后下一轮立即看到新内容
    fs.writeFileSync(card, '已经到验收阶段', 'utf8')
    assert.match(section.text({ agent: { session: { header: { cwd: target } } } }), /已经到验收阶段/)
  })
})

test('超长卡片按 maxChars 截断并提示；空文件不注入；状态文件如实记录', () => {
  withTmp((dir) => {
    const target = path.join(dir, 'ws')
    fs.mkdirSync(target)
    const card = path.join(dir, 'progress.md')
    const statusFile = path.join(dir, 'state', 'status.json')
    fs.writeFileSync(card, '进'.repeat(900), 'utf8')
    const m = mount({ targetWorkspace: target, cardPath: card, maxChars: 200, statusFile, order: 950 })
    const section = m.sections[0]
    assert.equal(section.order, 950)
    const out = section.text({ agent: { session: { header: { cwd: target } } } })
    assert.match(out, /已截断/)
    assert.match(out, /本次取卡开头前 200 字/)
    assert.ok(out.includes('进'.repeat(200)))
    assert.ok(!out.includes('进'.repeat(201)))
    const state = JSON.parse(fs.readFileSync(statusFile, 'utf8'))
    assert.equal(state.plugin, 'dsh-daily-progress')
    assert.equal(state.hits, 1)
    assert.equal(state.renders, 1)
    assert.equal(state.lastError, '')
    // 缺失卡片：不抛错、不注入，记录错误
    fs.rmSync(card)
    assert.equal(section.text({ agent: { session: { header: { cwd: target } } } }), '')
    assert.match(JSON.parse(fs.readFileSync(statusFile, 'utf8')).lastError, /missing or empty/)
    // 空卡片：不注入
    fs.writeFileSync(card, '   \r\n  ', 'utf8')
    assert.equal(section.text({ agent: { session: { header: { cwd: target } } } }), '')
    // 非目标工作区计入 misses
    const before = JSON.parse(fs.readFileSync(statusFile, 'utf8')).misses
    section.text({ agent: { session: { header: { cwd: dir } } } })
    assert.equal(JSON.parse(fs.readFileSync(statusFile, 'utf8')).misses, before + 1)
  })
})

test('有 dsh:digest 标记时只注入摘要区，完整归档不进入上下文', () => {
  withTmp((dir) => {
    const target = path.join(dir, 'ws')
    fs.mkdirSync(target)
    const card = path.join(dir, 'progress.md')
    const statusFile = path.join(dir, 'state', 'status.json')
    fs.writeFileSync(card, [
      '# 卡片',
      '<!-- dsh:digest:start -->',
      '## 当前摘要',
      '- 正在修陪听稳定判定',
      '<!-- dsh:digest:end -->',
      '',
      '## 详细归档',
      'ARCHIVE_ONLY_' + '旧'.repeat(900),
    ].join('\n'), 'utf8')
    const m = mount({ targetWorkspace: target, cardPath: card, maxChars: 200, statusFile, order: 950 })
    const out = m.sections[0].text({ agent: { session: { header: { cwd: target } } } })
    assert.match(out, /正在修陪听稳定判定/)
    assert.ok(!out.includes('ARCHIVE_ONLY_'))
    assert.ok(!out.includes('旧'.repeat(50)))
    assert.match(out, /【共享进度卡】/)
    const state = JSON.parse(fs.readFileSync(statusFile, 'utf8'))
    assert.equal(state.lastUsedDigest, true)
    assert.ok(state.lastSourceChars > 900)
    assert.ok(state.lastDigestChars > 0 && state.lastDigestChars < 200)
    assert.ok(state.lastChars < 500)
  })
})

test('总开关 enabled=false 时不注入', () => {
  withTmp((dir) => {
    const card = path.join(dir, 'card.md')
    fs.writeFileSync(card, '内容', 'utf8')
    const m = mount({ enabled: false, targetWorkspace: dir, cardPath: card })
    assert.equal(m.sections[0].text({ agent: { session: { header: { cwd: dir } } } }), '')
  })
})
