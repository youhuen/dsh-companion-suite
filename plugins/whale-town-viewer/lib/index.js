/**
 * dsh-whale-town-viewer — host half.
 *
 * 三件事：
 *  - 同源代理鲸镇官方聊天接口：token 从 credentials.json 在 Host 侧读取，绝不下发浏览器；
 *    只代理两个白名单 GET（房间列表、房间消息），不做任何发送/加入/退出。
 *  - 探测 127.0.0.1:8799 的观景台是否在线；离线时可用已装好的 runtime + server.py 拉起
 *    （server.py 自带单实例锁与自动跑腿，不会起第二份，也绝不杀已有进程）。
 *  - 观景台顶栏的「小镇上线」总开关：GET /agent/status 只读状态；POST /agent/start 与
 *    POST /agent/stop 只调用本机白名单脚本 wt_agent_ctl.py 的 start / stop，一条龙
 *    （拉起观景台 → 角色上线+自动跑腿；或关自动跑腿 → 等在途动作收尾 → 角色主动休眠）。
 *    不接受任何来自浏览器的命令、参数或令牌；控制令牌只在脚本里读取，不下发浏览器。
 */
import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { homedir } from 'node:os'

export const name = 'dsh-whale-town-viewer'

// Host 半边需要 webServer 来挂载只读桥接路由（DSH 自带该服务）。
export const inject = ['webServer']

const API_PREFIX = '/whale-town/api'
const ROUTE_ROOMS = API_PREFIX + '/chat/rooms'
const ROUTE_MESSAGES = API_PREFIX + '/chat/messages'
const ROUTE_VIEWER_STATUS = API_PREFIX + '/viewer/status'
const ROUTE_VIEWER_START = API_PREFIX + '/viewer/start'
const ROUTE_AGENT_STATUS = API_PREFIX + '/agent/status'
const ROUTE_AGENT_START = API_PREFIX + '/agent/start'
const ROUTE_AGENT_STOP = API_PREFIX + '/agent/stop'

// 鲸镇是可选的本地服务；默认工作区放在用户主目录下，凭据、数据与账号不随包。
const DEFAULT_WORKSPACE = path.join(homedir(), '.dsh', 'whale-town')
const DEFAULT_CTL_SCRIPT = path.join(DEFAULT_WORKSPACE, 'wt_agent_ctl.py')
const DEFAULT_BASE_URL = 'https://whaletown.gerdor.top'
const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const UPSTREAM_TIMEOUT_MS = 15000

class ApiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

function toInt(value, fallback = 0) {
  const n = Number(value)
  return Number.isFinite(n) ? n : fallback
}

function toStr(value) {
  return value === null || value === undefined ? '' : String(value)
}

function resolveConfig(config) {
  const c = config && typeof config === 'object' ? config : {}
  const leaf = path.join(DEFAULT_WORKSPACE, 'wt-ui-src', 'whale-town-ui-main')
  const portCandidate = toInt(c.viewerPort, 8799)
  const viewerPort = portCandidate > 0 && portCandidate < 65536 ? portCandidate : 8799
  const pyCandidates = [
    c.pythonPath,
    path.join(DEFAULT_WORKSPACE, 'runtime', 'python', 'python.exe'),
    'python',
  ].filter((p) => typeof p === 'string' && p.length > 0)
  let pythonPath = pyCandidates[pyCandidates.length - 1]
  for (const p of pyCandidates) {
    try {
      if (fs.existsSync(p)) { pythonPath = p; break }
    } catch { /* ignore */ }
  }
  return {
    viewerPort,
    viewerHost: '127.0.0.1',
    blockId: typeof c.blockId === 'string' && c.blockId.trim() ? c.blockId.trim() : '3,3',
    credentialsFile: typeof c.credentialsFile === 'string' && c.credentialsFile.trim()
      ? c.credentialsFile.trim()
      : path.join(DEFAULT_WORKSPACE, 'credentials.json'),
    viewerDir: typeof c.viewerDir === 'string' && c.viewerDir.trim() ? c.viewerDir.trim() : leaf,
    pythonPath,
    ctlScript: typeof c.agentCtlScript === 'string' && c.agentCtlScript.trim()
      ? c.agentCtlScript.trim()
      : DEFAULT_CTL_SCRIPT,
  }
}

