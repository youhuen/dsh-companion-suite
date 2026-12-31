// 对话气泡面板（自有 dsh-dialogue-viewer 并入版）：在离线 VM 里加载真实浏览器 bundle，
// 只暴露内部函数做回归测试；不启动浏览器、不连接任何 DSH 实例或网络。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const clientPath = path.join(here, '..', 'plugins', 'dialogue', 'lib', 'client.js')
const source = fs.readFileSync(clientPath, 'utf8')

function loadPlugin({ initialStorage = {}, listSnap = {}, wsSnap = {}, retainImpl, createImpl } = {}) {
  const storage = new Map(Object.entries(initialStorage))
  const fetchCalls = []
  const win = {
    __ModuleLoader__: { load(def) { win.__def = def } },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => { storage.set(k, String(v)) },
      removeItem: (k) => { storage.delete(k) },
    },
    addEventListener() {}, removeEventListener() {},
  }
  const fakeReact = {
    createElement: (...args) => args,
    useCallback: (fn) => fn,
    useEffect() {},
    useLayoutEffect() {},
    useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
    useState: (v) => [v, () => {}],
    useSyncExternalStore: () => null,
    Fragment: 'Fragment',
  }
  const sandbox = {
    window: win,
    document: { addEventListener() {}, removeEventListener() {}, hidden: false, createElement: () => ({}) },
    console: { log() {}, warn() {}, error() {} },
    setTimeout, clearTimeout, setInterval, clearInterval,
    fetch: async (url, opts = {}) => {
      fetchCalls.push({ url: String(url), opts })
      return { ok: true, json: async () => ({ sessionId: '' }) }
    },
  }
  // 只在测试注入时把 apply 闭包内部函数挂到测试 hook；其余运行时代码逐字不变。
  // 生产 bundle 没有 __suiteTestHook 时完全不执行这段。
  const anchor = '\t\t\t}, NAME + ": panel registration");\n\t\t}\n\t\t//#endregion\n\n\t\tmodule.exports = { apply, inject, name: NAME };'
  const injected = source.replace(
    anchor,
    '\t\t\t}, NAME + ": panel registration");\n\t\t\tif (typeof window.__suiteTestHook === "function") window.__suiteTestHook({ getChat, setChat, isSessionMissing, recoverChatBinding, resolveChatTarget, collectChatCandidates, isChatSessionAlive, getPetBase, getWorkspacePref, ensureChatBinding, scheduleChatBindingCheck, startChat });\n\t\t}\n\t\t//#endregion\n\n\t\tmodule.exports = { apply, inject, name: NAME };',
  )
  assert.notEqual(injected, source, '测试注入点必须存在于 client.js')
  let captured = null
  // 生产 bundle 在 apply 末尾调用 window.__suiteTestHook(内部对象)；这里只记录它。
  Object.defineProperty(win, '__suiteTestHook', { configurable: true, get: () => (fn) => { captured = fn } })
  vm.runInNewContext(injected, sandbox, { filename: 'plugins/dialogue/lib/client.js' })
  const mod = win.__def.factory((id) => {
    assert.equal(id, 'react')
    return fakeReact
  })
  return { mod, storage, fetchCalls, win, captured: () => captured }
}

