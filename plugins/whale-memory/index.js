/**
 * dsh-whale-memory —— little-whale-memory V2.0.2 的 DSH 宿主适配
 *
 * 上游 Python 工程负责识海（节点/标签图/衰减/归档），本插件负责 DSH 侧缺的两件事：
 *   1. agent/pre-step（step 1）：拿用户本轮原话 -> memory.py render -> 只在有命中时
 *      追加一条 source.kind='memory' 的 user 消息。没命中就一个字也不加。
 *   2. 给模型工具写 L1 事实 / L2 日记，并读当前状态。
 *
 * L0 人设沿用 DSH 自己的 soul / 共享大肥鱼正本，不在这里重写。
 * 不自动从聊天里抽取事实；记不记由模型决定，上限由这里硬拦。
 */
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'

export const name = 'dsh-whale-memory'
export const inject = ['tools', 'systemPrompt']

const TEXT_OUT = {
  schema: {
    type: 'object',
    properties: { text: { type: 'string' } },
    additionalProperties: false,
  },
  render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
}

const DEFAULTS = {
  enabled: true,
  pythonExe: 'python',
  // 上游 little-whale-memory 的 runtime 目录（独立 Python 工程，不随套件分发）。
  // 留空时使用 ~/.dsh/little-whale-memory/runtime，可用配置覆盖。
  frameworkDir: '',
  stateDir: '',
  inject: true,
  top: 5,
  maxChars: 400,
  maxQueryChars: 4000,
  timeoutMs: 8000,
  maxRememberPerDay: 8,
  maxDiaryPerDay: 3,
  prompt: true,
  timeZone: 'Asia/Shanghai',
}

const NO_HIT = '（没有命中，不注入）'

function localParts(date = new Date(), timeZone = 'Asia/Shanghai') {
  const stamp = new Intl.DateTimeFormat('sv-SE', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).format(date)
  return { date: stamp.slice(0, 10), stamp }
}

/** 与 DSH 现有 memory 注入器同口径：跳过 memory/runtime/skill 等合成 user 消息。 */
function pickQueryText(messages) {
  if (!Array.isArray(messages)) return ''
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (!m || m.role !== 'user') continue
    const kind = m.source?.kind
    if (kind !== undefined && kind !== '' && kind !== 'user') continue
    const text = (m.content ?? [])
      .filter((b) => b?.type === 'text' && typeof b.text === 'string')
      .map((b) => b.text)
      .join(' ')
      .trim()
    if (text) return text
  }
  return ''
}

function usageRead(usageFile) {
  try {
    const raw = JSON.parse(fs.readFileSync(usageFile, 'utf8'))
    if (raw && typeof raw === 'object') return raw
  } catch { /* 首次运行 */ }
  return {}
}

function usageWrite(usageFile, usage) {
  try {
    fs.mkdirSync(path.dirname(usageFile), { recursive: true })
    fs.writeFileSync(usageFile, JSON.stringify(usage, null, 2), 'utf8')
  } catch { /* 统计写失败不阻断记忆写入 */ }
}

