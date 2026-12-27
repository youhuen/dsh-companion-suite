// 搜歌 / 按名点歌 / 候选歧义确认 / 只读推荐 —— 离线单测（假 fetch，不碰真实网易云）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { DiscoveryService } from '../plugins/cloudmusic/lib/discover.mjs'

function rawSong(id, name, artist) {
  return { id: Number(id), name, ar: [{ name: artist }], al: { name: '测试专辑' }, dt: 200000, privilege: { fee: 0 } }
}

function response(body, { status = 200 } = {}) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(body) }
}

/** 假接口：按 URL 路由。searchMap 以解码后的搜索词为键。 */
function fakeApi({ searchMap = {}, details = [] } = {}) {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push({ url: String(url), opts })
    if (String(url).includes('/search/get/web')) {
      const q = new URL(url).searchParams.get('s') || ''
      return response({ code: 200, result: { songs: searchMap[q] || [] } })
    }
    if (String(url).includes('/v3/song/detail')) return response({ code: 200, songs: details, privileges: [] })
    if (String(url).includes('/song/like/get')) return response({ code: 200, ids: [] })
    return response({ code: 404, message: 'not found' }, { status: 404 })
  }
  return { calls, fetchImpl }
}

function fakePlayer(overrides = {}) {
  const calls = []
  const player = {
    calls,
    async playSong(song) {
      calls.push({ method: 'playSong', song })
      if (overrides.failPlay) return { ok: false, error: 'not-playing', message: '客户端没有切到目标曲目', now: { songId: '999', title: '别的歌', artist: '别人', status: 'Playing' } }
      return { ok: true, now: { songId: song.id, title: song.name, artist: song.artist, status: 'Playing' }, restarted: false }
    },
    async state() { calls.push({ method: 'state' }); return { ok: true, now: { songId: '500', title: '当前曲', artist: '当前歌手', status: 'Playing' } } },
    async next() { calls.push({ method: 'next' }); return { ok: true } },
    async prev() { calls.push({ method: 'prev' }); return { ok: true } },
    async pause() { calls.push({ method: 'pause' }); return { ok: true } },
    async resume() { calls.push({ method: 'resume' }); return { ok: true } },
    async setVolume() { calls.push({ method: 'setVolume' }); return { ok: true } },
    async like() { calls.push({ method: 'like' }); return { ok: true } },
  }
  return player
}

function service({ searchMap, details, player, loggedIn = true, daily } = {}) {
  const api = fakeApi({ searchMap, details })
  const playerImpl = player || fakePlayer()
  const logs = []
  const svc = new DiscoveryService({
    getConfig: () => ({ dailyApiBase: 'http://fake.invalid/api', requestTimeoutMs: 200 }),
    log: (m) => logs.push(m),
    player: playerImpl,
    daily,
    cookieLoader: async () => (loggedIn ? { ok: true, cookie: 'MUSIC_U=offline-test' } : { ok: false }),
    fetchImpl: api.fetchImpl,
  })
  return { svc, api, player: playerImpl, logs }
}

test('search 只读返回真实候选与 match 分类，不调用任何播放/队列操作', async () => {
  const h = service({
    searchMap: {
      '夜生香 Kira': [rawSong(2002, '夜生香', 'Kira')],
      '晴天': [rawSong(3001, '晴天', '周杰伦'), rawSong(3002, '晴天', '翻唱歌手')],
      '不存在的歌': [],
    },
    player: fakePlayer(),
  })
  const one = await h.svc.search({ query: '夜生香', artist: 'Kira', limit: 5 })
  assert.equal(one.ok, true)
  assert.equal(one.found, true)
  assert.equal(one.match, 'exact')
  assert.equal(one.exactSongId, '2002')
  assert.equal(one.candidates.length, 1)
  assert.equal(one.candidates[0].index, 1)
  assert.equal(one.candidates[0].songId, '2002')
  assert.equal(one.playing, undefined)
  assert.match(one.message, /仅搜索，未播放/)

  const amb = await h.svc.search({ query: '晴天' })
  assert.equal(amb.match, 'ambiguous')
  assert.equal(amb.exactSongId, null)
  assert.equal(amb.candidates.length, 2)
  assert.equal(amb.candidates[0].exactMatch, true)
  assert.equal(h.player.calls.length, 0, '搜索不能动播放器')

  const none = await h.svc.search({ query: '不存在的歌' })
  assert.equal(none.ok, true)
  assert.equal(none.found, false)
  assert.equal(none.match, 'none')
  assert.equal(none.count, 0)
  assert.equal((await h.svc.search({ query: '   ' })).error, 'missing-query')
})

test('按名点歌：唯一歌名+歌手完全匹配才自动点播，并经客户端当前曲目复核', async () => {
  const h = service({
    searchMap: { '夜生香 Kira': [rawSong(2002, '夜生香', 'Kira')] },
    details: [rawSong(2002, '夜生香', 'Kira')],
  })
  const res = await h.svc.playSong({ query: '夜生香', artist: 'Kira' })
  assert.equal(res.ok, true)
  assert.equal(res.played, true)
  assert.equal(res.played === true && res.matched, true)
  assert.equal(res.target.songId, '2002')
  assert.equal(h.player.calls.length, 1)
  assert.equal(h.player.calls[0].method, 'playSong')
  assert.equal(h.player.calls[0].song.id, '2002')
  assert.match(res.message, /复核当前曲目一致/)
  assert.equal(h.svc.lists.search && h.svc.lists.search.items.length, 1)
})