function makeHarness(opts = {}) {
  const state = {
    listSnap: opts.listSnap || {},
    wsSnap: opts.wsSnap || {},
    retainCalls: [],
    released: 0,
    createCalls: [],
  }
  const sessions = {
    list: { getSnapshot: () => state.listSnap, subscribe: () => () => {} },
    retain: (id, options) => {
      state.retainCalls.push({ id, options })
      if (opts.retainImpl) return opts.retainImpl(id, state)
      const session = { id, prompt: async () => ({ ok: true }) }
      return { ready: Promise.resolve({ session }), binding: { session }, release: () => { state.released += 1 } }
    },
    create: async (arg) => {
      state.createCalls.push(arg)
      if (opts.createImpl) return opts.createImpl(arg, state)
      return 's-new'
    },
  }
  const workspaces = { list: { getSnapshot: () => state.wsSnap, subscribe: () => () => {} } }
  const ctx = {
    sessions,
    workspaces,
    layout: { selectPanel() {} },
    remote: { speech: null },
    slots: { inject: (name, fn) => { fn(); return () => {} }, register: () => () => {} },
    effect: (fn) => { fn() },
    get: () => undefined,
  }
  // 既有用例默认显式配置「日常」；未配置回归用例传 noDefaultWorkspacePref: true 走旧默认行为（聊天记录）。
  const initialStorage = opts.noDefaultWorkspacePref
    ? (opts.initialStorage || {})
    : { 'dsh.companion-suite.chatWorkspace': JSON.stringify({ title: '日常' }), ...(opts.initialStorage || {}) }
  const loaded = loadPlugin({ ...opts, initialStorage })
  loaded.mod.apply(ctx)
  loaded.mod.__test = loaded.captured()
  assert.ok(loaded.mod.__test && typeof loaded.mod.__test.recoverChatBinding === 'function', '测试 hook 应已捕获闭包内部函数')
  return { ...loaded, state }
}

test('会话失效识别：只把明确的 session/会话不存在错误当作可重绑信号', () => {
  const { state, mod } = makeHarness()
  void state
  const { isSessionMissing } = mod.__test
  for (const s of ['session not found', 'SessionNotFound', 'session/not-found', '会话 123 不存在', '这个会话找不到']) assert.equal(isSessionMissing(s), true, s)
  for (const s of ['', 'network timeout', '消息没有发出去，请稍后再试', '401 unauthorized']) assert.equal(isSessionMissing(s), false, s)
})

test('旧聊天删除后发送失败：recoverChatBinding 重绑到可用会话、更新存储与可选桌宠 pin，并返回新 binding', async () => {
  const h = makeHarness({
    initialStorage: {
      'dsh.companion-suite.chatSessionId': 's-deleted',
      'dsh.companion-suite.petBase': 'http://pet.invalid',
    },
    wsSnap: { items: [{ workspaceId: 'ws-1', title: '日常', path: 'C:\\Workspace\\Daily', sessionIds: ['s-deleted', 's-active', 's-sub'] }], archivedSessionIds: [] },
    listSnap: {
      byId: {
        's-deleted': { id: 's-deleted', deleted: true, origin: 'user', updatedAt: 99 },
        's-active': { id: 's-active', origin: 'user', updatedAt: 10 },
        's-sub': { id: 's-sub', origin: 'subagent', updatedAt: 999 },
      },
    },
  })
  const t = h.mod.__test
  t.setChat({ id: 's-deleted', phase: 'ready', error: null })
  const fresh = await t.recoverChatBinding('s-deleted')
  assert.equal(fresh.id, 's-active', '不能重绑回失败的会话，也不能选 subagent')
  assert.ok(fresh.binding.session, '返回的 binding 必须带可发送的 session')
  assert.equal(typeof fresh.ref.release, 'function')
  assert.equal(t.getChat().id, 's-active')
  assert.equal(t.getChat().phase, 'ready')
  assert.equal(t.getChat().error, null)
  assert.equal(h.storage.get('dsh.companion-suite.chatSessionId'), 's-active')
  assert.ok(h.state.retainCalls.every((c) => c.id !== 's-deleted'), '失效会话不应再被 retain')
  const pin = h.fetchCalls.find((c) => c.url === 'http://pet.invalid/chat-pin')
  assert.ok(pin, '配置了 petBase 时应同步新 pin')
  assert.equal(pin.opts.method, 'POST')
  assert.deepEqual(JSON.parse(pin.opts.body), { sessionId: 's-active' })
  fresh.ref.release()
})

test('重绑时没有可用会话且新建失败：进入 error 状态并给出真实失败原因（不假装已发送/已绑定）', async () => {
  // 没有可用候选时走新建分支；让 create 抛错，验证错误提示透传、不保留旧失效 id。
  const h2 = makeHarness({
    initialStorage: { 'dsh.companion-suite.chatSessionId': 's-deleted' },
    wsSnap: { items: [{ workspaceId: 'ws-1', title: '日常', sessionIds: [] }], archivedSessionIds: [] },
    listSnap: { byId: {} },
    createImpl: () => { throw new Error('没有权限在该工作区新建会话') },
  })
  h2.mod.__test.setChat({ id: 's-deleted', phase: 'ready', error: null })
  await assert.rejects(() => h2.mod.__test.recoverChatBinding('s-deleted'), /没有权限在该工作区新建会话/)
  const chat = h2.mod.__test.getChat()
  assert.equal(chat.phase, 'error')
  assert.equal(chat.id, null)
  assert.match(chat.error, /没有权限在该工作区新建会话/)
})

