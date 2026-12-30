#!/usr/bin/env node
/**
 * coopanion-mute-gate —— 可选的桌宠语音「静音闸门」补丁（opt-in，默认只检查不写）。
 *
 * 背景：带定制语音输入层的 @takboo/dsh-coopanion 若在静音/稳态底噪下仍把整段 PCM 交给
 * 带热词偏置的本地识别器（Qwen3-ASR），模型可能照着热词编出一整串话并误发送。
 * 本脚本给外部桌宠包的 desktop/voice/asr.cjs 与 desktop/main.cjs 补上：
 *   1) analyzeSpeech(pcm)：20ms 帧 RMS + 10 百分位噪底 + 阈值 max(0.003, 噪底×3)，
 *      超阈值累计 ≥120ms 才算有人声；
 *   2) transcribe() 在加载模型/识别之前，对人声闸门不通过的音频直接返回 ''；
 *   3) main.cjs 的 finalizeLocalVoice() 在提交识别前跑同一闸门，静音直接语音失败
 *      （code='silence'），不再进入 submitting/识别/发送链路。
 *
 * 用法：
 *   node scripts/coopanion-mute-gate.mjs [--package <@takboo/dsh-coopanion 包目录>] [--json]
 *      只检查并报告状态，不写任何文件（默认模式）。
 *   node scripts/coopanion-mute-gate.mjs --package <目录> --apply [--dry-run]
 *      写入补丁；每个文件写前备份为 <文件名>.dfy-mute-gate.bak。--dry-run 只报告会改什么。
 *   node scripts/coopanion-mute-gate.mjs --package <目录> --revert [--dry-run]
 *      从 .dfy-mute-gate.bak 还原并移除备份。
 *
 * 说明：官方 npm 版 @takboo/dsh-coopanion 并没有 desktop/voice 定制语音层，本脚本会如实报
 * unsupported 并且不写任何文件；它只服务自建/定制的语音层副本，也不会自动修改 DSH profile。
 * 许可证：MIT（dsh-companion-suite contributors）。
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

export const MARKER = 'dfy-companion mute gate'
export const BACKUP_SUFFIX = '.dfy-mute-gate.bak'

const ASR_CONST_ANCHOR = 'const SAMPLE_RATE = 16000;\n'
const ASR_FUNC_ANCHOR = 'async function transcribe(pcm, { sampleRate = SAMPLE_RATE } = {}) {\n'
const ASR_TRANSCRIBE_ANCHOR = "  const samples = pcm16ToFloat32(pcm);\n  if (!samples.length) return '';\n  const { recognizer } = await ensureRecognizer();\n"
const MAIN_ANCHOR = "  const pcm = localVoice.pcmParts.length === 1 ? localVoice.pcmParts[0] : Buffer.concat(localVoice.pcmParts, bytes);\n  localVoice.pcmParts = []; localVoice.phase = 'submitting';\n"

const ASR_CONST_BLOCK =
  `// ${MARKER}: 静音/底噪闸门参数（20ms 帧；低于阈值不送识别器）\n` +
  'const FRAME_SAMPLES = SAMPLE_RATE / 50; // 20 ms\n' +
  'const MIN_ACTIVE_MS = 120;\n' +
  'const MIN_SPEECH_RMS = 0.003;\n' +
  'const NOISE_FLOOR_MULTIPLIER = 3;\n' +
  'const NOISE_FLOOR_PERCENTILE = 0.1;\n'

const ASR_FUNC_BLOCK = `// ${MARKER}: 20ms 帧 RMS + 10 百分位噪底；至少 120ms 明显高于阈值才算有人声。\n` +
`function analyzeSpeech(pcm) {
  const samples = pcm16ToFloat32(pcm);
  if (!samples.length) {
    return { hasSpeech: false, durationMs: 0, activeMs: 0, peakRms: 0, peakFrameRms: 0, noiseFloorRms: 0, thresholdRms: MIN_SPEECH_RMS };
  }
  const frames = [];
  let peakRms = 0;
  for (let start = 0; start < samples.length; start += FRAME_SAMPLES) {
    const end = Math.min(start + FRAME_SAMPLES, samples.length);
    let sum = 0;
    for (let i = start; i < end; i++) {
      const sample = samples[i];
      sum += sample * sample;
      const magnitude = Math.abs(sample);
      if (magnitude > peakRms) peakRms = magnitude;
    }
    frames.push({ rms: Math.sqrt(sum / (end - start)), durationMs: (end - start) * 1000 / SAMPLE_RATE });
  }
  const sorted = frames.map(frame => frame.rms).sort((a, b) => a - b);
  const percentileIndex = Math.floor((sorted.length - 1) * NOISE_FLOOR_PERCENTILE);
  const noiseFloorRms = sorted[percentileIndex];
  const thresholdRms = Math.max(MIN_SPEECH_RMS, noiseFloorRms * NOISE_FLOOR_MULTIPLIER);
  let activeMs = 0;
  let peakFrameRms = 0;
  for (const frame of frames) {
    if (frame.rms > thresholdRms) activeMs += frame.durationMs;
    if (frame.rms > peakFrameRms) peakFrameRms = frame.rms;
  }
  const round = value => Number(value.toFixed(6));
  const durationMs = samples.length * 1000 / SAMPLE_RATE;
  return {
    hasSpeech: activeMs + 1e-9 >= MIN_ACTIVE_MS,
    durationMs: round(durationMs),
    activeMs: round(activeMs),
    peakRms: round(peakRms),
    peakFrameRms: round(peakFrameRms),
    noiseFloorRms: round(noiseFloorRms),
    thresholdRms: round(thresholdRms),
  };
}

`

const ASR_TRANSCRIBE_PATCHED =
  "  const samples = pcm16ToFloat32(pcm);\n  if (!samples.length) return '';\n  if (!analyzeSpeech(pcm).hasSpeech) return ''; // " + MARKER + "\n  const { recognizer } = await ensureRecognizer();\n"

const ASR_EXPORT_PATCHED = 'module.exports = { SAMPLE_RATE, transcribe, ensureRecognizer, analyzeSpeech };\n'
const ASR_EXPORT_RE = /^module\.exports = \{([^}\n]*)\};[ \t]*$/m

function hasPatchedAsrExport(text) {
  return /^module\.exports = \{[^}\n]*\banalyzeSpeech\b[^}\n]*\};[ \t]*$/m.test(text)
}

function patchAsrExport(text) {
  if (hasPatchedAsrExport(text)) return text
  const match = text.match(ASR_EXPORT_RE)
  if (!match) throw new Error('找不到锚点（asr.cjs 导出）：该文件不是预期的语音层版本，未修改')
  const names = match[1].split(',').map((s) => s.trim()).filter(Boolean)
  if (!names.includes('transcribe') || !names.includes('ensureRecognizer')) {
    throw new Error('找不到锚点（asr.cjs 导出）：导出表里缺少 transcribe/ensureRecognizer，未修改')
  }
  const replacement = `module.exports = { ${[...names, 'analyzeSpeech'].join(', ')} };`
  return text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length)
}

const MAIN_PATCHED = `  const speech = localAsr.analyzeSpeech(pcm); // ${MARKER}
  if (!speech.hasSpeech) {
    voiceLog('silence-skip', { captureId, durationMs: speech.durationMs, activeMs: speech.activeMs,
      noiseFloorRms: speech.noiseFloorRms, thresholdRms: speech.thresholdRms, peakRms: speech.peakRms });
    voiceFail('没听清，再说一次？', 'silence', captureId);
    return;
  }
  localVoice.phase = 'submitting';
`

function readSource(file) {
  const raw = fs.readFileSync(file, 'utf8')
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const text = raw.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '')
  return { text, eol, bom: raw.startsWith('\uFEFF') }
}

function writeSource(file, text, eol, bom) {
  const out = (bom ? '\uFEFF' : '') + text.replace(/\n/g, eol)
  const tmp = `${file}.dfy-mute-gate.tmp-${process.pid}`
  fs.writeFileSync(tmp, out, 'utf8')
  fs.renameSync(tmp, file)
}

function replaceOnce(text, anchor, replacement, label) {
  const first = text.indexOf(anchor)
  if (first < 0) throw new Error(`找不到锚点（${label}）：该文件不是预期的语音层版本，未修改`)
  if (text.indexOf(anchor, first + anchor.length) >= 0) throw new Error(`锚点不唯一（${label}）：该文件不是预期的语音层版本，未修改`)
  return text.slice(0, first) + replacement + text.slice(first + anchor.length)
}

/** 对 asr 源码（LF）打补丁；失败抛错。 */
export function patchAsrText(text) {
  let out = text
  if (!out.includes(ASR_CONST_BLOCK)) out = replaceOnce(out, ASR_CONST_ANCHOR, ASR_CONST_ANCHOR + ASR_CONST_BLOCK, 'asr.cjs 常量')
  if (!out.includes(ASR_FUNC_BLOCK)) out = replaceOnce(out, ASR_FUNC_ANCHOR, ASR_FUNC_BLOCK + ASR_FUNC_ANCHOR, 'asr.cjs analyzeSpeech')
  if (!out.includes('if (!analyzeSpeech(pcm).hasSpeech) return \'\';')) {
    out = replaceOnce(out, ASR_TRANSCRIBE_ANCHOR, ASR_TRANSCRIBE_PATCHED, 'asr.cjs transcribe')
  }
  out = patchAsrExport(out)
  return out
}

