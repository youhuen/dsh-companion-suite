import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  ADDED_PATHS,
  DEFAULT_PAYLOAD_DIR,
  PACKAGE_NAME,
  PACKAGE_VERSION,
  PATCHED_SHA256,
  UPSTREAM,
  apply,
  inspect,
  revert,
} from '../apply.mjs';

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const write = (file, content) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, content); };

function makePackage(content = 'original') {
  const root = mkdtempSync(join(tmpdir(), 'xmas-outfit-pkg-'));
  write(join(root, 'package.json'), JSON.stringify({ name: PACKAGE_NAME, version: PACKAGE_VERSION }));
  const whale = join(root, 'web', 'upstream', 'whale');
  write(join(whale, 'figure.js'), `js:${content}`);
  write(join(whale, 'figure.json'), `fig:${content}`);
  write(join(whale, 'model.json'), `model:${content}`);
  return { root, whale };
}

function makePayload(root) {
  const payload = join(root, 'payload');
  write(join(payload, 'figure.js'), 'js:patched');
  write(join(payload, 'figure.json'), 'fig:patched');
  write(join(payload, 'model.json'), 'model:patched');
  write(join(payload, 'outfits', 'xmas', 'classic', 'a.png'), 'png-a');
  write(join(payload, 'outfits', 'xmas', 'nose.png'), 'png-nose');
  write(join(payload, 'thumbs', 'xmas.png'), 'png-thumb');
  write(join(payload, 'thumbs', 'xmasnose.png'), 'png-thumb-nose');
  const h = (rel) => sha256(readFileSync(join(payload, rel)));
  return {
    payload,
    opts: {
      baseline: { 'figure.js': sha256('js:original'), 'figure.json': sha256('fig:original'), 'model.json': sha256('model:original') },
      patched: { 'figure.js': h('figure.js'), 'figure.json': h('figure.json'), 'model.json': h('model.json') },
      addedPaths: ADDED_PATHS,
    },
  };
}

test('payload 清单与 Coopanion v0.2.31 署名信息一致', () => {
  assert.equal(UPSTREAM.tag, 'v0.2.31');
  assert.equal(UPSTREAM.commit, '69cf192e01925ef830343c55ac7a77dcc3aee13b');
  assert.equal(UPSTREAM.path, 'packages/cortico-world-desktop-pet/web/whale');
  const manifest = JSON.parse(readFileSync(join(DEFAULT_PAYLOAD_DIR, '..', 'manifest.json'), 'utf8'));
  assert.equal(manifest.length, 132);
  const listed = new Set(manifest.map((m) => m.path));
  assert.equal(listed.size, 132);
  for (const m of manifest) {
    const file = join(DEFAULT_PAYLOAD_DIR, m.path);
    assert.ok(existsSync(file), `缺少 ${m.path}`);
    const buf = readFileSync(file);
    assert.equal(buf.length, m.bytes, `字节数不符 ${m.path}`);
    assert.equal(sha256(buf), m.sha256, `SHA-256 不符 ${m.path}`);
  }
  for (const [name, hash] of Object.entries(PATCHED_SHA256)) {
    assert.equal(sha256(readFileSync(join(DEFAULT_PAYLOAD_DIR, name))), hash, name);
  }
  for (const colour of ['classic', 'frost', 'ginger', 'pine', 'eve', 'candy']) {
    assert.equal(manifest.filter((m) => m.path.startsWith(`outfits/xmas/${colour}/`)).length, 21, colour);
  }
  assert.ok(listed.has('outfits/xmas/nose.png'));
  assert.ok(listed.has('thumbs/xmas.png'));
  assert.ok(listed.has('thumbs/xmasnose.png'));
});

test('baseline → apply → 幂等 → revert 完整往返', () => {
  const { root, whale } = makePackage();
  try {
    const { payload, opts } = makePayload(root);
    assert.equal(inspect({ packageDir: root, expected: { name: PACKAGE_NAME, version: PACKAGE_VERSION }, ...opts }).state, 'baseline');
    const applied = apply({ packageDir: root, payloadDir: payload, expected: { name: PACKAGE_NAME, version: PACKAGE_VERSION }, ...opts });
    assert.equal(applied.ok, true);
    assert.equal(applied.changed, true);
    assert.equal(applied.state, 'applied');
    assert.equal(readFileSync(join(whale, 'figure.js'), 'utf8'), 'js:patched');
    assert.equal(readFileSync(join(whale, 'outfits', 'xmas', 'nose.png'), 'utf8'), 'png-nose');
    assert.equal(readFileSync(join(whale, 'thumbs', 'xmasnose.png'), 'utf8'), 'png-thumb-nose');
    const again = apply({ packageDir: root, payloadDir: payload, expected: { name: PACKAGE_NAME, version: PACKAGE_VERSION }, ...opts });
    assert.equal(again.changed, false);
    assert.equal(again.state, 'applied');
    const backup = join(root, '.dsh-coopanion-xmas-backup');
    const meta = JSON.parse(readFileSync(join(backup, 'metadata.json'), 'utf8'));
    assert.equal(meta.upstream.commit, UPSTREAM.commit);
    assert.equal(meta.created.length, 4);
    const reverted = revert({ packageDir: root, expected: { name: PACKAGE_NAME, version: PACKAGE_VERSION }, ...opts });
    assert.equal(reverted.changed, true);
    assert.equal(reverted.state, 'baseline');
    assert.equal(readFileSync(join(whale, 'figure.js'), 'utf8'), 'js:original');
    assert.equal(existsSync(join(whale, 'outfits', 'xmas')), false);
    assert.equal(existsSync(backup), false);
    assert.equal(revert({ packageDir: root, expected: { name: PACKAGE_NAME, version: PACKAGE_VERSION }, ...opts }).state, 'no-backup');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('版本不符、未知状态与残留备份目录都拒绝修改', () => {
  const { root, whale } = makePackage();
  try {
    const { payload, opts } = makePayload(root);
    const expected = { name: PACKAGE_NAME, version: PACKAGE_VERSION };
    assert.throws(() => apply({ packageDir: root, payloadDir: payload, expected: { name: PACKAGE_NAME, version: '9.9.9' }, ...opts }), /版本不匹配/);
    assert.equal(readFileSync(join(whale, 'figure.js'), 'utf8'), 'js:original');

    write(join(whale, 'figure.js'), 'js:unknown');
    assert.equal(inspect({ packageDir: root, expected, ...opts }).state, 'unknown');
    assert.throws(() => apply({ packageDir: root, payloadDir: payload, expected, ...opts }), /不是受支持的原始/);
    assert.equal(readFileSync(join(whale, 'model.json'), 'utf8'), 'model:original');
    assert.equal(existsSync(join(root, '.dsh-coopanion-xmas-backup')), false);

    write(join(whale, 'figure.js'), 'js:original');
    mkdirSync(join(root, '.dsh-coopanion-xmas-backup'));
    assert.throws(() => apply({ packageDir: root, payloadDir: payload, expected, ...opts }), /备份目录已存在/);
    assert.equal(readFileSync(join(whale, 'figure.json'), 'utf8'), 'fig:original');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
