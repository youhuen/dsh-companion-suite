// /api/cloudmusic-player/listen 路由：离线单测。不启插件、不碰真实网易云、不发任何网络请求。
import test from 'node:test'
import assert from 'node:assert/strict'
import { handleListenRequest } from '../lib/listen-route.mjs'

/** 假 listen：记录 enable/disable 调用次数，状态自己翻转，并故意在 status 里塞多余字段验证会裁掉 */
function fakeListen(initial = { enabled: true, defaultEnabled: true }) {
  const calls = { enable: 0, disable: 0, status: 0 }
  const state = { ...initial, listening: false, runtimeOnly: true, current: { title: '不该泄露' }, pending: [] }
  return {
    calls,
    state,
    enable() {
      calls.enable += 1
      state.enabled = true
      state.listening = false
      return { ...state }
    },
    disable() {
      calls.disable += 1
      state.enabled = false
      state.listening = false
      return { ...state }
    },
    status() {
      calls.status += 1
      return { ...state }
    },
  }
}

/** 与 index.js 里同语义的 jsonResponse 假实现 */
function jsonResponse(payload, status = 200) {
  return { status, payload }
}

function req(method, body) {
  return {
    method,
    text: async () => (body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)),
  }
}

async function call(listen, method, body) {
  const res = await handleListenRequest(req(method, body), { listen, jsonResponse })
  return res
}

test('GET /listen 返回精简载荷：只有 ok/enabled/listening/defaultEnabled', async () => {
  const listen = fakeListen({ enabled: true, defaultEnabled: true })
  listen.state.listening = true
  const res = await call(listen, 'GET')
  assert.equal(res.status, 200)
  assert.deepEqual(res.payload, { ok: true, enabled: true, listening: true, defaultEnabled: true })
  assert.deepEqual(Object.keys(res.payload).sort(), ['defaultEnabled', 'enabled', 'listening', 'ok'])
  assert.equal(listen.calls.status, 1)
  assert.equal(listen.calls.enable, 0)
  assert.equal(listen.calls.disable, 0)
})

test('POST /listen {enabled:false} 调用 disable 并返回关闭状态', async () => {
  const listen = fakeListen({ enabled: true, defaultEnabled: true })
  const res = await call(listen, 'post', { enabled: false })
  assert.equal(res.status, 200)
  assert.deepEqual(res.payload, { ok: true, enabled: false, listening: false, defaultEnabled: true })
  assert.equal(listen.calls.disable, 1)
  assert.equal(listen.calls.enable, 0)
  assert.equal(listen.state.enabled, false)
})

test('POST /listen {enabled:true} 调用 enable 并返回开启状态', async () => {
  const listen = fakeListen({ enabled: false, defaultEnabled: true })
  const res = await call(listen, 'POST', { enabled: true })
  assert.equal(res.status, 200)
  assert.deepEqual(res.payload, { ok: true, enabled: true, listening: false, defaultEnabled: true })
  assert.equal(listen.calls.enable, 1)
  assert.equal(listen.calls.disable, 0)
  assert.equal(listen.state.enabled, true)
})

test('POST 往返：关 → 开 → 关 与假服务状态一致', async () => {
  const listen = fakeListen({ enabled: true, defaultEnabled: true })
  const r1 = await call(listen, 'POST', { enabled: false })
  assert.equal(r1.payload.enabled, false)
  const r2 = await call(listen, 'POST', { enabled: true })
  assert.equal(r2.payload.enabled, true)
  const r3 = await call(listen, 'POST', { enabled: false })
  assert.equal(r3.payload.enabled, false)
  const g = await call(listen, 'GET')
  assert.equal(g.payload.enabled, false)
  assert.equal(listen.calls.disable, 2)
  assert.equal(listen.calls.enable, 1)
})

test('POST 非法 body / 非布尔 enabled → 400 bad-body，且不调用 enable/disable', async () => {
  const badCases = [
    undefined, // 空 body
    '', // 空串
    'not json', // 坏 JSON
    'null',
    '[]',
    '"true"',
    '123',
    {}, // 缺少 enabled
    { enabled: 'true' },
    { enabled: 1 },
    { enabled: 0 },
    { enabled: null },
    { enabled: undefined },
    { enabled: [] },
    { enabled: {} },
    { on: true },
  ]
  let n = 0
  for (const body of badCases) {
    const listen = fakeListen({ enabled: true, defaultEnabled: true })
    const res = await call(listen, 'POST', body)
    const label = `case #${n++} body=${JSON.stringify(body)}`
    assert.equal(res.status, 400, label)
    assert.deepEqual(res.payload, { ok: false, error: 'bad-body' }, label)
    assert.equal(listen.calls.enable, 0, label)
    assert.equal(listen.calls.disable, 0, label)
    assert.equal(listen.state.enabled, true, label)
  }
})

test('POST 带多余字段不影响切换（只看 enabled 布尔）', async () => {
  const listen = fakeListen({ enabled: true, defaultEnabled: true })
  const res = await call(listen, 'POST', { enabled: false, force: true, scope: 'whatever' })
  assert.equal(res.status, 200)
  assert.equal(res.payload.enabled, false)
  assert.equal(listen.calls.disable, 1)
})

test('不支持的方法 → 405 method-not-allowed，不动服务', async () => {
  const listen = fakeListen({ enabled: true, defaultEnabled: true })
  for (const m of ['PUT', 'DELETE', 'PATCH']) {
    const res = await call(listen, m, { enabled: false })
    assert.equal(res.status, 405, m)
    assert.deepEqual(res.payload, { ok: false, error: 'method-not-allowed' }, m)
  }
  assert.equal(listen.calls.enable, 0)
  assert.equal(listen.calls.disable, 0)
  assert.equal(listen.state.enabled, true)
})

test('defaultEnabled:false 的实例，GET 如实反映 defaultEnabled:false', async () => {
  const listen = fakeListen({ enabled: false, defaultEnabled: false })
  const res = await call(listen, 'GET')
  assert.deepEqual(res.payload, { ok: true, enabled: false, listening: false, defaultEnabled: false })
})

test('服务异常向上抛给 guard 处理（路由不吞）', async () => {
  const listen = {
    status() {
      return { enabled: true, defaultEnabled: true, listening: false }
    },
    enable() {
      throw new Error('boom')
    },
    disable() {
      throw new Error('boom')
    },
  }
  await assert.rejects(() => call(listen, 'POST', { enabled: true }), /boom/)
})
