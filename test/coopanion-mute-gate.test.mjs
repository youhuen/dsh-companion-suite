import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { patchAsrText, patchMainText, MARKER, BACKUP_SUFFIX } from '../scripts/coopanion-mute-gate.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const script = path.resolve(here, '..', 'scripts', 'coopanion-mute-gate.mjs')

const ASR_FIXTURE = `'use strict';
const SAMPLE_RATE = 16000;
let recognizerLoads = 0;
function pcm16ToFloat32(pcm) {
  const bytes = Buffer.isBuffer(pcm) ? pcm : Buffer.from(pcm);
  const count = Math.floor(bytes.byteLength / 2);
  const samples = new Float32Array(count);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}
async function ensureRecognizer() {
  recognizerLoads += 1;
  throw new Error('recognizer must not load for silence');
}
async function transcribe(pcm, { sampleRate = SAMPLE_RATE } = {}) {
  if (sampleRate !== SAMPLE_RATE) throw new Error('bad sample rate');
  const samples = pcm16ToFloat32(pcm);
  if (!samples.length) return '';
  const { recognizer } = await ensureRecognizer();
  return String(recognizer);
}
function loads() { return recognizerLoads; }
module.exports = { SAMPLE_RATE, transcribe, ensureRecognizer, loads };
`

const MAIN_FIXTURE = `'use strict';
const localAsr = require('./voice/asr.cjs');
const localVoice = { pcmParts: [], phase: 'transcribing' };
function voiceLog() {}
function voiceFail() { localVoice.phase = 'idle'; }
function finalizeLocalVoice(captureId, bytes) {
  const pcm = localVoice.pcmParts.length === 1 ? localVoice.pcmParts[0] : Buffer.concat(localVoice.pcmParts, bytes);
  localVoice.pcmParts = []; localVoice.phase = 'submitting';
  return pcm;
}
module.exports = { finalizeLocalVoice };
`

function runCli(args) {
  const res = spawnSync(process.execPath, [script, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
  })
  let json = null
  try { json = JSON.parse(res.stdout) } catch { /* 非 JSON 输出 */ }
  return { status: res.status, stdout: res.stdout, stderr: res.stderr, json }
}

function makePackage(root, { asr = ASR_FIXTURE, main = MAIN_FIXTURE } = {}) {
  fs.mkdirSync(path.join(root, 'desktop', 'voice'), { recursive: true })
  const asrFile = path.join(root, 'desktop', 'voice', 'asr.cjs')
  const mainFile = path.join(root, 'desktop', 'main.cjs')
  fs.writeFileSync(asrFile, asr, 'utf8')
  fs.writeFileSync(mainFile, main, 'utf8')
  return { asrFile, mainFile }
}

function withTmp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dfy-mute-gate-'))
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

test('纯函数：补丁可重复调用保持幂等，且保留全部原锚点语义', () => {
  const asrOnce = patchAsrText(ASR_FIXTURE)
  const asrTwice = patchAsrText(asrOnce)
  assert.equal(asrTwice, asrOnce)
  assert.ok(asrOnce.includes(MARKER))
  assert.match(asrOnce, /function analyzeSpeech\(pcm\)/)
  assert.match(asrOnce, /if \(!analyzeSpeech\(pcm\)\.hasSpeech\) return '';/)
  assert.match(asrOnce, /module\.exports = \{ SAMPLE_RATE, transcribe, ensureRecognizer, loads, analyzeSpeech \};/)
  assert.throws(() => patchAsrText('const SAMPLE_RATE = 16000;\n'), /找不到锚点/)

  const mainOnce = patchMainText(MAIN_FIXTURE)
  const mainTwice = patchMainText(mainOnce)
  assert.equal(mainTwice, mainOnce)
  assert.ok(mainOnce.includes(MARKER))
  assert.match(mainOnce, /const speech = localAsr\.analyzeSpeech\(pcm\);/)
  assert.match(mainOnce, /voiceFail\('没听清，再说一次？', 'silence', captureId\);/)
  assert.throws(() => patchMainText('function other() {}\n'), /找不到锚点/)
})