/** 对 main 源码（LF）打补丁；失败抛错。 */
export function patchMainText(text) {
  if (text.includes(`localAsr.analyzeSpeech(pcm); // ${MARKER}`)) return text
  const replacement =
    '  const pcm = localVoice.pcmParts.length === 1 ? localVoice.pcmParts[0] : Buffer.concat(localVoice.pcmParts, bytes);\n' +
    '  localVoice.pcmParts = [];\n' +
    MAIN_PATCHED
  return replaceOnce(text, MAIN_ANCHOR, replacement, 'main.cjs finalizeLocalVoice')
}

function asrState(text) {
  const marker = text.includes(MARKER)
  const full = marker &&
    text.includes('if (!analyzeSpeech(pcm).hasSpeech) return \'\';') &&
    text.includes('function analyzeSpeech(pcm)') &&
    hasPatchedAsrExport(text)
  let compatible = true
  let reason = ''
  if (!full) {
    try {
      const candidate = patchAsrText(text)
      compatible = candidate.includes('function analyzeSpeech(pcm)') && hasPatchedAsrExport(candidate)
    } catch (error) {
      compatible = false
      reason = String(error?.message ?? error)
    }
  }
  return { patched: full, marker, compatible, reason }
}

function mainState(text) {
  const marker = text.includes(MARKER)
  const full = marker && text.includes(`const speech = localAsr.analyzeSpeech(pcm); // ${MARKER}`)
  let compatible = true
  let reason = ''
  if (!full) {
    try {
      patchMainText(text)
    } catch (error) {
      compatible = false
      reason = String(error?.message ?? error)
    }
  }
  return { patched: full, marker, compatible, reason }
}

