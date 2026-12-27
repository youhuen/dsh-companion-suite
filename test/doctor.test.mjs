// dsh-companion-suite doctor 的离线测试：冲突检测、缺配置/坏 profile 的安全降级。
// 套件自有测试，AGPL-3.0-or-later。
import test from 'node:test'
import assert from 'node:assert/strict'
import { diagnoseProfile, parseArgs, compareVersion, resolveProfileDir, LEGACY_PLUGIN_IDS } from '../bin/doctor.mjs'

const basePkg = (extra = {}) => JSON.stringify({
  name: 'dsh-profile-test',
  private: true,
  dependencies: { 'dsh-companion-suite': '0.1.0', ...(extra.dependencies || {}) },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-web-app', 'dsh-companion-suite', ...(extra.bundles || [])] } },
})

test('doctor: 干净 profile + 套件已装时无阻断冲突', () => {
  const r = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: basePkg({ dependencies: { '@takboo/dsh-coopanion': '0.4.27' } }), patchText: '[]', nodeVersion: '22.19.0' })
  assert.equal(r.ok, true)
  assert.equal(r.suiteInstalled, true)
  assert.deepEqual(r.conflicts, [])
  assert.match(r.checks.find((c) => c.id === 'optional').message, /@takboo\/dsh-coopanion/)
  assert.equal(r.checks.find((c) => c.id === 'node').level, 'ok')
})

test('doctor: legacy 依赖残留在 dependencies 时报冲突并提示停用', () => {
  for (const id of LEGACY_PLUGIN_IDS) {
    const r = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: basePkg({ dependencies: { [id]: '0.6.2' } }), patchText: '', nodeVersion: '23.0.0' })
    assert.equal(r.ok, false)
    assert.equal(r.conflicts.length, 1)
    assert.equal(r.conflicts[0].id, id)
    assert.match(r.conflicts[0].where, /dependencies/)
    assert.match(r.checks.find((c) => c.id === `conflict:${id}`).hint, /停用|卸载/)
  }
})

test('doctor: legacy 只在 bundles 或用户 cordis.patch.yml 中出现也报冲突', () => {
  const inBundles = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: basePkg({ bundles: ['dsh-cloudmusic-player'] }), patchText: '[]' })
  assert.equal(inBundles.ok, false)
  assert.match(inBundles.conflicts[0].where, /bundles/)

  const inPatch = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: basePkg(), patchText: "- id: dsh-dialogue-viewer\n  disabled: true\n" })
  assert.equal(inPatch.ok, false)
  assert.equal(inPatch.conflicts[0].id, 'dsh-dialogue-viewer')
  assert.match(inPatch.conflicts[0].where, /cordis\.patch\.yml/)
})

test('doctor: 子插件自有条目/包名不算旧插件冲突', () => {
  const r = diagnoseProfile({
    dir: 'C:/Workspace/profile',
    pkgText: basePkg({ dependencies: { 'dsh-companion-suite-cloudmusic': '0.1.0', 'dsh-companion-suite-dialogue': '0.1.0' } }),
    patchText: '- insert:\n    - id: companion-suite-cloudmusic\n    - id: companion-suite-dialogue\n',
  })
  assert.equal(r.ok, true)
  assert.deepEqual(r.conflicts, [])
})

test('doctor: profile package.json 缺失/损坏时安全降级为失败说明，不抛错', () => {
  for (const pkgText of [null, '{not json', '']) {
    const r = diagnoseProfile({ dir: 'C:/Workspace/missing', pkgText, patchText: '', nodeVersion: '22.19.0' })
    assert.equal(r.ok, false)
    const profileCheck = r.checks.find((c) => c.id === 'profile')
    assert.equal(profileCheck.level, 'fail')
    assert.match(profileCheck.message, /package\.json/)
  }
})

test('doctor: 未装套件是提示不是阻断，Node 过旧或未知版本才失败', () => {
  const notInstalled = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: JSON.stringify({ dependencies: {} }), patchText: '', nodeVersion: '22.19.0' })
  assert.equal(notInstalled.ok, true)
  assert.equal(notInstalled.suiteInstalled, false)
  assert.equal(notInstalled.checks.find((c) => c.id === 'suite').level, 'info')

  const oldNode = diagnoseProfile({ dir: 'C:/Workspace/profile', pkgText: basePkg(), patchText: '', nodeVersion: '20.18.0' })
  assert.equal(oldNode.ok, false)
  assert.equal(oldNode.checks.find((c) => c.id === 'node').level, 'fail')

  // doctor 的版本比较只用于 Node 的纯数字主/次/修订号（不声称完整 semver 预发布排序）。
  assert.ok(compareVersion('22.18.9', '22.19.0') < 0)
  assert.ok(compareVersion('22.19.1', '22.19.0') > 0)
  assert.equal(compareVersion('22.19.0', '22.19.0'), 0)
})

test('doctor: 参数解析与 DSH_HOME 隔离目录解析', () => {
  assert.deepEqual(parseArgs(['--json']).json, true)
  const args = parseArgs(['--profile', 'suite-test', '--profile-dir', 'C:/Workspace/p'])
  assert.equal(args.profile, 'suite-test')
  assert.equal(resolveProfileDir(args), 'C:\\Workspace\\p')
  assert.throws(() => parseArgs(['--nope']), /未知参数/)
  const oldHome = process.env.DSH_HOME
  try {
    process.env.DSH_HOME = 'C:/Workspace/isolated-home'
    assert.equal(resolveProfileDir(parseArgs(['--profile', 'abc'])), 'C:\\Workspace\\isolated-home\\profiles\\abc')
  } finally {
    if (oldHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = oldHome
  }
})