test('配置的聊天工作区不存在/不可见：明确报错并停在 error，不偷偷绑定到别的工作区', async () => {
  const h = makeHarness({
    initialStorage: {
      'dsh.companion-suite.chatSessionId': 's-old',
      'dsh.companion-suite.chatWorkspace': JSON.stringify({ title: '不存在的聊天区', path: 'C:\\Workspace\\Missing' }),
    },
    wsSnap: { items: [{ workspaceId: 'ws-other', title: '别处', path: 'C:\\Workspace\\Other', sessionIds: ['s-other'] }], archivedSessionIds: [] },
    listSnap: { byId: { 's-other': { id: 's-other', origin: 'user', updatedAt: 5 } } },
  })
  const t = h.mod.__test
  t.setChat({ id: 's-old', phase: 'ready', error: null })
  await assert.rejects(() => t.recoverChatBinding('s-old'), /配置的聊天工作区不存在或不可见/)
  const chat = t.getChat()
  assert.equal(chat.phase, 'error')
  assert.equal(chat.id, null)
  assert.match(chat.error, /配置的聊天工作区不存在或不可见/)
  assert.equal(h.state.retainCalls.length, 0, '不能绑定到配置外的工作区')
  assert.equal(h.state.createCalls.length, 0)
})

test('隐藏/侧边/子代理会话不参与聊天绑定；没有可用会话时支持经当前可用工作区新建', async () => {
  const h = makeHarness({
    wsSnap: { items: [{ workspaceId: 'ws-1', title: '日常', path: 'C:\\Workspace\\Daily', sessionIds: ['s-side', 's-sub', 's-hidden'] }], archivedSessionIds: ['s-hidden'] },
    listSnap: {
      byId: {
        's-side': { id: 's-side', origin: 'side', updatedAt: 50 },
        's-sub': { id: 's-sub', origin: 'subagent', updatedAt: 40 },
        's-hidden': { id: 's-hidden', origin: 'user', updatedAt: 30 },
      },
    },
  })
  const t = h.mod.__test
  assert.deepEqual(Array.from(t.collectChatCandidates('')), [])
  const id = await t.resolveChatTarget('')
  assert.equal(id, 's-new')
  assert.equal(h.state.createCalls.length, 1)
  assert.equal(h.state.createCalls[0].workspaceId, 'ws-1')
})