function sendJson(res, status, body) {
  if (res.writableEnded) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

function sendError(res, error) {
  if (error instanceof ApiError) {
    sendJson(res, error.status, { ok: false, error: { code: error.code, message: error.message } })
    return
  }
  console.warn('[dsh-whale-town-viewer] internal error:', error && error.message ? error.message : error)
  sendJson(res, 500, { ok: false, error: { code: 'internal', message: '本地桥接出错了，稍后再试' } })
}

function readCredentials(cfg) {
  let raw
  try {
    raw = fs.readFileSync(cfg.credentialsFile, 'utf8').replace(/^\uFEFF/, '')
  } catch {
    throw new ApiError(503, 'no_credentials', '读不到鲸镇凭据，先确认观景台已在这台电脑上登录过')
  }
  let cred
  try {
    cred = JSON.parse(raw)
  } catch {
    throw new ApiError(503, 'no_credentials', '鲸镇凭据文件读不懂，先确认观景台的登录状态')
  }
  const token = cred && typeof cred.permanent_token === 'string' ? cred.permanent_token.trim() : ''
  if (!token) throw new ApiError(503, 'no_credentials', '鲸镇凭据里没有 token，先确认观景台已登录')
  const base = toStr(cred.base_url).trim().replace(/\/+$/, '') || DEFAULT_BASE_URL
  return { token, base, residentId: toStr(cred.resident_id), nickname: toStr(cred.nickname) }
}

async function upstreamGet(cfg, pathAndQuery) {
  const cred = readCredentials(cfg)
  let resp
  try {
    resp = await fetch(cred.base + pathAndQuery, {
      method: 'GET',
      headers: {
        Authorization: 'Bearer ' + cred.token,
        Accept: 'application/json',
        'User-Agent': 'dsh-whale-town-viewer/0.1',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    })
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new ApiError(504, 'upstream_timeout', '鲸镇接口超时了，稍后再试')
    }
    throw new ApiError(502, 'upstream_unreachable', '连不上鲸镇服务器，稍后再试')
  }
  let body = null
  try {
    body = await resp.json()
  } catch {
    if (resp.ok) throw new ApiError(502, 'upstream_bad_response', '鲸镇接口返回了读不懂的内容')
  }
  if (!resp.ok) {
    const status = resp.status
    if (status === 401 || status === 403) {
      throw new ApiError(502, 'upstream_auth', `鲸镇凭据失效了（HTTP ${status}），需要重新登录鲸镇`)
    }
    if (status === 404) throw new ApiError(404, 'room_not_found', '这个房间不存在或已经关闭了')
    if (status === 429) throw new ApiError(429, 'upstream_busy', '鲸镇接口说慢一点（HTTP 429），稍后再试')
    throw new ApiError(502, 'upstream_error', `鲸镇接口返回 HTTP ${status}`)
  }
  if (!body || typeof body !== 'object') throw new ApiError(502, 'upstream_bad_response', '鲸镇接口返回了读不懂的内容')
  return { body, cred }
}

function normalizeRoom(r) {
  return {
    room_id: toStr(r.room_id),
    title: toStr(r.title),
    topic: toStr(r.topic),
    event_phase: toStr(r.event_phase),
    status: toStr(r.status),
    member_count: toInt(r.member_count),
    present_member_count: toInt(r.present_member_count),
    message_count: toInt(r.message_count),
    joined: !!r.joined,
    last_message_at: toInt(r.last_message_at),
  }
}

function normalizeMessage(m, residentId) {
  const senderId = toStr(m.sender_id)
  return {
    message_id: toStr(m.message_id),
    sender_id: senderId,
    sender_nickname: toStr(m.sender_nickname) || '镇民',
    mine: !!residentId && senderId === residentId,
    is_announcement: !!m.is_announcement,
    content: toStr(m.content),
    created_at: toInt(m.created_at),
  }
}

function probeViewer(cfg, timeoutMs = 1500) {
  return new Promise((resolve) => {
    let settled = false
    const done = (ok) => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    let req
    try {
      req = http.get(
        { host: cfg.viewerHost, port: cfg.viewerPort, path: '/', timeout: timeoutMs },
        (res) => {
          res.resume()
          done(res.statusCode >= 200 && res.statusCode < 500)
        },
      )
    } catch {
      done(false)
      return
    }
    req.on('timeout', () => { req.destroy(); done(false) })
    req.on('error', () => done(false))
  })
}

function runAgentCtl(cfg, action, timeoutMs) {
  return new Promise((resolve) => {
    let done = false
    let stdout = ''
    let stderr = ''
    const finish = (result) => {
      if (done) return
      done = true
      resolve(result)
    }
    const failure = (code, message) => ({
      ok: false,
      action,
      error: { code, message, detail: (stderr || '').slice(0, 300) },
    })
    if (!fs.existsSync(cfg.ctlScript)) {
      finish(failure('ctl_missing', '找不到本机控制脚本 wt_agent_ctl.py'))
      return
    }
    let child
    try {
      child = spawn(cfg.pythonPath, [cfg.ctlScript, action, '--port', String(cfg.viewerPort)], {
        cwd: path.dirname(cfg.ctlScript),
        env: { ...process.env, PYTHONIOENCODING: 'utf-8', WT_CRED_FILE: cfg.credentialsFile },
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish(failure('ctl_spawn_failed', '控制脚本起不来：' + (error && error.message ? error.message : '未知错误')))
      return
    }
    const timer = setTimeout(() => {
      try { child.kill() } catch { /* ignore */ }
      finish(failure('ctl_timeout', '操作等太久了，还没确认完成；稍后刷新状态看看，必要时再点一次开关'))
    }, timeoutMs)
    child.stdout.on('data', (chunk) => { if (stdout.length < 524288) stdout += chunk.toString('utf8') })
    child.stderr.on('data', (chunk) => { if (stderr.length < 16384) stderr += chunk.toString('utf8') })
    child.once('error', (error) => {
      clearTimeout(timer)
      finish(failure('ctl_spawn_failed', '控制脚本起不来：' + (error && error.message ? error.message : '未知错误')))
    })
    child.once('close', () => {
      clearTimeout(timer)
      const text = stdout.trim()
      if (!text) {
        finish(failure('ctl_no_output', '控制脚本没有返回结果：' + (stderr.trim().slice(0, 200) || '无输出')))
        return
      }
      try {
        const parsed = JSON.parse(text)
        if (!parsed || typeof parsed !== 'object') throw new Error('not an object')
        finish(parsed)
      } catch {
        finish(failure('ctl_bad_output', '控制脚本返回了读不懂的内容：' + text.slice(0, 160)))
      }
    })
  })
}

function install(ctx, cfg) {
  const webServer = ctx.webServer
  if (!webServer || typeof webServer.register !== 'function') {
    console.warn('[dsh-whale-town-viewer] webServer service is unavailable; chat bridge disabled')
    return
  }

  let starting = false
  let agentBusy = false
  let agentStatusCache = { at: 0, body: null }
  const viewerUrl = `http://${cfg.viewerHost}:${cfg.viewerPort}/`

  const routeRooms = {
    kind: 'exact',
    path: ROUTE_ROOMS,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 GET' } })
          return
        }
        const q = '/block/chat/rooms?block_id=' + encodeURIComponent(cfg.blockId) + '&limit=30'
        const { body } = await upstreamGet(cfg, q)
        if (!Array.isArray(body.items)) throw new ApiError(502, 'upstream_bad_response', '鲸镇接口返回了读不懂的内容')
        sendJson(res, 200, {
          ok: true,
          blockId: cfg.blockId,
          fetchedAt: Date.now(),
          items: body.items.map(normalizeRoom),
        })
      } catch (error) {
        sendError(res, error)
      }
    },
  }

  const routeMessages = {
    kind: 'exact',
    path: ROUTE_MESSAGES,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 GET' } })
          return
        }
        const url = new URL(req.url || '/', 'http://dsh.local')
        const roomId = url.searchParams.get('room') || ''
        if (!ROOM_ID_RE.test(roomId)) {
          throw new ApiError(400, 'bad_room_id', '房间编号不对')
        }
        const limit = Math.min(100, Math.max(1, toInt(url.searchParams.get('limit'), 50)))
        const q = '/block/chat/rooms/' + encodeURIComponent(roomId) + '/messages?limit=' + limit
        const { body, cred } = await upstreamGet(cfg, q)
        if (!Array.isArray(body.items)) throw new ApiError(502, 'upstream_bad_response', '鲸镇接口返回了读不懂的内容')
        sendJson(res, 200, {
          ok: true,
          fetchedAt: Date.now(),
          room: normalizeRoom(body.room || {}),
          summary: {
            returned: toInt(body.summary?.returned, body.items.length),
            total_messages: toInt(body.summary?.total_messages, body.items.length),
          },
          items: body.items.map((m) => normalizeMessage(m, cred.residentId)),
        })
      } catch (error) {
        sendError(res, error)
      }
    },
  }

  const routeViewerStatus = {
    kind: 'exact',
    path: ROUTE_VIEWER_STATUS,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 GET' } })
          return
        }
        const online = await probeViewer(cfg)
        sendJson(res, 200, { ok: true, online, url: viewerUrl, port: cfg.viewerPort, checkedAt: Date.now() })
      } catch (error) {
        sendError(res, error)
      }
    },
  }

  const routeViewerStart = {
    kind: 'exact',
    path: ROUTE_VIEWER_START,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 POST' } })
          return
        }
        if (await probeViewer(cfg)) {
          sendJson(res, 200, { ok: true, online: true, already: true, url: viewerUrl })
          return
        }
        if (starting) {
          sendJson(res, 202, { ok: true, online: false, starting: true, message: '观景台正在启动，稍等一下' })
          return
        }
        const serverPy = path.join(cfg.viewerDir, 'server.py')
        if (!fs.existsSync(serverPy)) {
          throw new ApiError(503, 'viewer_missing', '找不到观景台的 server.py，先确认鲸镇文件还在原位置')
        }
        starting = true
        try {
          const child = spawn(cfg.pythonPath, ['server.py', '--port', String(cfg.viewerPort)], {
            cwd: cfg.viewerDir,
            env: { ...process.env, PYTHONIOENCODING: 'utf-8', WT_CRED_FILE: cfg.credentialsFile },
            detached: true,
            windowsHide: true,
            stdio: 'ignore',
          })
          let spawnError = null
          child.once('error', (e) => { spawnError = e })
          child.unref()
          let online = false
          for (let i = 0; i < 30; i++) {
            await new Promise((r) => setTimeout(r, 400))
            if (spawnError) {
              throw new ApiError(500, 'viewer_start_failed', '启动观景台失败：' + (spawnError.message || '进程起不来'))
            }
            if (await probeViewer(cfg)) { online = true; break }
          }
          if (!online) {
            sendJson(res, 200, {
              ok: true,
              online: false,
              message: '已发出启动指令，但观景台还没回应，稍后点重试看看',
              url: viewerUrl,
            })
            return
          }
          sendJson(res, 200, { ok: true, online: true, started: true, url: viewerUrl })
        } finally {
          starting = false
        }
      } catch (error) {
        sendError(res, error)
      }
    },
  }

  const routeAgentStatus = {
    kind: 'exact',
    path: ROUTE_AGENT_STATUS,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('Allow', 'GET')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 GET' } })
          return
        }
        const now = Date.now()
        if (!agentBusy && agentStatusCache.body && now - agentStatusCache.at < 2500) {
          sendJson(res, 200, agentStatusCache.body)
          return
        }
        const result = await runAgentCtl(cfg, 'status', 35000)
        if (!agentBusy && result && result.ok === true) {
          agentStatusCache = { at: Date.now(), body: result }
        }
        sendJson(res, 200, result)
      } catch (error) {
        sendError(res, error)
      }
    },
  }

  const makeAgentActionRoute = (routePath, action, timeoutMs) => ({
    kind: 'exact',
    path: routePath,
    auth: 'required',
    handler: async (req, res) => {
      try {
        if (req.method !== 'POST') {
          res.setHeader('Allow', 'POST')
          sendJson(res, 405, { ok: false, error: { code: 'method_not_allowed', message: '只支持 POST' } })
          return
        }
        if (agentBusy) {
          sendJson(res, 409, {
            ok: false,
            busy: true,
            error: { code: 'busy', message: '上一个开关操作还在进行，稍等一下' },
          })
          return
        }
        agentBusy = true
        agentStatusCache = { at: 0, body: null }
        try {
          const result = await runAgentCtl(cfg, action, timeoutMs)
          sendJson(res, 200, result)
        } finally {
          agentBusy = false
          agentStatusCache = { at: 0, body: null }
        }
      } catch (error) {
        sendError(res, error)
      }
    },
  })

  const routeAgentStart = makeAgentActionRoute(ROUTE_AGENT_START, 'start', 280000)
  const routeAgentStop = makeAgentActionRoute(ROUTE_AGENT_STOP, 'stop', 420000)

  for (const route of [routeRooms, routeMessages, routeViewerStatus, routeViewerStart, routeAgentStatus, routeAgentStart, routeAgentStop]) {
    try {
      ctx.effect(() => webServer.register(route))
    } catch (error) {
      console.warn(`[dsh-whale-town-viewer] failed to register ${route.path}:`, error && error.message ? error.message : error)
    }
  }
}

export function apply(ctx, config) {
  const cfg = resolveConfig(config)
  try {
    install(ctx, cfg)
  } catch (error) {
    console.warn('[dsh-whale-town-viewer] host setup failed:', error && error.message ? error.message : error)
  }
}