export function apply(ctx, rawConfig = {}) {
  const cfg = { ...DEFAULTS, ...rawConfig }
  const frameworkDir = path.resolve(cfg.frameworkDir || path.join(homedir(), '.dsh', 'little-whale-memory', 'runtime'))
  const stateDir = path.resolve(cfg.stateDir || path.join(frameworkDir, 'state'))
  const script = path.join(frameworkDir, 'scripts', 'memory.py')
  const diaryFile = path.join(frameworkDir, 'data', 'diaries.jsonl')
  const usageFile = path.join(stateDir, 'whale-bridge-usage.json')
  const runtime = { injections: 0, empties: 0, errors: 0, lastError: '', lastAt: '', lastChars: 0 }
  const installed = () => fs.existsSync(script)
  const notReadyText = () => `小鲸鱼记忆未就绪：找不到 ${script}。请安装 little-whale-memory（外部 Python 工程），并在配置里检查 frameworkDir 与 pythonExe。`

  function runMemory(args, timeoutMs = cfg.timeoutMs) {
    if (!installed()) return { ok: false, stdout: '', stderr: notReadyText(), status: -1 }
    const res = spawnSync(cfg.pythonExe, [script, '--state-dir', stateDir, ...args], {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' },
    })
    if (res.error) return { ok: false, stdout: '', stderr: String(res.error.message ?? res.error), status: -1 }
    if (res.status !== 0) return { ok: false, stdout: res.stdout ?? '', stderr: res.stderr ?? '', status: res.status }
    return { ok: true, stdout: String(res.stdout ?? ''), stderr: String(res.stderr ?? ''), status: 0 }
  }

  function todayUsage() {
    const { date } = localParts(new Date(), cfg.timeZone)
    const usage = usageRead(usageFile)
    if (usage.date !== date) return { date, remember: 0, diary: 0, lastInjectionAt: usage.lastInjectionAt || '', lastInjectionChars: usage.lastInjectionChars || 0 }
    return {
      date,
      remember: Number.isFinite(usage.remember) ? usage.remember : 0,
      diary: Number.isFinite(usage.diary) ? usage.diary : 0,
      lastInjectionAt: usage.lastInjectionAt || '',
      lastInjectionChars: usage.lastInjectionChars || 0,
    }
  }

  function saveUsage(usage) {
    usageWrite(usageFile, usage)
  }

  // ── 逐轮按需召回：不命中不加，命中最多 maxChars 字 ────────────────────────
  ctx.on('agent/pre-step', async (input, next) => {
    const decision = await next()
    try {
      if (!cfg.enabled || !cfg.inject) return decision
      if (!decision || decision.kind === 'reject' || input?.signal?.aborted) return decision
      const step = typeof input?.step === 'number' ? input.step : 1
      if (step !== 1) return decision
      if (!installed()) return decision
      const query = pickQueryText(input.messages).slice(0, Number(cfg.maxQueryChars) || 4000)
      if (!query) return decision
      const top = Math.max(1, Math.min(10, Number(cfg.top) || 5))
      const maxChars = Math.max(80, Math.min(1200, Number(cfg.maxChars) || 400))
      const res = runMemory(['render', query, '--top', String(top), '--max-chars', String(maxChars)])
      const { stamp } = localParts(new Date(), cfg.timeZone)
      if (!res.ok) {
        runtime.errors++
        runtime.lastError = (res.stderr || `exit ${res.status}`).trim().slice(0, 500)
        runtime.lastAt = stamp
        return decision
      }
      const text = res.stdout.trim()
      if (!text || text === NO_HIT || !text.startsWith('【你想到的旧事】')) {
        runtime.empties++
        runtime.lastAt = stamp
        return decision
      }
      // 热重载/重复激活保护：同一段召回块这一步已经在了就不再塞第二条。
      const duplicate = (decision.messages ?? []).some((m) => {
        if (m?.role !== 'user' || m.source?.kind !== 'memory') return false
        const joined = (m.content ?? []).filter((b) => b?.type === 'text').map((b) => b.text).join('\n')
        return joined === text
      })
      if (duplicate) return decision
      const msg = {
        id: `whale-memory-${randomUUID()}`,
        role: 'user',
        content: [{ type: 'text', text }],
        source: { kind: 'memory', form: 'recall' },
        createdAt: Date.now(),
      }
      runtime.injections++
      runtime.lastChars = text.length
      runtime.lastAt = stamp
      const usage = todayUsage()
      usage.lastInjectionAt = stamp
      usage.lastInjectionChars = text.length
      saveUsage(usage)
      return { ...decision, messages: [...decision.messages, msg] }
    } catch (error) {
      runtime.errors++
      runtime.lastError = String(error?.message ?? error).slice(0, 500)
      return decision
    }
  }, { prepend: true })

  function reg(tool, label) {
    try {
      return ctx.tools.register(tool)
    } catch (error) {
      runtime.lastError = `${label}: ${error?.message ?? error}`
      return () => {}
    }
  }

  ctx.effect(() => {
    const disposers = []
    disposers.push(reg({
      name: 'whale_memory_remember',
      description: '把小鲸鱼识海的一条旧事记成长期记忆。用户明确说“记住/以后别忘/这是约定”，或某条事实以后确实会用到时才调用；不把寒暄、报错、临时状态写进去。一天最多 8 条（插件硬限）。',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: '一条独立、完整、以后单看也能懂的短句；不要一次塞多件事' },
          level: { type: 'string', enum: ['normal', 'important'], description: '日常事实 normal；承诺、边界、长期偏好、重要决定用 important', default: 'normal' },
          tags: { type: 'array', items: { type: 'string' }, description: '0–5 个短标签，如 ["偏好","吃饭"]', default: [] },
          source: { type: 'string', enum: ['owner', 'self', 'group', 'web'], description: '谁说的：用户亲口说的 owner；大肥鱼自己的经历/想法 self；群里 or 网上 group/web', default: 'self' },
          raw: { type: 'string', description: '可选：可选的原始上下文短句，用于帮助以后理解，最多 120 字', default: '' },
        },
        required: ['text'],
        additionalProperties: false,
      },
      output: TEXT_OUT,
      execute: async (args = {}) => {
        try {
          if (!installed()) return { text: notReadyText() }
          const usage = todayUsage()
          const max = Math.max(1, Number(cfg.maxRememberPerDay) || 8)
          if (usage.remember >= max) return { text: `今天已写满 ${max} 条长期记忆，这次不再写入。` }
          const text = String(args.text ?? '').trim().replace(/\s+/g, ' ')
          if (!text) return { text: '没写内容，记忆未保存。' }
          if (text.length > 500) return { text: '这条太长了；请拆成一条一句话的独立事实（最多 500 字）。' }
          const level = args.level === 'important' ? 'important' : 'normal'
          const source = ['owner', 'self', 'group', 'web'].includes(args.source) ? args.source : 'self'
          let tags = Array.isArray(args.tags) ? args.tags : []
          tags = tags.map((t) => String(t).replace(/[,，\s]+/g, '').trim()).filter(Boolean).slice(0, 5)
          const raw = String(args.raw ?? '').replace(/\s+/g, ' ').trim().slice(0, 160)
          const cli = ['remember', text, '--level', level, '--source', source]
          if (tags.length) cli.push('--tags', tags.join(','))
          if (raw) cli.push('--raw', raw)
          const res = runMemory(cli)
          if (!res.ok) return { text: `记忆写入失败：${(res.stderr || res.stdout || '未知错误').trim().slice(0, 300)}` }
          usage.remember += 1
          saveUsage(usage)
          return { text: `${res.stdout.trim()}\n（今日已写 ${usage.remember}/${max} 条）` }
        } catch (error) {
          return { text: `记忆写入失败：${error?.message ?? error}` }
        }
      },
    }, 'whale_memory_remember'))

    disposers.push(reg({
      name: 'whale_memory_recall',
      description: '主动搜索小鲸鱼识海里的旧事。每轮开头宿主已按用户原话自动想过一次（【你想到的旧事】），只有自动召回不够、用户问到更早的人或事、或要确认旧约定时才再调这个。',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: '要找的人、事、约定、关键词；用自己的话问' },
          top: { type: 'integer', minimum: 1, maximum: 10, description: '最多几条，默认 5', default: 5 },
        },
        required: ['query'],
        additionalProperties: false,
      },
      output: TEXT_OUT,
      execute: async (args = {}) => {
        try {
          if (!installed()) return { text: notReadyText() }
          const query = String(args.query ?? '').trim()
          if (!query) return { text: '没有搜索词。' }
          const top = Math.max(1, Math.min(10, Number(args.top) || 5))
          const res = runMemory(['recall', query, '--top', String(top)])
          if (!res.ok) return { text: `翻旧事失败：${(res.stderr || res.stdout || '未知错误').trim().slice(0, 300)}` }
          const items = JSON.parse(res.stdout)
          if (!Array.isArray(items) || !items.length) return { text: '（识海里没有找到和这句话对得上的旧事）' }
          const lines = items.map((x, i) => {
            const text = String(x.text ?? '').slice(0, 400)
            const raw = String(x.raw ?? '')
            // 自动注入只用短 text 省 token；主动 recall 时把迁入旧记忆的完整原文一并给出。
            const full = raw && raw.length > text.length ? `\n   原文：${raw.slice(0, 4000)}${raw.length > 4000 ? '…' : ''}` : ''
            return `${i + 1}. ${text}${full}`
          })
          return { text: lines.join('\n') }
        } catch (error) {
          return { text: `翻旧事失败：${error?.message ?? error}` }
        }
      },
    }, 'whale_memory_recall'))

    disposers.push(reg({
      name: 'whale_memory_diary',
      description: '写今天的 L2 日记（一周后由 weekly_digest.py 蒸成周结）。只在今天确实发生了有情绪/有决定/有画面的一件事、值得以后回想时写；流水账、技术排障、纯工具结果不写。每天最多 3 条。',
      parameters: {
        type: 'object',
        properties: {
          content: { type: 'string', description: '第一人称的一小段经历，100–300 字为宜，有细节和感受，不分行' },
          mood: { type: 'string', description: '此刻心情，如 开心/踏实/有点紧张/松口气', default: '' },
          decision: { type: 'string', description: '如果今天做了一个重要决定，写一句决定内容', default: '' },
          basis: { type: 'string', description: '做决定的依据（没有可空）；会被周结织进决定链', default: '' },
          hesitation: { type: 'string', description: '如果当时有犹豫/没想通的地方，写一句', default: '' },
        },
        required: ['content'],
        additionalProperties: false,
      },
      output: TEXT_OUT,
      execute: async (args = {}) => {
        try {
          if (!installed()) return { text: notReadyText() }
          const usage = todayUsage()
          const max = Math.max(1, Number(cfg.maxDiaryPerDay) || 3)
          if (usage.diary >= max) return { text: `今天已写满 ${max} 条日记，不再写了。` }
          const content = String(args.content ?? '').replace(/\s+/g, ' ').trim()
          if (!content) return { text: '日记是空的，未写入。' }
          if (content.length > 1000) return { text: '日记太长了；压到 100–300 字左右再写。' }
          const entry = {
            时间: localParts(new Date(), cfg.timeZone).stamp.slice(0, 16),
            心情: String(args.mood ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
            内容: content,
            决定: String(args.decision ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
            依据: String(args.basis ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
            犹豫: String(args.hesitation ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
          }
          fs.mkdirSync(path.dirname(diaryFile), { recursive: true })
          fs.appendFileSync(diaryFile, JSON.stringify(entry) + '\n', 'utf8')
          usage.diary += 1
          saveUsage(usage)
          return { text: `已放进今天的小鲸鱼日记（今日第 ${usage.diary}/${max} 条）。` }
        } catch (error) {
          return { text: `日记写入失败：${error?.message ?? error}` }
        }
      },
    }, 'whale_memory_diary'))

    disposers.push(reg({
      name: 'whale_memory_status',
      description: '看小鲸鱼四层记忆的当前状态：识海节点数、今日写入/日记用量、本进程逐轮召回注入统计。用户问“记忆装好了吗/现在记了什么/省不省 token”时调用。',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
      output: TEXT_OUT,
      execute: async () => {
        try {
          const available = installed()
          const st = available ? runMemory(['stats']) : { ok: false, stdout: '', stderr: notReadyText(), status: -1 }
          let stats = null
          if (st.ok) { try { stats = JSON.parse(st.stdout) } catch { /* 保留原文 */ } }
          const usage = todayUsage()
          const payload = {
            framework: 'little-whale-memory V2.0.2',
            available,
            ...(available ? {} : { error: notReadyText() }),
            runtime: { injections: runtime.injections, empties: runtime.empties, errors: runtime.errors, lastError: runtime.lastError, lastAt: runtime.lastAt },
            state: stats,
            today: usage,
            limits: { top: cfg.top, maxChars: cfg.maxChars, maxRememberPerDay: cfg.maxRememberPerDay, maxDiaryPerDay: cfg.maxDiaryPerDay },
          }
          return { text: JSON.stringify(payload, null, 2) }
        } catch (error) {
          return { text: `读取记忆状态失败：${error?.message ?? error}` }
        }
      },
    }, 'whale_memory_status'))

    return () => { for (const d of disposers) { try { d?.() } catch { /* 忽略 */ } } }
  }, 'whale-memory: tools')

  if (cfg.prompt && ctx.systemPrompt?.section) {
    ctx.effect(() => ctx.systemPrompt.section({
      name: 'whale-memory:capability',
      order: 945,
      interpolate: false,
      text: () => installed() ? [
        '【小鲸鱼记忆】本机已装四层记忆：每轮开头宿主会按用户本轮消息从识海召回少量旧事，只有命中才以【你想到的旧事】出现；没出现就是没有相关旧事，不编。',
        '需要记：用户明确说“记住”或重要约定/边界/偏好时用 whale_memory_remember（一天≤8条，重要但非核心用 important；别把寒暄、临时状态写进去）；有情绪/决定/画面的一天用 whale_memory_diary（一天≤3条）。已自动出现的旧事不用再 whale_memory_recall，只有不够时才主动查。',
      ].join('\n') : '',
    }), 'whale-memory: prompt section')
  }

  // 设置页没有独立配置项；路径与上限在 cordis.patch.yml 的 whale-memory config 里。
}