function inspectPackage(packageDir) {
  const dir = path.resolve(packageDir)
  const files = {
    asr: path.join(dir, 'desktop', 'voice', 'asr.cjs'),
    main: path.join(dir, 'desktop', 'main.cjs'),
  }
  const report = { packageDir: dir, status: '', files: {}, errors: [] }
  for (const [key, file] of Object.entries(files)) {
    const info = { path: file, exists: fs.existsSync(file), backup: fs.existsSync(file + BACKUP_SUFFIX) }
    if (info.exists) {
      try {
        const { text, eol, bom } = readSource(file)
        Object.assign(info, { eol, bom }, key === 'asr' ? asrState(text) : mainState(text))
      } catch (error) {
        info.readError = String(error?.message ?? error)
      }
    }
    report.files[key] = info
  }
  const a = report.files.asr
  const m = report.files.main
  if (!a.exists || !m.exists) {
    report.status = 'unsupported'
    report.errors.push('这个包没有 desktop/voice/asr.cjs 或 desktop/main.cjs：官方 npm 版通常不含定制语音输入层，无需（也无法）打补丁')
  } else if (a.readError || m.readError) {
    report.status = 'incompatible'
    report.errors.push(a.readError || m.readError)
  } else if (a.patched && m.patched) {
    report.status = 'patched'
  } else if ((a.marker && !a.patched) || (m.marker && !m.patched)) {
    report.status = 'incomplete'
    report.errors.push('检测到补丁标记但内容不完整，拒绝自动覆盖；请先恢复备份或检查文件')
  } else if (a.compatible && m.compatible) {
    report.status = 'patchable'
  } else {
    report.status = 'incompatible'
    if (a.reason) report.errors.push(a.reason)
    if (m.reason) report.errors.push(m.reason)
  }
  return report
}

function backupFile(file) {
  const bak = file + BACKUP_SUFFIX
  if (!fs.existsSync(bak)) fs.copyFileSync(file, bak)
  return bak
}

function applyPatch(packageDir, dryRun) {
  const report = inspectPackage(packageDir)
  if (report.status === 'patched') return { ...report, changed: [] }
  if (report.status !== 'patchable') {
    const err = new Error(report.errors[0] || `当前状态 ${report.status}，无法打补丁`)
    err.report = report
    throw err
  }
  const changes = []
  for (const key of ['asr', 'main']) {
    const file = report.files[key].path
    const src = readSource(file)
    const next = key === 'asr' ? patchAsrText(src.text) : patchMainText(src.text)
    if (next !== src.text) changes.push({ key, file, next, src })
  }
  if (dryRun) {
    return { ...report, status: 'patchable', dryRun: true, changed: changes.map((c) => c.file) }
  }
  for (const c of changes) backupFile(c.file)
  for (const c of changes) writeSource(c.file, c.next, c.src.eol, c.src.bom)
  return { ...report, status: 'patched', changed: changes.map((c) => c.file), backups: changes.map((c) => c.file + BACKUP_SUFFIX) }
}

