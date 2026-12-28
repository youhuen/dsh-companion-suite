/**
 * lib/listen-route.mjs —— 陪听开关路由处理（/api/cloudmusic-player/listen）
 * ============================================================================
 * 悬浮播放器上的「陪听」小胶囊按钮点一下就走这里，逻辑只有一份：
 *   · GET  → 读 ListenService.status()，吐精简载荷 { ok, enabled, listening, defaultEnabled }
 *   · POST → body { enabled: boolean }，true 调 enable()、false 调 disable()，返回同形载荷；
 *            body 不是 JSON 对象或 enabled 不是布尔 → 400 { ok:false, error:'bad-body' }，
 *            不碰服务的开关状态。
 * 不 import 任何第三方包、不依赖 cordis：jsonResponse 由 index.js 注入，便于单测。
 * 异常不在这里吞，交给 index.js 的 guard 统一转成 { ok:false, error:'internal' }。
 */

/** 只吐前端需要的字段，不把整份 status()（含会话、待发队列、设置等）甩出去 */
function payload(status) {
  const s = status && typeof status === 'object' ? status : {}
  return {
    ok: true,
    enabled: !!s.enabled,
    listening: !!s.listening,
    defaultEnabled: !!s.defaultEnabled,
  }
}

/** 读 JSON body：空 body、坏 JSON、非对象（数组/数字/null）都返回 null */
async function readBody(request) {
  try {
    if (typeof request?.text !== 'function') return null
    const text = await request.text()
    if (!text || !text.trim()) return null
    const parsed = JSON.parse(text)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * @param {{ method?: string, text?: () => Promise<string> }} request
 * @param {{ listen: { enable(): any, disable(): any, status(): any }, jsonResponse: (payload: any, status?: number, extraHeaders?: Record<string,string>) => Response }} deps
 * @returns {Promise<Response>}
 */
export async function handleListenRequest(request, { listen, jsonResponse }) {
  const method = String(request?.method || 'GET').toUpperCase()
  if (method === 'GET') {
    return jsonResponse(payload(await listen.status()))
  }
  if (method === 'POST') {
    const body = await readBody(request)
    if (!body || typeof body.enabled !== 'boolean') {
      return jsonResponse({ ok: false, error: 'bad-body' }, 400)
    }
    const status = body.enabled === true ? await listen.enable() : await listen.disable()
    return jsonResponse(payload(status))
  }
  return jsonResponse({ ok: false, error: 'method-not-allowed' }, 405)
}