test('候选歧义：同名多版本返回 needs-confirmation 且不点播；伙伴明确选 index 后才点播对应候选', async () => {
  const songs = [rawSong(3001, '晴天', '周杰伦'), rawSong(3002, '晴天', '翻唱歌手')]
  const h = service({ searchMap: { '晴天': songs }, details: songs })
  const amb = await h.svc.playSong({ query: '晴天' })
  assert.equal(amb.ok, false)
  assert.equal(amb.error, 'needs-confirmation')
  assert.equal(amb.needConfirm, true)
  assert.equal(amb.played, false)
  assert.equal(amb.count, 2)
  assert.equal(h.player.calls.length, 0, '歧义时绝不能猜着点播')

  const picked = await h.svc.playSong({ index: 2, candidateList: 'search' })
  assert.equal(picked.ok, true)
  assert.equal(picked.target.songId, '3002')
  assert.equal(h.player.calls.length, 1)
  assert.equal(h.player.calls[0].song.name, '晴天')

  const beforeCalls = h.player.calls.length
  const bad = await h.svc.playSong({ index: 9, candidateList: 'search' })
  assert.equal(bad.ok, false)
  assert.equal(bad.error, 'index-out-of-range')
  assert.equal(h.player.calls.length, beforeCalls)
})

test('没有候选时按 index/songId 点播被如实拒绝；songId 必须是纯数字', async () => {
  const h = service({ searchMap: {}, details: [] })
  const a = await h.svc.playSong({ index: 1 })
  assert.equal(a.ok, false)
  assert.equal(a.error, 'no-candidates')
  const b = await h.svc.playSong({ songId: 'abc' })
  assert.equal(b.ok, false)
  assert.equal(b.error, 'bad-song-id')
  const c = await h.svc.playSong({})
  assert.equal(c.ok, false)
  assert.equal(c.error, 'missing-query')
  assert.equal(h.player.calls.length, 0)
})

test('新一次搜索失败会作废旧候选，不允许“放第几首”落到上一次查询的列表', async () => {
  const h = service({ searchMap: { '夜生香 Kira': [rawSong(2002, '夜生香', 'Kira')] }, details: [rawSong(2002, '夜生香', 'Kira')] })
  const ok = await h.svc.search({ query: '夜生香', artist: 'Kira' })
  assert.equal(ok.match, 'exact')
  // 第二次搜索同一 query 但 fetch 直接失败
  const orig = h.api.fetchImpl
  h.svc.fetchImpl = async () => { throw new Error('offline') }
  const failed = await h.svc.search({ query: '夜生香', artist: 'Kira' })
  assert.equal(failed.ok, false)
  assert.equal(failed.error, 'network')
  assert.equal(h.svc.lists.search, null)
  const r = await h.svc.playSong({ index: 1, candidateList: 'search' })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'no-candidates')
  assert.equal(h.player.calls.length, 0)
  void orig
})

test('网易云未登录/凭证读取失败：search 仍可只读公开搜索；play_song 与 recommend 如实 needs-login 且不点播', async () => {
  const h = service({ searchMap: { '夜生香 Kira': [rawSong(2002, '夜生香', 'Kira')] }, loggedIn: false })
  const s = await h.svc.search({ query: '夜生香', artist: 'Kira' })
  assert.equal(s.ok, true)
  assert.equal(s.match, 'exact')
  assert.equal(s.loggedIn, false)

  const p = await h.svc.playSong({ query: '夜生香', artist: 'Kira' })
  assert.equal(p.ok, false)
  assert.equal(p.error, 'needs-login')
  assert.equal(p.played, false)
  assert.equal(h.player.calls.length, 0)

  const rec = await h.svc.recommend({ count: 3 })
  assert.equal(rec.ok, false)
  assert.equal(rec.error, 'needs-login')
  assert.equal(rec.candidates.length, 0)
  assert.equal(rec.playing, false)
  assert.equal(h.player.calls.length, 0)

  // cookieLoader 抛异常也不能把搜索打崩
  h.svc.cookieLoader = async () => { throw new Error('cookie db locked') }
  const s2 = await h.svc.search({ query: '夜生香', artist: 'Kira' })
  assert.equal(s2.ok, true)
  const p2 = await h.svc.playSong({ query: '夜生香', artist: 'Kira' })
  assert.equal(p2.ok, false)
  assert.equal(p2.error, 'needs-login')
})

