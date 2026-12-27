/**
 * 搜歌 / 点歌 / 只读推荐。
 *
 * 复用客户端已经登录的 cookie，只访问网易云公开 Web API：
 *   - 搜索：       GET  /search/get/web?s=...&type=1&limit=30&offset=0
 *   - 歌曲详情：   GET  /v3/song/detail?c=[{"id":...}]  （privileges.st < 0 表示无版权/下架）
 *   - 已喜欢列表： POST /song/like/get                 （只读，不收藏/取消）
 *   - 当前歌曲相似：GET  /v1/discovery/simiSong?songid=...&limit=10
 *   - 每日推荐：   由 DailyService.fetch() 负责（复用已有日推实现与缓存）
 *
 * cookie 只在请求头里使用，绝不写日志、不放进返回值/错误详情。
 * 推荐动作只读：不播放、不换队列、不红心。
 */
import { loadCookieHeader } from './cookies.mjs'
import { csrfOf } from './like.mjs'

export const DEFAULT_API_BASE = 'https://music.163.com/api'
const UA = 'Mozilla/5.0 (Windows NT 10.0; WOW64) Chrome/91.0.4472.164 NeteaseMusicDesktop/3.1.43.205627'
const HTTP_TIMEOUT_MS = 10000

const SOURCE_LABELS = {
  daily: '每日推荐',
  liked: '已喜欢列表',
  similar: '相似推荐',
  search: '关键词搜索结果',
}

/** 归一化：只用于匹配，不改展示名。保留标点，避免把“周杰伦.”之类的仿冒艺人当成周杰伦。 */
export function normalizeKey(value) {
  return String(value ?? '').normalize('NFKC').toLowerCase().replace(/[\s\u3000]+/g, '').trim()
}

function artistNames(song) {
  const arr = song?.ar || song?.artists || []
  if (!Array.isArray(arr)) return []
  return arr.map((a) => String(a?.name ?? '').trim()).filter(Boolean)
}

function artistText(song) {
  return artistNames(song).join('/')
}

function mapSong(s) {
  const id = String(s?.id ?? '').trim()
  if (!/^\d+$/.test(id) || id === '0') return null
  const name = String(s?.name ?? '').trim()
  if (!name) return null
  const dur = Number(s?.dt ?? s?.duration ?? s?.durationMs ?? 0)
  const albumRaw = s?.album?.name ?? s?.al?.name ?? ''
  const feeRaw = s?.fee ?? s?.privilege?.fee
  const c = {
    songId: id,
    name,
    artist: artistText(s),
  }
  if (albumRaw) c.album = String(albumRaw)
  if (Number.isFinite(dur) && dur > 0) c.durationMs = Math.round(dur)
  if (feeRaw !== undefined && feeRaw !== null) c.fee = Number(feeRaw)
  return c
}

function mapDailySong(s) {
  const id = String(s?.id ?? '').trim()
  if (!/^\d+$/.test(id) || id === '0') return null
  const name = String(s?.name ?? '').trim()
  if (!name) return null
  const c = { songId: id, name, artist: String(s?.artist ?? '').trim() }
  if (s?.fee !== undefined && s?.fee !== null) c.fee = Number(s.fee)
  return c
}

/** 候选艺人里是否有与 requested 真实相等的一项（支持括号里的别名，如“冯沁苑(买辣椒也用券)”）。 */
function artistMatches(artist, requested) {
  const rn = normalizeKey(requested)
  if (!rn || !artist) return false
  const full = normalizeKey(artist)
  if (full === rn) return true
  for (const piece of String(artist).split(/\s*[/、,，&;；]\s*/)) {
    const np = normalizeKey(piece)
    if (!np) continue
    if (np === rn) return true
    for (const m of np.matchAll(/\(([^)]+)\)/g)) {
      const alias = m[1]
      if (alias === rn || (rn.length >= 2 && alias.includes(rn))) return true
    }
  }
  return false
}

