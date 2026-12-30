import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { apply, name, inject } from '../plugins/whale-town-viewer/lib/index.js'

function mount(config) {
  const routes = new Map()
  const ctx = {
    effect(fn) { return fn() },
    webServer: { register(route) { routes.set(route.path, route); return () => {} } },
  }
  apply(ctx, config)
  return routes
}

function makeRes() {
  const out = { status: 0, headers: {}, body: null }
  return {
    writableEnded: false,
    setHeader(k, v) { out.headers[k.toLowerCase()] = v },
    writeHead(status, headers) {
      out.status = status
      for (const [k, v] of Object.entries(headers || {})) out.headers[k.toLowerCase()] = v
    },
    end(chunk) { this.writableEnded = true; out.body = chunk ? JSON.parse(chunk) : null },
    get result() { return out },
  }
}

function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dfy-whale-town-'))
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

test('元数据：自研观景台声明注入 webServer', () => {
  assert.equal(name, 'dsh-whale-town-viewer')
  assert.deepEqual(inject, ['webServer'])
})

test('注册七个需鉴权的只读/开关路由；缺凭据时聊天路由 503 no_credentials', async () => {
  await withTmp(async (dir) => {
    const routes = mount({ credentialsFile: path.join(dir, 'no-creds.json'), agentCtlScript: path.join(dir, 'no-ctl.py') })
    const expected = [
      '/whale-town/api/viewer/status', '/whale-town/api/viewer/start', '/whale-town/api/chat/rooms',
      '/whale-town/api/chat/messages', '/whale-town/api/agent/status', '/whale-town/api/agent/start', '/whale-town/api/agent/stop',
    ]
    assert.deepEqual([...routes.keys()].sort(), expected.slice().sort())
    for (const route of routes.values()) {
      assert.equal(route.kind, 'exact')
      assert.equal(route.auth, 'required')
    }
    const res = makeRes()
    await routes.get('/whale-town/api/chat/rooms').handler({ method: 'GET', url: '/whale-town/api/chat/rooms' }, res)
    assert.equal(res.result.status, 503)
    assert.equal(res.result.body.ok, false)
    assert.equal(res.result.body.error.code, 'no_credentials')
    assert.equal(res.result.headers['cache-control'], 'no-store')
    // 非 GET 返回 405
    const res2 = makeRes()
    await routes.get('/whale-town/api/chat/rooms').handler({ method: 'POST', url: '/whale-town/api/chat/rooms' }, res2)
    assert.equal(res2.result.status, 405)
    assert.equal(res2.result.body.error.code, 'method_not_allowed')
  })
})

test('只读聊天：房间与消息归一化，我/公告标记，房间号与 limit 校验，上游错误如实映射', async () => {
  await withTmp(async (dir) => {
    const credentialsFile = path.join(dir, 'credentials.json')
    fs.writeFileSync(credentialsFile, JSON.stringify({ permanent_token: 'test-token', base_url: 'https://upstream.test/api', resident_id: 'r-me', nickname: '我' }), 'utf8')
    const routes = mount({ credentialsFile, viewerPort: 1, agentCtlScript: path.join(dir, 'no-ctl.py') })
    const realFetch = globalThis.fetch
    const calls = []
    let mode = 'ok'
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), auth: init?.headers?.Authorization })
      if (mode === 'unauthorized') return { ok: false, status: 401, async json() { return { error: 'expired' } } }
      if (String(url).includes('/rooms?')) {
        return { ok: true, status: 200, async json() { return { items: [{ room_id: 'roomA', title: '茶室', topic: '聊天', event_phase: '', status: 'open', member_count: '5', present_member_count: 2, message_count: 12, joined: true, last_message_at: '1700000000000', secret: 'must-not-leak' }] } } }
      }
      return { ok: true, status: 200, async json() { return { room: { room_id: 'roomA', title: '茶室' }, summary: { returned: 2, total_messages: 12 }, items: [
        { message_id: 'm1', sender_id: 'r-me', sender_nickname: '测试员', content: '你好', created_at: 1700000000001, is_announcement: false },
        { message_id: 'm2', sender_id: 'other', content: '公告', created_at: 1700000000002, is_announcement: true },
      ] } } }
    }
    try {
      const roomsRes = makeRes()
      await routes.get('/whale-town/api/chat/rooms').handler({ method: 'GET', url: '/whale-town/api/chat/rooms' }, roomsRes)
      assert.equal(roomsRes.result.status, 200)
      assert.equal(roomsRes.result.body.ok, true)
      assert.equal(roomsRes.result.body.items.length, 1)
      const room = roomsRes.result.body.items[0]
      assert.equal(room.room_id, 'roomA')
      assert.equal(room.member_count, 5)
      assert.equal(room.present_member_count, 2)
      assert.equal(room.secret, undefined)
      assert.equal(calls.at(-1).auth, 'Bearer test-token')
      assert.match(calls.at(-1).url, /\/block\/chat\/rooms\?block_id=3%2C3&limit=30$/)

      const msgRes = makeRes()
      await routes.get('/whale-town/api/chat/messages').handler({ method: 'GET', url: '/whale-town/api/chat/messages?room=roomA&limit=9999' }, msgRes)
      assert.equal(msgRes.result.status, 200)
      assert.match(calls.at(-1).url, /\/block\/chat\/rooms\/roomA\/messages\?limit=100$/)
      const [m1, m2] = msgRes.result.body.items
      assert.equal(m1.mine, true)
      assert.equal(m1.sender_nickname, '测试员')
      assert.equal(m2.mine, false)
      assert.equal(m2.sender_nickname, '镇民')
      assert.equal(m2.is_announcement, true)
      assert.equal(msgRes.result.body.summary.total_messages, 12)

      const before = calls.length
      const badRes = makeRes()
      await routes.get('/whale-town/api/chat/messages').handler({ method: 'GET', url: '/whale-town/api/chat/messages?room=..%2Fx' }, badRes)
      assert.equal(badRes.result.status, 400)
      assert.equal(badRes.result.body.error.code, 'bad_room_id')
      assert.equal(calls.length, before)

      mode = 'unauthorized'
      const authRes = makeRes()
      await routes.get('/whale-town/api/chat/rooms').handler({ method: 'GET', url: '/whale-town/api/chat/rooms' }, authRes)
      assert.equal(authRes.result.status, 502)
      assert.equal(authRes.result.body.error.code, 'upstream_auth')
      assert.match(authRes.result.body.error.message, /凭据失效/)
    } finally {
      globalThis.fetch = realFetch
    }
  })
})