test('默认只检查不写；--dry-run 不落盘；--apply 写前备份；补丁后静音直接返回空且不加载识别器', async () => {
  await withTmp(async (dir) => {
    const pkg = path.join(dir, 'pkg')
    const { asrFile, mainFile } = makePackage(pkg)

    const check = runCli(['--package', pkg, '--json'])
    assert.equal(check.status, 0)
    assert.equal(check.json.status, 'patchable')
    assert.equal(fs.readFileSync(asrFile, 'utf8'), ASR_FIXTURE)
    assert.equal(fs.readFileSync(mainFile, 'utf8'), MAIN_FIXTURE)
    assert.equal(fs.existsSync(asrFile + BACKUP_SUFFIX), false)

    const preview = runCli(['--package', pkg, '--apply', '--dry-run', '--json'])
    assert.equal(preview.status, 0)
    assert.equal(preview.json.status, 'patchable')
    assert.equal(preview.json.dryRun, true)
    assert.equal(preview.json.changed.length, 2)
    assert.equal(fs.readFileSync(asrFile, 'utf8'), ASR_FIXTURE)
    assert.equal(fs.existsSync(asrFile + BACKUP_SUFFIX), false)

    const applied = runCli(['--package', pkg, '--apply', '--json'])
    assert.equal(applied.status, 0)
    assert.equal(applied.json.status, 'patched')
    assert.equal(applied.json.changed.length, 2)
    assert.ok(fs.readFileSync(asrFile, 'utf8').includes(MARKER))
    assert.ok(fs.readFileSync(mainFile, 'utf8').includes(MARKER))
    assert.equal(fs.readFileSync(asrFile + BACKUP_SUFFIX, 'utf8'), ASR_FIXTURE)
    assert.equal(fs.readFileSync(mainFile + BACKUP_SUFFIX, 'utf8'), MAIN_FIXTURE)

    const again = runCli(['--package', pkg, '--apply', '--json'])
    assert.equal(again.status, 0)
    assert.equal(again.json.status, 'patched')
    assert.deepEqual(again.json.changed, [])
    assert.equal(fs.readFileSync(asrFile + BACKUP_SUFFIX, 'utf8'), ASR_FIXTURE)

    // 运行补丁后的真实 asr 代码：纯数字静音 / 稳态小底噪 300ms 均被闸门拦下，且不抛识别器错误
    const require = createRequire(import.meta.url)
    delete require.cache[asrFile]
    const asr = require(asrFile)
    assert.equal(typeof asr.analyzeSpeech, 'function')
    const silent = Buffer.alloc(16000 * 2) // 1 秒全 0
    const silentReport = asr.analyzeSpeech(silent)
    assert.equal(silentReport.hasSpeech, false)
    assert.equal(silentReport.activeMs, 0)
    assert.equal(await asr.transcribe(silent), '')
    assert.equal(asr.loads(), 0)
    const tiny = Buffer.alloc(16000 * 2)
    for (let i = 0; i < 16000; i++) tiny.writeInt16LE(40, i * 2) // 约 0.0012 RMS < 0.003
    assert.equal(asr.analyzeSpeech(tiny).hasSpeech, false)
    assert.equal(await asr.transcribe(tiny), '')
    assert.equal(asr.loads(), 0)
    const loud = Buffer.alloc(16000 * 2) // 前 0.5 秒静音打底噪，后 0.5 秒约 0.244 RMS 人声
    for (let i = 8000; i < 16000; i++) loud.writeInt16LE(8000, i * 2)
    const loudReport = asr.analyzeSpeech(loud)
    assert.equal(loudReport.hasSpeech, true)
    assert.ok(loudReport.activeMs >= 500)
    await assert.rejects(() => asr.transcribe(loud), /recognizer must not load/)
    assert.equal(asr.loads(), 1)
  })
})

test('--revert 从备份还原并移除备份；没有备份且已打补丁时报错不假装成功', () => {
  withTmp((dir) => {
    const pkg = path.join(dir, 'pkg')
    const { asrFile, mainFile } = makePackage(pkg)
    assert.equal(runCli(['--package', pkg, '--apply', '--json']).json.status, 'patched')
    const reverted = runCli(['--package', pkg, '--revert', '--json'])
    assert.equal(reverted.status, 0)
    assert.equal(reverted.json.status, 'reverted')
    assert.equal(reverted.json.changed.length, 2)
    assert.equal(fs.readFileSync(asrFile, 'utf8'), ASR_FIXTURE)
    assert.equal(fs.readFileSync(mainFile, 'utf8'), MAIN_FIXTURE)
    assert.equal(fs.existsSync(asrFile + BACKUP_SUFFIX), false)
    assert.equal(fs.existsSync(mainFile + BACKUP_SUFFIX), false)
    const clean = runCli(['--package', pkg, '--revert', '--json'])
    assert.equal(clean.status, 0)
    assert.equal(clean.json.status, 'clean')

    // 人工删掉备份后再回滚：必须失败
    assert.equal(runCli(['--package', pkg, '--apply', '--json']).json.status, 'patched')
    fs.rmSync(asrFile + BACKUP_SUFFIX)
    fs.rmSync(mainFile + BACKUP_SUFFIX)
    const noBackup = runCli(['--package', pkg, '--revert', '--json'])
    assert.equal(noBackup.status, 1)
    assert.equal(noBackup.json.status, 'error')
    assert.match(noBackup.json.error, /找不到备份文件/)
    assert.ok(fs.readFileSync(asrFile, 'utf8').includes(MARKER))
  })
})

test('官方包/空包没有定制语音层：如实报 unsupported 且不写任何文件；锚点不符不覆盖', () => {
  withTmp((dir) => {
    const emptyPkg = path.join(dir, 'official-pkg')
    fs.mkdirSync(emptyPkg, { recursive: true })
    fs.writeFileSync(path.join(emptyPkg, 'package.json'), '{"name":"@takboo/dsh-coopanion"}', 'utf8')
    const check = runCli(['--package', emptyPkg, '--json'])
    assert.equal(check.status, 0)
    assert.equal(check.json.status, 'unsupported')
    const apply = runCli(['--package', emptyPkg, '--apply', '--json'])
    assert.equal(apply.status, 1)
    assert.equal(apply.json.status, 'error')
    assert.match(apply.json.error, /没有 desktop\/voice\/asr\.cjs/)
    assert.deepEqual(fs.readdirSync(emptyPkg), ['package.json'])

    const oddPkg = path.join(dir, 'odd-pkg')
    makePackage(oddPkg, { asr: "'use strict';\n// totally different voice layer\n", main: "function nope() {}\n" })
    const odd = runCli(['--package', oddPkg, '--json'])
    assert.equal(odd.status, 0)
    assert.equal(odd.json.status, 'incompatible')
    const oddApply = runCli(['--package', oddPkg, '--apply', '--json'])
    assert.equal(oddApply.status, 1)
    assert.equal(fs.readFileSync(path.join(oddPkg, 'desktop', 'voice', 'asr.cjs'), 'utf8'), "'use strict';\n// totally different voice layer\n")

    assert.equal(runCli(['--package', path.join(dir, 'does-not-exist'), '--json']).status, 1)
    assert.equal(runCli(['--bogus-flag']).status, 1)
    const help = runCli(['--help'])
    assert.equal(help.status, 0)
    assert.match(help.stdout, /默认只检查不写/)
  })
})