/** 歌名与歌手都要对得上才叫“明确匹配”。 */
function isExactMatch(candidate, query, artist) {
  const nq = normalizeKey(query)
  const title = normalizeKey(candidate.name)
  if (!nq || !title) return false
  const rn = normalizeKey(artist)
  if (rn) {
    if (nq === rn) return false
    let titlePart = nq
    // query 可能写成“歌名 歌手”，同时又单独给了 artist
    if (nq.endsWith(rn) && nq.length > rn.length) titlePart = nq.slice(0, -rn.length)
    return title === titlePart && artistMatches(candidate.artist, rn)
  }
  if (nq === title) return true
  // query 写成“歌名+歌手”：标题后剩下的部分必须匹配这位艺人
  if (nq.startsWith(title)) {
    const rest = nq.slice(title.length)
    if (rest && artistMatches(candidate.artist, rest)) return true
  }
  return false
}

function clampInt(value, min, max, fallback) {
  const n = Number(value)
  if (!Number.isFinite(n)) return fallback
  const i = Math.trunc(n)
  return Math.min(max, Math.max(min, i))
}

export class DiscoveryService {
  /**
   * @param {{getConfig?:()=>any, log?:(msg:string)=>void, player?:any, daily?:any,
   *          cookieLoader?:typeof loadCookieHeader, fetchImpl?:typeof fetch}} deps
   */
  constructor(deps = {}) {
    this.getConfig = typeof deps.getConfig === 'function' ? deps.getConfig : () => ({})
    this.log = typeof deps.log === 'function' ? deps.log : () => {}
    this.player = deps.player || null
    this.daily = deps.daily || null
    this.cookieLoader = deps.cookieLoader || loadCookieHeader
    this.fetchImpl = deps.fetchImpl || globalThis.fetch
    /** 最近一次 search / recommend 暴露给伙伴的候选（index 与返回值严格一一对应） */
    this.lists = { search: null, recommend: null }
    this.lastKind = null
  }