function revertPatch(packageDir, dryRun) {
  const report = inspectPackage(packageDir)
  const changed = []
  const missing = []
  for (const key of ['asr', 'main']) {
    const info = report.files[key]
    const bak = info.path + BACKUP_SUFFIX
    if (info.backup) {
      if (!dryRun) {
        const bakSrc = readSource(bak)
        writeSource(info.path, bakSrc.text, bakSrc.eol, bakSrc.bom)
        fs.unlinkSync(bak)
      }
      changed.push(info.path)
    } else if (info.patched) {
      missing.push(info.path)
    }
  }
  if (!changed.length && !missing.length) {
    return { ...report, status: 'clean', already: true, dryRun, changed: [] }
  }
  if (missing.length && !changed.length) {
    const err = new Error(`找不到备份文件，无法回滚：${missing.map((p) => path.basename(p) + BACKUP_SUFFIX).join('、')}`)
    err.report = report
    throw err
  }
  return { ...report, status: dryRun ? 'revertible' : 'reverted', dryRun, changed, missingBackup: missing }
}

function parseArgs(argv) {
  const opts = { packageDir: '', check: true, apply: false, revert: false, dryRun: false, json: false, help: false }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--apply') { opts.apply = true; opts.check = false }
    else if (a === '--revert') { opts.revert = true; opts.check = false }
    else if (a === '--dry-run') opts.dryRun = true
    else if (a === '--json') opts.json = true
    else if (a === '--check') opts.check = true
    else if (a === '--help' || a === '-h') opts.help = true
    else if (a === '--package') { opts.packageDir = argv[++i] || '' }
    else if (a.startsWith('--package=')) opts.packageDir = a.slice('--package='.length)
    else if (!a.startsWith('-') && !opts.packageDir) opts.packageDir = a
    else throw new Error(`未知参数：${a}`)
  }
  if (opts.apply && opts.revert) throw new Error('--apply 与 --revert 不能同时使用')
  if (!opts.packageDir) opts.packageDir = path.resolve(process.cwd(), 'node_modules', '@takboo', 'dsh-coopanion')
  return opts
}

function printHelp() {
  process.stdout.write([
    '用法：node scripts/coopanion-mute-gate.mjs [--package <目录>] [--apply|--revert] [--dry-run] [--json]',
    '',
    '默认只检查不写。--package 可指定外部 @takboo/dsh-coopanion 包目录；',
    '--apply 写入静音闸门补丁（写前备份为 *.dfy-mute-gate.bak）；',
    '--revert 从备份回滚并删除备份；--dry-run 配合 --apply/--revert 只预览。',
    '本脚本只改 --package 指向的目录，不会自动修改 DSH profile 或任何个人配置。',
    '',
  ].join('\n'))
}

function main(argv) {
  let opts
  try {
    opts = parseArgs(argv)
  } catch (error) {
    process.stderr.write(`参数错误：${error.message}\n`)
    return 1
  }
  if (opts.help) { printHelp(); return 0 }
  if (!fs.existsSync(opts.packageDir)) {
    process.stderr.write(`找不到包目录：${path.resolve(opts.packageDir)}\n`)
    return 1
  }
  let result
  let failed = false
  try {
    if (opts.apply) result = applyPatch(opts.packageDir, opts.dryRun)
    else if (opts.revert) result = revertPatch(opts.packageDir, opts.dryRun)
    else result = { ...inspectPackage(opts.packageDir), changed: [] }
  } catch (error) {
    failed = true
    result = { ...(error.report || { packageDir: path.resolve(opts.packageDir), files: {} }), status: 'error', error: String(error?.message ?? error) }
  }
  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n')
  } else {
    const label = {
      unsupported: '不适用：这个包没有定制语音输入层（未修改）',
      incompatible: '版本不匹配：找不到预期锚点（未修改）',
      incomplete: '检测到不完整补丁（未修改）',
      patchable: '可打补丁（未修改）',
      patched: failed ? '打补丁失败' : '已打补丁',
      revertible: '可从备份回滚（未修改）',
      reverted: '已回滚',
      clean: '干净：没有补丁也没有备份',
      error: '失败',
    }[result.status] || result.status
    process.stdout.write(`包目录：${result.packageDir}\n状态：${label}\n`)
    for (const [key, info] of Object.entries(result.files || {})) {
      const state = !info.exists ? '缺少文件' : info.patched ? '已打补丁' : info.marker ? '标记不完整' : '未打补丁'
      process.stdout.write(`- ${key === 'asr' ? 'desktop/voice/asr.cjs' : 'desktop/main.cjs'}：${state}${info.backup ? '（有备份）' : ''}\n`)
    }
    if (result.changed?.length) process.stdout.write(`涉及文件：${result.changed.length} 个${opts.dryRun ? '（预览，未写入）' : ''}\n`)
    for (const message of result.errors || []) process.stdout.write(`说明：${message}\n`)
    if (result.error) process.stdout.write(`错误：${result.error}\n`)
  }
  if (failed) return 1
  return 0
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) process.exitCode = main(process.argv.slice(2))