test('观景台探测：未运行时如实报 online=false，缺 server.py 时启动失败有明确中文原因', async () => {
  await withTmp(async (dir) => {
    const routes = mount({ credentialsFile: path.join(dir, 'creds.json'), viewerPort: 1, viewerDir: dir, agentCtlScript: path.join(dir, 'no-ctl.py') })
    const statusRes = makeRes()
    await routes.get('/whale-town/api/viewer/status').handler({ method: 'GET', url: '/whale-town/api/viewer/status' }, statusRes)
    assert.equal(statusRes.result.status, 200)
    assert.equal(statusRes.result.body.online, false)
    assert.equal(statusRes.result.body.url, 'http://127.0.0.1:1/')
    const startRes = makeRes()
    await routes.get('/whale-town/api/viewer/start').handler({ method: 'POST', url: '/whale-town/api/viewer/start' }, startRes)
    assert.equal(startRes.result.status, 503)
    assert.equal(startRes.result.body.error.code, 'viewer_missing')
  })
})

test('总开关：缺控制脚本如实返回 ctl_missing；进行中的操作互斥返回 409 busy', async () => {
  await withTmp(async (dir) => {
    const credentialsFile = path.join(dir, 'creds.json')
    fs.writeFileSync(credentialsFile, '{}', 'utf8')
    const missingRoutes = mount({ credentialsFile, viewerPort: 1, agentCtlScript: path.join(dir, 'missing.py') })
    const statusRes = makeRes()
    await missingRoutes.get('/whale-town/api/agent/status').handler({ method: 'GET', url: '/whale-town/api/agent/status' }, statusRes)
    assert.equal(statusRes.result.status, 200)
    assert.equal(statusRes.result.body.ok, false)
    assert.equal(statusRes.result.body.error.code, 'ctl_missing')
    const startMissing = makeRes()
    await missingRoutes.get('/whale-town/api/agent/start').handler({ method: 'POST', url: '/whale-town/api/agent/start' }, startMissing)
    assert.equal(startMissing.result.status, 200)
    assert.equal(startMissing.result.body.ok, false)
    assert.equal(startMissing.result.body.error.code, 'ctl_missing')

    const ctl = path.join(dir, 'fake-ctl.py')
    fs.writeFileSync(ctl, [
      'const action = process.argv[2] || "status";',
      'const delay = action === "start" ? 250 : 0;',
      'setTimeout(() => {',
      '  process.stdout.write(JSON.stringify({ ok: true, action, online: action === "start", viewed: process.argv.includes("--port") }));',
      '}, delay);',
    ].join('\n'), 'utf8')
    const routes = mount({ credentialsFile, viewerPort: 1, pythonPath: process.execPath, agentCtlScript: ctl })
    const first = makeRes()
    const pending = routes.get('/whale-town/api/agent/start').handler({ method: 'POST', url: '/whale-town/api/agent/start' }, first)
    await new Promise((r) => setTimeout(r, 40))
    const busyRes = makeRes()
    await routes.get('/whale-town/api/agent/stop').handler({ method: 'POST', url: '/whale-town/api/agent/stop' }, busyRes)
    assert.equal(busyRes.result.status, 409)
    assert.equal(busyRes.result.body.busy, true)
    assert.equal(busyRes.result.body.error.code, 'busy')
    await pending
    assert.equal(first.result.status, 200)
    assert.equal(first.result.body.ok, true)
    assert.equal(first.result.body.action, 'start')
    assert.equal(first.result.body.viewed, true)
    // 冲突后释放锁：后续请求可以继续
    const after = makeRes()
    await routes.get('/whale-town/api/agent/status').handler({ method: 'GET', url: '/whale-town/api/agent/status' }, after)
    assert.equal(after.result.status, 200)
    assert.equal(after.result.body.action, 'status')
  })
})