test('源码回归断言：失败草稿保留、只在新会话成功发送后清空、只对“会话不存在”自动重发一次', () => {
  // 这是浏览器 UI 组件内部逻辑（依赖 React hooks），在无浏览器环境用源码级断言守住关键行为。
  const submit = source.slice(source.indexOf('const submit = useCallback'), source.indexOf('const onKeyDown = useCallback'))
  assert.match(submit, /for \(let attempt = 0; attempt < 2; attempt \+= 1\)/)
  assert.match(submit, /if \(attempt === 0 && isSessionMissing\(message\)\)/)
  assert.match(submit, /fresh = await recoverChatBinding\(failedId\)/)
  assert.match(submit, /activeBinding = fresh\.binding/)
  assert.match(submit, /setNotice\("旧聊天已删除，正在重新绑定到当前聊天…"\)/)
  // 成功分支清空草稿；失败分支只设提示、不 setText("")/setImages([])。
  const successAt = submit.indexOf('if (result && result.ok === true)')
  const clearTextAt = submit.indexOf('setText((cur) => (cur === submittedText ? "" : cur))')
  assert.ok(successAt > 0 && clearTextAt > successAt, '仅成功时清空文本草稿')
  const failureTail = submit.slice(submit.indexOf('if (attempt === 0 && isSessionMissing(message))'))
  assert.doesNotMatch(failureTail, /setText\(|setImages\(/, '重发/失败路径不得清空草稿')
  assert.match(failureTail, /setNotice\("发送失败：" \+ errorText\(e\)\)/)
  assert.match(failureTail, /setNotice\("发送失败：" \+ message\)/)
  // 默认不向任何个人桌宠地址发 pin；只有配置了 petBase 才启用。
  assert.match(source, /function getPetBase\(\) \{\s*try \{\s*const fallback = "http:\/\/127\.0\.0\.1:17897";/)
})

test('回归：未配置 localStorage 时使用聊天记录工作区与桌宠 17897 默认地址，显式配置仍优先', () => {
  const h = makeHarness({ noDefaultWorkspacePref: true })
  const t = h.mod.__test
  assert.deepEqual(JSON.parse(JSON.stringify(t.getWorkspacePref())), { title: '聊天记录', path: '', raw: '' })
  assert.equal(t.getPetBase(), 'http://127.0.0.1:17897')
  const configured = makeHarness({
    noDefaultWorkspacePref: true,
    initialStorage: {
      'dsh.companion-suite.chatWorkspace': JSON.stringify({ title: '我的聊天', path: 'C:\\tmp\\chat' }),
      'dsh.companion-suite.petBase': 'http://pet.invalid/',
    },
  })
  assert.deepEqual(JSON.parse(JSON.stringify(configured.mod.__test.getWorkspacePref())), { title: '我的聊天', path: 'C:\\tmp\\chat', raw: '' })
  assert.equal(configured.mod.__test.getPetBase(), 'http://pet.invalid')
})

test('回归：无会话空状态启动后自动在聊天记录工作区新建会话并写 chat-pin', async () => {
  const h = makeHarness({
    noDefaultWorkspacePref: true,
    wsSnap: {
      items: [
        { workspaceId: 'ws-daily', title: '日常', path: 'C:\\Workspace\\Daily', sessionIds: ['s-daily'] },
        { workspaceId: 'ws-chat', title: '聊天记录', path: 'D:\\Workspace\\Chat', sessionIds: [] },
      ],
      archivedSessionIds: [],
    },
    listSnap: { byId: { 's-daily': { id: 's-daily', origin: 'user', updatedAt: 5 } } },
  })
  await new Promise((r) => setTimeout(r, 350))
  const t = h.mod.__test
  assert.equal(t.getChat().phase, 'ready')
  assert.equal(t.getChat().id, 's-new')
  assert.equal(h.state.createCalls.length, 1)
  assert.equal(h.state.createCalls[0].workspaceId, 'ws-chat', '空会话时只能在聊天记录工作区新建，不能落到第一个工作区')
  assert.equal(h.storage.get('dsh.companion-suite.chatSessionId'), 's-new')
  const pin = h.fetchCalls.find((c) => c.url === 'http://127.0.0.1:17897/chat-pin' && c.opts && c.opts.method === 'POST')
  assert.ok(pin, '默认应把新会话写回桌宠 chat-pin')
  assert.deepEqual(JSON.parse(pin.opts.body), { sessionId: 's-new' })
})

test('回归：聊天记录里已有会话时自动绑定且不重复新建', async () => {
  const h = makeHarness({
    noDefaultWorkspacePref: true,
    wsSnap: {
      items: [
        { workspaceId: 'ws-daily', title: '日常', path: 'C:\\Workspace\\Daily', sessionIds: ['s-daily'] },
        { workspaceId: 'ws-chat', title: '聊天记录', path: 'D:\\Workspace\\Chat', sessionIds: ['s-chat'] },
      ],
      archivedSessionIds: [],
    },
    listSnap: { byId: { 's-daily': { id: 's-daily', origin: 'user', updatedAt: 5 }, 's-chat': { id: 's-chat', origin: 'user', updatedAt: 3 } } },
  })
  await new Promise((r) => setTimeout(r, 350))
  const t = h.mod.__test
  assert.equal(t.getChat().phase, 'ready')
  assert.equal(t.getChat().id, 's-chat')
  assert.equal(h.state.createCalls.length, 0, '已有可用聊天时不得新建')
})