test('无版权/下架歌曲（st<0）直接拒绝，不碰客户端', async () => {
  const h = service({ searchMap: {}, details: [rawSong(4001, '下架的歌', '歌手')] })
  h.svc.fetchImpl = async (url) => {
    if (String(url).includes('/v3/song/detail')) return response({ code: 200, songs: [rawSong(4001, '下架的歌', '歌手')], privileges: [{ id: 4001, st: -200, fee: 0 }] })
    return response({ code: 200, result: { songs: [] } })
  }
  const r = await h.svc.playSong({ songId: '4001' })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'song-unavailable')
  assert.equal(r.unavailable, true)
  assert.equal(r.played, false)
  assert.equal(h.player.calls.length, 0)
})

test('播放器未确认切到目标曲目时不假称成功', async () => {
  const player = fakePlayer({ failPlay: true })
  const h = service({ searchMap: {}, details: [rawSong(2002, '夜生香', 'Kira')], player })
  const r = await h.svc.playSong({ songId: '2002' })
  assert.equal(r.ok, false)
  assert.equal(r.played, false)
  assert.match(r.message, /没有成功/)
  assert.match(r.message, /别的歌/)
  assert.equal(r.now && r.now.songId, '999')
  assert.equal(player.calls.length, 1)
})

test('推荐只读：daily 真实候选不改队列/不播放/不收藏', async () => {
  const player = fakePlayer()
  const dailySongs = [
    { id: '7001', name: '推荐一', artist: '歌手甲', fee: 0 },
    { id: '7002', name: '推荐二', artist: '歌手乙', fee: 0 },
    { id: '7003', name: '推荐三', artist: '歌手丙', fee: 0 },
  ]
  let dailyCalls = 0
  const daily = { fetch: async () => { dailyCalls++; return { ok: true, day: '2026-12-27', songs: dailySongs } } }
  const h = service({ player, daily })
  const rec = await h.svc.recommend({ count: 3, source: 'auto' })
  assert.equal(rec.ok, true)
  assert.equal(rec.playing, false)
  assert.equal(rec.readOnly, true)
  assert.equal(rec.source, 'daily')
  assert.equal(rec.degraded, false)
  assert.equal(rec.candidates.length, 3)
  assert.deepEqual(rec.candidates.map((c) => c.index), [1, 2, 3])
  assert.equal(rec.candidates[0].songId, '7001')
  assert.equal(rec.candidates[0].source, 'daily')
  assert.match(rec.message, /尚未播放/)
  assert.equal(dailyCalls, 1)
  assert.equal(player.calls.length, 0, 'recommend 不能调用任何播放器方法（包括 state/next/playSong）')

  // 推荐本身不点播；之后伙伴明确说“放第 2 首”才用 recommend 候选点播
  const details = [rawSong(7002, '推荐二', '歌手乙')]
  h.svc.fetchImpl = async (url) => {
    if (String(url).includes('/v3/song/detail')) return response({ code: 200, songs: details, privileges: [] })
    return response({ code: 404 }, { status: 404 })
  }
  const played = await h.svc.playSong({ index: 2, candidateList: 'recommend' })
  assert.equal(played.ok, true)
  assert.equal(played.target.songId, '7002')
  assert.equal(player.calls.length, 1)
  assert.equal(player.calls[0].method, 'playSong')
})

test('推荐主来源失败：明确标注降级与原因；每日推荐也失败则无候选、不改播放', async () => {
  const player = fakePlayer()
  let dailyMode = 'ok'
  const daily = {
    fetch: async () => {
      if (dailyMode === 'ok') return { ok: true, day: '2026-12-27', songs: [{ id: '8001', name: '每日一首', artist: '歌手丁', fee: 0 }] }
      return { ok: false, error: 'daily-network', message: '每日推荐网络失败' }
    },
  }
  const h = service({ player, daily })
  h.svc.fetchImpl = async (url) => {
    if (String(url).includes('/search/get/web')) return response({ code: 200, result: { songs: [] } })
    return response({ code: 404 }, { status: 404 })
  }
  const fallback = await h.svc.recommend({ count: 3, mood: '雨夜' })
  assert.equal(fallback.ok, true)
  assert.equal(fallback.degraded, true)
  assert.equal(fallback.requestedSource, 'mood-search')
  assert.equal(fallback.source, 'daily')
  assert.match(fallback.message, /关键词推荐/)
  assert.match(fallback.message, /降级/)
  assert.equal(fallback.playing, false)
  assert.equal(fallback.candidates[0].songId, '8001')
  assert.equal(player.calls.length, 0)

  dailyMode = 'fail'
  const failed = await h.svc.recommend({ count: 3, mood: '雨夜' })
  assert.equal(failed.ok, false)
  assert.equal(failed.candidates.length, 0)
  assert.equal(failed.count, 0)
  assert.equal(failed.playing, false)
  assert.match(failed.message, /没有候选/)
  assert.equal(player.calls.length, 0)
  assert.equal(h.svc.lists.recommend, null)
})

test('推荐参数校验：不支持的 source 直接拒绝，不改动播放', async () => {
  const h = service({})
  const r = await h.svc.recommend({ source: 'radio-hack' })
  assert.equal(r.ok, false)
  assert.equal(r.error, 'bad-source')
  assert.equal(h.player.calls.length, 0)
})
