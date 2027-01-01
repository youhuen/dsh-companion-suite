/**
 * 套件详情页「设置」里的运行环境体检、一键下载与语音试听面板。
 * 只通过同源路由 /api/companion-suite-setup/* 与宿主半边通信。
 */
window.__ModuleLoader__.load({
  id: 'dsh-companion-suite-setup',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const API = '/api/companion-suite-setup'
    const CSS = `
.css-panel{display:flex;flex-direction:column;gap:14px;padding:4px 0 22px;color:var(--dsw-alias-label-primary,#1f2329);font-size:13px;line-height:1.6;}
.css-panel *{box-sizing:border-box;}
.css-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;}
.css-title{font-size:15px;font-weight:600;margin:0 0 3px;}
.css-sub{margin:0;color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;}
.css-card{border:1px solid var(--dsw-alias-border-l1,#e5e7eb);border-radius:10px;background:var(--dsw-alias-bg-l1,#fff);padding:12px 14px;}
.css-ok{color:#15803d;font-weight:600;}
.css-warn{color:#b45309;font-weight:600;}
.css-bad{color:#b91c1c;font-weight:600;}
.css-btn{border:1px solid var(--dsw-alias-border-l2,#d1d5db);background:var(--dsw-alias-bg-l1,#fff);color:inherit;border-radius:7px;padding:5px 11px;font-size:12px;cursor:pointer;white-space:nowrap;}
.css-btn:hover:not(:disabled){border-color:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-brand-primary,#4d6bfe);}
.css-btn.primary{background:var(--dsw-alias-brand-primary,#4d6bfe);border-color:transparent;color:#fff;}
.css-btn.primary:hover:not(:disabled){color:#fff;filter:brightness(1.08);}
.css-btn:disabled{opacity:.45;cursor:default;}
.css-row{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:11px 0;border-top:1px solid var(--dsw-alias-border-l1,#eef0f2);}
.css-row:first-child{border-top:0;padding-top:0;}
.css-row:last-child{padding-bottom:0;}
.css-name{font-weight:600;margin-bottom:2px;}
.css-desc{color:var(--dsw-alias-label-secondary,#6b7280);font-size:12px;margin:0 0 3px;}
.css-meta{color:var(--dsw-alias-label-tertiary,#9ca3af);font-size:11px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;}
.css-link{color:var(--dsw-alias-brand-primary,#4d6bfe);text-decoration:none;}
.css-link:hover{text-decoration:underline;}
.css-actions{display:flex;flex-direction:column;align-items:flex-end;gap:5px;min-width:106px;}
.css-bar{width:96px;height:5px;border-radius:3px;background:var(--dsw-alias-border-l1,#e5e7eb);overflow:hidden;}
.css-bar i{display:block;height:100%;background:var(--dsw-alias-brand-primary,#4d6bfe);}
.css-voices{display:flex;flex-direction:column;gap:10px;}
.css-voice-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}
.css-input{flex:1 1 200px;min-width:140px;border:1px solid var(--dsw-alias-border-l2,#d1d5db);border-radius:7px;padding:6px 9px;font-size:12px;background:var(--dsw-alias-bg-l1,#fff);color:inherit;}
.css-audio{width:100%;height:34px;margin-top:8px;}
.css-msg{font-size:12px;color:var(--dsw-alias-label-secondary,#6b7280);margin:2px 0 0;}
.css-err{font-size:12px;color:#b91c1c;margin:2px 0 0;}
`
    function installStyle() {
      const style = document.createElement('style')
      style.setAttribute('data-plugin-css', 'dsh-companion-suite-setup')
      style.textContent = CSS
      document.head.appendChild(style)
      return () => style.remove()
    }
    function fmtSize(n) {
      const v = Number(n) || 0
      if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toFixed(1)} GB`
      if (v >= 1024 ** 2) return `${(v / 1024 ** 2).toFixed(1)} MB`
      if (v >= 1024) return `${Math.round(v / 1024)} KB`
      return `${v} B`
    }
    function subjectText(subject) {
      if (!subject || typeof subject !== 'object') return ''
      const out = []
      const push = (v, d = 0) => {
        if (v == null) return
        if (typeof v === 'string') { out.push(v); return }
        if (typeof v !== 'object' || d > 2) return
        for (const k of Object.keys(v)) {
          if (/^(_|\\$|on[A-Z]|react|context|store|state|services)/.test(k)) continue
          const x = v[k]
          if (typeof x === 'string' || typeof x === 'number') out.push(String(x))
          else if (typeof x === 'object') push(x, d + 1)
        }
      }
      push(subject)
      return out.join(' ').toLowerCase()
    }
    async function api(path, options) {
      const r = await fetch(API + path, { credentials: 'same-origin', ...(options || {}) })
      let data = null
      try { data = await r.json() } catch { /* ignore */ }
      if (!r.ok || (data && data.ok === false)) {
        const err = new Error((data && (data.detail || data.error)) || `HTTP ${r.status}`)
        err.status = r.status
        throw err
      }
      return data
    }
    function SetupPanel(props) {
      const subjectTextValue = React.useMemo(() => subjectText(props && props.subject), [props && props.subject])
      const [data, setData] = React.useState(null)
      const [loadError, setLoadError] = React.useState('')
      const [busyId, setBusyId] = React.useState('')
      const [job, setJob] = React.useState(null)
      const [actionError, setActionError] = React.useState('')
      const [sentence, setSentence] = React.useState('你好呀，我是大肥鱼，库...')
      const [speakMsg, setSpeakMsg] = React.useState('')
      const [playing, setPlaying] = React.useState('')
      const audioRef = React.useRef(null)
      const aliveRef = React.useRef(true)
      React.useEffect(() => () => { aliveRef.current = false }, [])
      const refresh = React.useCallback(async () => {
        try {
          const res = await api('/status')
          if (!aliveRef.current) return
          setData(res)
          setLoadError('')
        } catch (e) {
          if (aliveRef.current) setLoadError(String(e && e.message || e))
        }
      }, [])
      React.useEffect(() => {
        refresh()
        const t = setInterval(refresh, job ? 1200 : 4000)
        return () => clearInterval(t)
      }, [refresh, job])
      const playUrl = React.useCallback((url, label) => {
        setPlaying(label || '')
        setSpeakMsg('')
        if (audioRef.current) {
          audioRef.current.pause()
          audioRef.current.src = url
          audioRef.current.play().catch((e) => setSpeakMsg(`播放失败：${e && e.message || e}`))
        }
      }, [])
      const install = async (id) => {
        setBusyId(id)
        setActionError('')
        try {
          const res = await api('/install', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) })
          setJob(res.job)
          const poll = async () => {
            try {
              const r = await api(`/job?id=${encodeURIComponent(res.job.id)}`)
              if (!aliveRef.current) return
              setJob(r.job)
              if (r.job.state === 'done' || r.job.state === 'error') {
                setBusyId('')
                if (r.job.state === 'done') await refresh()
                else setActionError(r.job.error || '安装失败')
              } else {
                setTimeout(poll, 700)
              }
            } catch (e) {
              if (aliveRef.current) { setBusyId(''); setActionError(String(e && e.message || e)) }
            }
          }
          setTimeout(poll, 500)
        } catch (e) {
          setBusyId('')
          setActionError(String(e && e.message || e))
        }
      }
      const cancel = async () => {
        if (!job) return
        try { await api('/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: job.id }) }) } catch { /* ignore */ }
        setBusyId('')
      }
      const speak = async () => {
        setActionError('')
        try {
          const res = await api('/speak', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: sentence }) })
          setSpeakMsg(res.note || '')
          playUrl(res.audioUrl, 'speak')
        } catch (e) {
          setSpeakMsg(`试听失败：${e && e.message || e}`)
        }
      }
      // 只在套件自己的详情页显示；其它插件的设置页不受影响。
      if (!subjectTextValue.includes('dsh-companion-suite') && !subjectTextValue.includes('companion-suite')) return null
      if (loadError && !data) return h('div', { className: 'css-panel' }, h('p', { className: 'css-err' }, `运行环境体检加载失败：${loadError}`))
      if (!data) return h('div', { className: 'css-panel' }, h('p', { className: 'css-sub' }, '正在体检运行环境…'))
      const s = data.summary || { ready: 0, total: 0 }
      const active = job && (job.state === 'queued' || job.state === 'running' || job.state === 'installing')
      const pct = job && job.total > 0 ? Math.min(100, Math.round(job.received * 100 / job.total)) : 0
      return h('div', { className: 'css-panel' },
        h('div', { className: 'css-head' },
          h('div', null,
            h('h3', { className: 'css-title' }, '运行环境与语音试听'),
            h('p', { className: 'css-sub' }, '缺什么列什么：能自动补的一键下载；大引擎来自官方上游，不转存、不冒充。')),
          h('button', { className: 'css-btn', onClick: refresh, disabled: !!busyId }, '重新体检'),
        ),
        h('div', { className: 'css-card' },
          h('div', { className: 'css-name' }, `已就绪 ${s.ready}/${s.total}${s.missing && s.missing.length ? ` · 缺少 ${s.missing.length} 项` : ' · 全部就绪'}`),
          h('p', { className: 'css-sub' }, `本机组件目录：${data.root || ''}`),
          actionError ? h('p', { className: 'css-err' }, `操作失败：${actionError}`) : null,
          (data.components || []).map((c) => {
            const isBusy = busyId === c.id && active
            return h('div', { key: c.id, className: 'css-row' },
              h('div', { style: { flex: '1 1 auto', minWidth: 0 } },
                h('div', { className: 'css-name' }, c.name),
                h('p', { className: 'css-desc' }, c.description),
                h('div', { className: 'css-meta' },
                  h('span', { className: c.ready ? 'css-ok' : 'css-warn' }, c.ready ? '● 已就绪' : '○ 缺失'),
                  c.sizeBytes ? h('span', null, fmtSize(c.sizeBytes)) : null,
                  c.sourceNote ? h('span', null, c.sourceNote) : null,
                  c.sourceUrl ? h('a', { className: 'css-link', href: c.sourceUrl, target: '_blank', rel: 'noreferrer' }, '来源说明 ↗') : null,
                ),
                c.detail && !c.ready ? h('p', { className: 'css-sub', style: { marginTop: 3, wordBreak: 'break-all' } }, c.detail) : null,
              ),
              h('div', { className: 'css-actions' },
                c.ready
                  ? h('span', { className: 'css-ok', style: { fontSize: 12 } }, c.kind === 'external' ? '服务在线' : '已安装')
                  : c.canDownload
                    ? h('button', { className: 'css-btn primary', disabled: !!busyId, onClick: () => install(c.id) }, isBusy ? '安装中…' : '一键下载')
                    : h('span', { className: 'css-warn', style: { fontSize: 12 } }, '需上游安装'),
                isBusy && job && job.componentId === c.id ? [
                  h('div', { key: 'bar', className: 'css-bar' }, h('i', { style: { width: `${pct}%` } })),
                  h('span', { key: 'txt', className: 'css-meta' }, `${pct}% · ${job.state === 'installing' ? '解压安装' : '下载中'}`),
                  h('button', { key: 'cancel', className: 'css-btn', onClick: cancel }, '取消'),
                ] : null,
              ),
            )
          }),
        ),
        h('div', { className: 'css-card css-voices' },
          h('div', { className: 'css-name' }, '试听与语音验证'),
          h('p', { className: 'css-desc' }, '先用内置示例确认扬声器和语音链路能出声；换成真人的聊天回复时由自动朗读接管。'),
          h('div', { className: 'css-voice-row' },
            (data.demoVoices || []).map((v) => h('button', {
              key: v.id, className: 'css-btn', disabled: !v.ready,
              onClick: () => playUrl(v.audioUrl, v.id),
            }, `▶ ${v.name}：${v.text}`)),
          ),
          h('div', { className: 'css-voice-row' },
            h('input', {
              className: 'css-input', value: sentence, maxLength: 80,
              onChange: (e) => setSentence(e.target.value),
              placeholder: '写一句想听大肥鱼说的话',
            }),
            h('button', { className: 'css-btn primary', onClick: speak }, '让大肥鱼说一句'),
          ),
          speakMsg ? h('p', { className: 'css-msg' }, speakMsg) : null,
          h('audio', { ref: audioRef, className: 'css-audio', controls: true, onEnded: () => setPlaying(''), src: '' }),
          h('p', { className: 'css-msg' }, playing ? '正在播放试听…' : '试听提示：点击按钮即可播放；若听不到，先检查系统音量与默认扬声器。'),
        ),
      )
    }
    const inject = ['slots']
    function apply(ctx) {
      ctx.effect(() => installStyle(), 'dsh-companion-suite-setup: 面板样式')
      const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots
      if (!slots || typeof slots.inject !== 'function') return
      slots.inject('plugins.bundle.settings', () =>
        slots.register({ name: 'plugins.bundle.settings', id: 'companion-suite-setup', order: 30 }, SetupPanel),
      )
    }
    return { inject, apply }
  },
})