  #apiBase() {
    const cfg = this.getConfig() || {}
    return String(cfg.dailyApiBase || DEFAULT_API_BASE).replace(/\/+$/, '')
  }

  #timeout() {
    const cfg = this.getConfig() || {}
    const ms = Number(cfg.requestTimeoutMs)
    return ms > 0 ? ms + 4000 : HTTP_TIMEOUT_MS
  }

  /** 只返回结构化的分类错误，不含 URL/cookie。 */
  #classifyCode(code, bodyMessage = '') {
    const n = Number(code)
    const msg = String(bodyMessage || '').slice(0, 120)
    const detail = `接口 code=${Number.isFinite(n) ? n : code}${msg ? `, ${msg}` : ''}`
    if ([301, 302, 401, 403].includes(n) || /未登录|需要登录|not\s*login|please\s*login/i.test(msg)) {
      return { ok: false, error: 'needs-login', message: '网易云登录状态无效或已过期，请先在客户端重新登录', detail }
    }
    if ([405, 406, 429, 509, -460, -462, 460].includes(n) || /频繁|限流|too\s*many|rate\s*limit|cheating/i.test(msg)) {
      return { ok: false, error: 'rate-limited', message: '网易云接口限流/风控了，稍后再试', detail }
    }
    return { ok: false, error: 'api-error', message: '网易云接口返回了错误', detail }
  }

  /** 读客户端登录凭证；失败不抛异常、不打印 cookie。 */
  async #cookie() {
    let got
    try {
      got = await this.cookieLoader({ log: () => {} })
    } catch (err) {
      this.log(`discover: cookie loader failed: ${String(err?.message || err)}`)
      return { ok: false, error: 'needs-login', message: '读取网易云客户端登录凭证失败，请确认客户端已登录' }
    }
    if (!got?.ok || !got.cookie) {
      return { ok: false, error: 'needs-login', message: '没检测到网易云登录凭证，请先在网易云客户端登录' }
    }
    return { ok: true, cookie: got.cookie }
  }

  /** 只在有凭证时带上 cookie；用于搜索/歌曲详情这类公开接口。 */
  async #cookieOptional() {
    try {
      const got = await this.cookieLoader({ log: () => {} })
      return got?.ok && got.cookie ? { ok: true, cookie: got.cookie } : { ok: false, cookie: '' }
    } catch {
      return { ok: false, cookie: '' }
    }
  }

  /**
   * 发一次 GET/POST。返回 {ok:true, body} 或 {ok:false,error,message,detail}。
   * code 非 200、HTTP 异常、超时、空响应都在这里归一。
   */
  async #apiCall(path, { method = 'GET', query, form, cookie = '', timeoutMs } = {}) {
    const base = this.#apiBase()
    const qs = query ? `?${new URLSearchParams(query).toString()}` : ''
    const url = `${base}${path}${qs}`
    const headers = {
      'user-agent': UA,
      accept: 'application/json,text/plain,*/*',
      referer: 'https://music.163.com/',
    }
    if (cookie) headers.cookie = cookie
    let bodyText = ''
    if (form) {
      headers['content-type'] = 'application/x-www-form-urlencoded'
      bodyText = new URLSearchParams(form).toString()
    }
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || this.#timeout())
    let res
    let text
    try {
      res = await this.fetchImpl(url, { method, headers, body: form ? bodyText : undefined, signal: ctrl.signal })
      text = await res.text()
    } catch (err) {
      const aborted = err?.name === 'AbortError'
      return {
        ok: false,
        error: 'network',
        message: aborted ? '请求网易云接口超时，检查网络后再试' : '连不上网易云接口，检查网络后再试',
        detail: aborted ? 'timeout' : String(err?.message || err),
      }
    } finally {
      clearTimeout(timer)
    }
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return { ok: false, error: 'needs-login', message: '网易云登录状态无效或已过期，请先在客户端重新登录', detail: `HTTP ${res.status}` }
      }
      if (res.status === 429) {
        return { ok: false, error: 'rate-limited', message: '网易云接口限流了，稍后再试', detail: 'HTTP 429' }
      }
      return { ok: false, error: 'network', message: '网易云接口暂时不可用，稍后再试', detail: `HTTP ${res.status}` }
    }
    let body
    try {
      body = JSON.parse(text)
    } catch {
      return { ok: false, error: 'api-error', message: '网易云接口返回的不是有效数据', detail: 'invalid json' }
    }
    if (body && body.code !== undefined && Number(body.code) !== 200) {
      return this.#classifyCode(body.code, body.message || body.msg || '')
    }
    return { ok: true, body }
  }

  /**
   * 搜索真实歌曲。只读，不播放。
   * 返回 match：exact（唯一明确匹配）/ ambiguous（多个精确版本）/ mismatch（有结果但歌名或歌手对不上）/ none（无结果）。
   */
  async search({ query, artist, limit = 5 } = {}) {
    const q = String(query ?? '').trim()
    const a = String(artist ?? '').trim()
    if (!q) return { ok: false, error: 'missing-query', message: '搜索需要 query（歌名，或“歌名 歌手”）。', candidates: [], count: 0 }
    // 新一次搜索开始就作废旧候选：即使这次被限流/断网，也不能让“放第几首”误用上一次别的查询留下的列表。
    this.lists.search = null
    this.lastKind = null
    const lim = clampInt(limit, 1, 10, 5)
    const cookie = await this.#cookieOptional()
    const searchQ = a && !normalizeKey(q).includes(normalizeKey(a)) ? `${q} ${a}` : q
    const res = await this.#apiCall('/search/get/web', {
      query: { s: searchQ, type: 1, limit: 30, offset: 0 },
      cookie: cookie.cookie,
    })
    if (!res.ok) return { ...res, query: q, artist: a, candidates: [], count: 0 }
    const rawSongs = Array.isArray(res.body?.result?.songs) ? res.body.result.songs : []
    const mapped = rawSongs.map(mapSong).filter(Boolean)
    const unique = []
    const seen = new Set()
    for (const c of mapped) {
      if (seen.has(c.songId)) continue
      seen.add(c.songId)
      unique.push(c)
    }
    const strong = []
    const others = []
    for (const c of unique) {
      if (isExactMatch(c, q, a)) strong.push(c)
      else others.push(c)
    }
    const strongIds = new Set(strong.map((c) => c.songId))
    const ordered = [...strong, ...others].slice(0, lim).map((c, i) => ({
      ...c,
      index: i + 1,
      exactMatch: strongIds.has(c.songId),
    }))
    let match = 'none'
    let reason = 'no-results'
    if (strong.length === 1) { match = 'exact'; reason = '' }
    else if (strong.length > 1) { match = 'ambiguous'; reason = 'multiple-exact-versions' }
    else if (unique.length > 0) { match = 'mismatch'; reason = a ? 'artist-or-title-mismatch' : 'no-exact-match' }
    let message
    if (match === 'exact') message = `找到唯一明确匹配：《${strong[0].name}》- ${strong[0].artist}（仅搜索，未播放）`
    else if (match === 'ambiguous') message = `有 ${strong.length} 个歌名/歌手都对得上的版本，需要先确认是哪一版（未播放）`
    else if (match === 'mismatch') message = a ? `没有找到歌名和歌手“${a}”都完全匹配的版本，以下是相近结果，需确认（未播放）` : '没有找到歌名和歌手都完全对得上的结果，以下是相近版本，需确认（未播放）'
    else message = `网易云没有搜到「${q}${a ? ` ${a}` : ''}」相关歌曲`
    const out = {
      ok: true,
      found: unique.length > 0,
      match,
      reason,
      query: q,
      artist: a,
      loggedIn: cookie.ok === true,
      exactSongId: match === 'exact' ? strong[0].songId : null,
      candidates: ordered,
      count: ordered.length,
      message,
    }
    this.log(`search: query="${q}" artist="${a}" total=${unique.length} exact=${strong.length} match=${match}`)
    this.lists.search = { items: ordered, at: Date.now(), query: q, artist: a }
    this.lastKind = 'search'
    return out
  }

  /** 查详情与可播状态；st<0 直接判定无版权/下架，不去乱点客户端。 */
  async lookupSong(songId, cookie = '') {
    const id = String(songId ?? '').trim()
    const n = Number(id)
    if (!/^\d+$/.test(id) || !Number.isSafeInteger(n) || n <= 0) {
      return { ok: false, error: 'bad-song-id', message: '歌曲 id 不合法，要用候选里的数字 songId' }
    }
    const res = await this.#apiCall('/v3/song/detail', {
      query: { c: JSON.stringify([{ id: n }]) },
      cookie,
    })
    if (!res.ok) return res
    const songs = Array.isArray(res.body?.songs) ? res.body.songs : []
    const raw = songs.find((s) => String(s?.id) === id)
    if (!raw) return { ok: false, error: 'song-not-found', message: `网易云曲库里没有 id=${id} 的歌曲` }
    const song = mapSong(raw)
    if (!song) return { ok: false, error: 'song-not-found', message: `id=${id} 的歌曲信息不完整` }
    const priv = (Array.isArray(res.body?.privileges) ? res.body.privileges : []).find((p) => String(p?.id) === id) || raw.privilege
    if (priv && priv.st !== undefined && priv.st !== null && Number(priv.st) < 0) {
      return {
        ok: false,
        error: 'song-unavailable',
        unavailable: true,
        song,
        message: `《${song.name}》- ${song.artist} 在网易云当前不可播（无版权或已下架，st=${priv.st}），没有点播`,
      }
    }
    if (priv?.fee !== undefined && priv?.fee !== null) song.fee = Number(priv.fee)
    return { ok: true, song, privileges: priv || null }
  }

  /**
   * 点歌/换歌：按 songId、最近候选的 index，或按 query 搜索后明确匹配再点播。
   * 结果只在 PlayerService 用当前客户端状态复核成功后才 ok:true。
   */
  async playSong(args = {}) {
    const cookie = await this.#cookie()
    if (!cookie.ok) return { ok: false, error: cookie.error, message: cookie.message, played: false, matched: false }
    if (!this.player || typeof this.player.playSong !== 'function') {
      return { ok: false, error: 'play-unavailable', message: '当前播放后端不支持点播', played: false, matched: false }
    }

    let target = null
    const rawSongId = args.songId
    const rawIndex = args.index
    const q = String(args.query ?? '').trim()
    const a = String(args.artist ?? '').trim()

    if (rawSongId !== undefined && rawSongId !== null && String(rawSongId).trim() !== '') {
      const id = String(rawSongId).trim()
      if (!/^\d+$/.test(id) || id === '0') {
        return { ok: false, error: 'bad-song-id', message: 'songId 必须是候选里的网易云歌曲 id（纯数字），没有点播。', played: false, matched: false }
      }
      target = { songId: id }
    } else if (rawIndex !== undefined && rawIndex !== null && String(rawIndex).trim() !== '') {
      const n = Number(rawIndex)
      if (!Number.isInteger(n) || n < 1) {
        return { ok: false, error: 'bad-index', message: 'index 是从 1 开始的候选序号，没有点播。', played: false, matched: false }
      }
      const kind = args.candidateList === 'search' || args.candidateList === 'recommend' ? args.candidateList : this.lastKind
      const list = kind ? this.lists[kind] : null
      if (!list || !Array.isArray(list.items) || list.items.length === 0) {
        return { ok: false, error: 'no-candidates', message: '还没有可选的候选列表——先搜歌或让我推荐几首，再说放第几首。没有点播。', played: false, matched: false }
      }
      if (n > list.items.length) {
        return {
          ok: false,
          error: 'index-out-of-range',
          message: `最近一次${kind === 'recommend' ? '推荐' : '搜索'}只有 ${list.items.length} 首候选，没有第 ${n} 首。没有点播。`,
          played: false,
          matched: false,
          count: list.items.length,
          candidates: list.items,
        }
      }
      target = { ...list.items[n - 1] }
    } else if (q) {
      const s = await this.search({ query: q, artist: a || undefined, limit: 5 })
      if (!s.ok) return { ...s, played: false, matched: false }
      if (s.match === 'exact') {
        target = { songId: s.exactSongId }
      } else if (!s.found || s.count === 0) {
        return {
          ok: false,
          error: 'not-found',
          message: `网易云没有找到「${q}${a ? ` ${a}` : ''}」相关歌曲，没有点播。`,
          played: false,
          matched: false,
          query: q,
          artist: a,
          candidates: [],
          count: 0,
        }
      } else {
        const why = s.match === 'ambiguous' ? '有多首同名/同歌手的版本' : '没有找到歌名和歌手都完全匹配的结果'
        return {
          ok: false,
          error: 'needs-confirmation',
          needConfirm: true,
          message: `${why}，不能确定是哪一版，尚未播放。请从候选中确认 index 或 songId，再用 play_song 点播。`,
          played: false,
          matched: false,
          query: q,
          artist: a,
          candidates: s.candidates,
          count: s.count,
        }
      }
    } else {
      return { ok: false, error: 'missing-query', message: 'play_song 需要 query（歌名/歌名 歌手）、候选的 index，或真实候选的 songId。没有点播。', played: false, matched: false }
    }

    const looked = await this.lookupSong(target.songId, cookie.cookie)
    if (!looked.ok) {
      return {
        ok: false,
        error: looked.error,
        message: looked.message,
        played: false,
        matched: false,
        ...(looked.song ? { target: looked.song } : {}),
        ...(looked.unavailable ? { unavailable: true } : {}),
      }
    }
    const song = looked.song
    let res
    try {
      res = await this.player.playSong({ id: song.songId, name: song.name, artist: song.artist })
    } catch (err) {
      return {
        ok: false,
        error: 'play-failed',
        message: `点播《${song.name}》- ${song.artist} 时出错：${String(err?.message || err)}。未确认播放成功。`,
        played: false,
        matched: false,
        target: song,
      }
    }
    if (!res || res.ok !== true) {
      const actual = res?.now
        ? `当前实际曲目是《${res.now.title || '(无标题)'}》${res.now.artist ? ` - ${res.now.artist}` : ''}`
        : '当前没有读到在播曲目'
      const detail = res?.detail ? `（${res.detail}）` : ''
      return {
        ok: false,
        error: res?.error || 'play-failed',
        message: `点播《${song.name}》- ${song.artist} 没有成功：${res?.message || '客户端未确认'}${detail}。${actual}。`,
        played: false,
        matched: false,
        target: song,
        now: res?.now || null,
      }
    }
    const now = res.now || null
    const status = now?.status === 'Playing' ? '播放中' : now?.status === 'Paused' ? '已暂停' : (now?.status || '状态未知')
    this.log(`play_song: id=${song.songId} confirmed=${String(now?.songId ?? '') === song.songId}`)
    return {
      ok: true,
      played: true,
      matched: true,
      target: song,
      now,
      volume: res.volume,
      channel: res.channel,
      restarted: res.restarted === true,
      message: `已在网易云点播《${song.name}》- ${song.artist}，复核当前曲目一致（songId ${song.songId}，${status}）。`,
    }
  }

  #failFromDaily(d) {
    const code = String(d?.error || '')
    if (code === 'daily-no-cookie' || code === 'daily-needs-login') {
      return { ok: false, error: 'needs-login', message: '网易云未登录或登录已失效，取不到每日推荐', detail: d?.detail || code }
    }
    if (code === 'daily-network') {
      return { ok: false, error: 'network', message: '连不上每日推荐接口，检查网络后再试', detail: d?.detail || code }
    }
    return { ok: false, error: 'api-error', message: d?.message || '每日推荐接口出错', detail: d?.detail || code }
  }

  async #fromDaily(n) {
    if (!this.daily || typeof this.daily.fetch !== 'function') {
      return { ok: false, error: 'daily-unavailable', message: '每日推荐服务不可用' }
    }
    let d
    try {
      d = await this.daily.fetch()
    } catch (err) {
      return { ok: false, error: 'network', message: '拉每日推荐失败，检查网络后重试', detail: String(err?.message || err) }
    }
    if (!d || d.ok !== true) return this.#failFromDaily(d)
    const songs = (Array.isArray(d.songs) ? d.songs : []).map(mapDailySong).filter(Boolean)
    if (songs.length === 0) return { ok: false, error: 'empty', message: '今天的每日推荐列表是空的' }
    const candidates = songs.slice(0, n).map((c) => ({ ...c, source: 'daily', sourceLabel: SOURCE_LABELS.daily }))
    return { ok: true, source: 'daily', sourceLabel: SOURCE_LABELS.daily, candidates, day: d.day || '', cached: d.cached === true }
  }

  async #fromLiked(n, cookie) {
    const csrf = csrfOf(cookie)
    const res = await this.#apiCall('/song/like/get', { method: 'POST', form: { csrf_token: csrf }, cookie })
    if (!res.ok) return res
    const ids = Array.isArray(res.body?.ids) ? res.body.ids.map((x) => String(x)).filter((x) => /^\d+$/.test(x) && x !== '0') : []
    if (ids.length === 0) return { ok: false, error: 'empty', message: '「我喜欢的音乐」列表是空的，没有可推荐的已喜欢歌曲' }
    // 只取列表前面的少量 id 查详情；不写喜欢接口、不改顺序。
    const picked = ids.slice(0, n)
    const detail = await this.#apiCall('/v3/song/detail', {
      query: { c: JSON.stringify(picked.map((id) => ({ id: Number(id) }))) },
      cookie,
    })
    let songById = new Map()
    let privById = new Map()
    if (detail.ok) {
      for (const raw of (Array.isArray(detail.body?.songs) ? detail.body.songs : [])) {
        const c = mapSong(raw)
        if (c) songById.set(c.songId, c)
      }
      for (const p of (Array.isArray(detail.body?.privileges) ? detail.body.privileges : [])) {
        if (p && p.id !== undefined) privById.set(String(p.id), p)
      }
    }
    const candidates = []
    for (const id of picked) {
      const c = songById.get(id)
      if (!c) continue
      const p = privById.get(id)
      if (p) {
        if (p.fee !== undefined && p.fee !== null) c.fee = Number(p.fee)
        if (p.st !== undefined && p.st !== null) c.available = Number(p.st) >= 0
      }
      candidates.push({ ...c, source: 'liked', sourceLabel: SOURCE_LABELS.liked })
      if (candidates.length >= n) break
    }
    if (candidates.length === 0) {
      // 详情接口失败时不假装拿到了歌名
      if (!detail.ok) return { ok: false, error: detail.error, message: `已读到喜欢列表 id，但取歌曲详情失败：${detail.message}`, detail: detail.detail }
      return { ok: false, error: 'empty', message: '已喜欢列表里的歌暂时取不到详情' }
    }
    return { ok: true, source: 'liked', sourceLabel: SOURCE_LABELS.liked, candidates, totalLiked: ids.length }
  }

  async #fromSimilar(n, currentSongId, cookie) {
    const res = await this.#apiCall('/v1/discovery/simiSong', {
      query: { songid: String(currentSongId), limit: 10 },
      cookie,
    })
    if (!res.ok) return res
    const songs = (Array.isArray(res.body?.songs) ? res.body.songs : []).map(mapSong).filter(Boolean)
    if (songs.length === 0) return { ok: false, error: 'empty', message: '网易云没有返回当前歌曲的相似推荐' }
    const candidates = songs.slice(0, n).map((c) => ({ ...c, source: 'similar', sourceLabel: SOURCE_LABELS.similar }))
    return { ok: true, source: 'similar', sourceLabel: SOURCE_LABELS.similar, candidates }
  }

  async #fromMood(n, mood, cookie) {
    const res = await this.#apiCall('/search/get/web', {
      query: { s: mood, type: 1, limit: 20, offset: 0 },
      cookie,
    })
    if (!res.ok) return res
    const songs = (Array.isArray(res.body?.result?.songs) ? res.body.result.songs : []).map(mapSong).filter(Boolean)
    if (songs.length === 0) return { ok: false, error: 'empty', message: `按氛围关键词「${mood}」搜索没有结果` }
    const candidates = songs.slice(0, n).map((c) => ({ ...c, source: 'search', sourceLabel: `${SOURCE_LABELS.search}（关键词：${mood}）` }))
    return { ok: true, source: 'search', sourceLabel: `${SOURCE_LABELS.search}（关键词：${mood}）`, candidates, query: mood }
  }

  /**
   * 只读推荐。source：auto/daily/liked/similar；mood 给关键词时走真实搜索并标明来源；
   * basedOnCurrent=true 以当前在播曲目找相似。主来源失败/为空时尽力降级为已有每日推荐真实列表并标明。
   */
  async recommend({ count = 4, source = 'auto', mood = '', basedOnCurrent = false } = {}) {
    // 推荐同样只绑定最新一次成功结果；新一轮推荐失败时不能回落到更早的推荐候选。
    this.lists.recommend = null
    this.lastKind = null
    const n = clampInt(count, 3, 5, 4)
    const moodText = String(mood ?? '').trim()
    const srcArg = String(source ?? 'auto').trim() || 'auto'
    const allowed = ['auto', 'daily', 'liked', 'similar']
    if (!allowed.includes(srcArg)) {
      return { ok: false, error: 'bad-source', message: 'source 只能是 auto / daily / liked / similar', candidates: [], count: 0, playing: false }
    }
    const cookie = await this.#cookie()
    if (!cookie.ok) {
      return { ok: false, error: cookie.error, message: `${cookie.message}，拿不到推荐候选；本次没有候选，也未改动播放。`, candidates: [], count: 0, playing: false }
    }
    let want = srcArg
    if (want === 'auto') {
      if (moodText) want = 'mood'
      else if (basedOnCurrent === true) want = 'similar'
      else want = 'daily'
    }
    let requestedSource = want === 'mood' ? 'mood-search' : want
    let result
    let current = null
    if (want === 'daily') {
      result = await this.#fromDaily(n)
    } else if (want === 'liked') {
      result = await this.#fromLiked(n, cookie.cookie)
    } else if (want === 'similar') {
      if (!this.player || typeof this.player.state !== 'function') {
        result = { ok: false, error: 'no-player', message: '读不到当前播放状态' }
      } else {
        let st
        try { st = await this.player.state({ fresh: true }) } catch (err) { st = { ok: false, error: String(err?.message || err) } }
        const sid = st?.now?.songId
        const hasId = sid !== undefined && sid !== null && /^\d+$/.test(String(sid)) && String(sid) !== '0'
        if (!hasId) {
          result = { ok: false, error: 'no-current-song', message: '当前没有在播歌曲（或读不到当前歌曲 id），没法“基于当前歌曲”找相似' }
        } else {
          current = { songId: String(sid), title: st.now.title || '', artist: st.now.artist || '' }
          result = await this.#fromSimilar(n, current.songId, cookie.cookie)
        }
      }
    } else {
      result = await this.#fromMood(n, moodText, cookie.cookie)
    }

    let degraded = false
    let fallbackReason = ''
    if ((!result || result.ok !== true || !result.candidates || result.candidates.length === 0) && want !== 'daily') {
      const primaryCode = result?.error || 'empty'
      const primaryMsg = result?.message || '没有候选'
      fallbackReason = `${primaryMsg}${result?.detail ? `（${result.detail}）` : ''}`
      let dailyRes
      try { dailyRes = await this.#fromDaily(n) } catch (err) { dailyRes = { ok: false, error: 'network', message: String(err?.message || err) } }
      if (dailyRes.ok === true && dailyRes.candidates.length > 0) {
        result = {
          ...dailyRes,
          degradedFrom: requestedSource,
          fallbackReason,
          primaryError: primaryCode,
        }
        degraded = true
      } else {
        const dailyMsg = dailyRes?.message || dailyRes?.error || '未知原因'
        this.log(`recommend: source=${requestedSource} failed=${primaryCode}; daily fallback failed=${dailyRes?.error || 'unknown'}`)
        return {
          ok: false,
          error: primaryCode,
          message: `${primaryMsg}；降级每日推荐也失败：${dailyMsg}。本次没有候选，未改动播放。`,
          requestedSource,
          degraded: false,
          candidates: [],
          count: 0,
          playing: false,
          ...(current ? { basedOn: current } : {}),
        }
      }
    }
    if (!result || result.ok !== true || !result.candidates || result.candidates.length === 0) {
      return {
        ok: false,
        error: result?.error || 'empty',
        message: `${result?.message || '没有拿到推荐候选'}。本次没有候选，未改动播放。`,
        requestedSource,
        candidates: [],
        count: 0,
        playing: false,
        ...(current ? { basedOn: current } : {}),
      }
    }

    const candidates = result.candidates.map((c, i) => ({ ...c, index: i + 1 }))
    const out = {
      ok: true,
      source: result.source,
      sourceLabel: result.sourceLabel,
      requestedSource,
      degraded,
      ...(degraded ? { fallbackReason, primaryError: result.primaryError } : {}),
      ...(result.day ? { day: result.day } : {}),
      ...(result.cached !== undefined ? { cached: result.cached } : {}),
      ...(result.query ? { query: result.query } : {}),
      ...(current ? { basedOn: current } : {}),
      candidates,
      count: candidates.length,
      playing: false,
      readOnly: true,
      message: degraded
        ? `请求的${requestedSource === 'liked' ? '已喜欢列表' : requestedSource === 'similar' ? '相似推荐' : '关键词推荐'}没拿到可用候选（${fallbackReason}），已降级为每日推荐真实列表。以下只是推荐，尚未播放、未改动当前曲目或队列、未收藏。`
        : `已取得 ${candidates.length} 首真实候选（来源：${result.sourceLabel}）。以下只是推荐，尚未播放、未改动当前曲目或队列、未收藏。`,
    }
    this.lists.recommend = { items: candidates, at: Date.now(), source: out.source }
    this.lastKind = 'recommend'
    this.log(`recommend: requested=${requestedSource} source=${out.source} count=${candidates.length} degraded=${degraded}`)
    return out
  }
}
