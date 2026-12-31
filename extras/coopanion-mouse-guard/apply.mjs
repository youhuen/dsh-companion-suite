#!/usr/bin/env node
// Optional local patch for a customized @takboo/dsh-coopanion@0.4.27 copy.
// Default mode is --check (read-only). Only --apply / --revert write files.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAYLOAD = join(HERE, 'payload');
const MANIFEST = JSON.parse(readFileSync(join(HERE, 'manifest.json'), 'utf8'));
const PKG_NAME = '@takboo/dsh-coopanion';
const PKG_VERSION = '0.4.27';

function sha256(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function sha256File(file) {
  return sha256(readFileSync(file));
}

function safeRel(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('..') || rel.startsWith('/') || rel.includes('\\')) throw new Error(`非法清单路径：${rel}`);
  return rel;
}

export function inspect(pkgDir, manifest = MANIFEST) {
  if (!existsSync(pkgDir)) return { state: 'missing-package', pkgDir };
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  if (pkg.name !== PKG_NAME || pkg.version !== PKG_VERSION) {
    return { state: 'unsupported-version', pkgDir, name: pkg.name, version: pkg.version };
  }
  const entries = manifest.files.map(entry => {
    const rel = safeRel(entry.path);
    const file = join(pkgDir, ...rel.split('/'));
    if (!existsSync(file)) return { path: rel, kind: 'missing' };
    const actual = sha256File(file);
    return { path: rel, kind: actual === entry.baseline ? 'baseline' : actual === entry.patched ? 'patched' : 'other', actual };
  });
  if (entries.every(e => e.kind === 'baseline')) return { state: 'baseline', pkgDir, entries };
  if (entries.every(e => e.kind === 'patched')) return { state: 'applied', pkgDir, entries };
  return { state: 'mixed-or-modified', pkgDir, entries };
}

export function apply(pkgDir, manifest = MANIFEST) {
  const before = inspect(pkgDir, manifest);
  if (before.state === 'applied') return { changed: false, state: 'applied' };
  if (before.state !== 'baseline') return { changed: false, state: before.state, entries: before.entries };
  const backupDir = join(pkgDir, manifest.backupDir);
  if (existsSync(backupDir)) return { changed: false, state: 'backup-exists' };
  mkdirSync(backupDir, { recursive: true });
  const backedUp = [];
  try {
    for (const entry of manifest.files) {
      const rel = safeRel(entry.path);
      const dest = join(pkgDir, ...rel.split('/'));
      const backup = join(backupDir, ...rel.split('/'));
      mkdirSync(dirname(backup), { recursive: true });
      const original = readFileSync(dest);
      if (sha256(original) !== entry.baseline) throw new Error(`基线在备份时变化：${rel}`);
      writeFileSync(backup, original);
      backedUp.push({ dest, original });
    }
    for (const entry of manifest.files) {
      const rel = safeRel(entry.path);
      const payloadFile = join(PAYLOAD, ...rel.split('/'));
      const next = readFileSync(payloadFile);
      safeRel(rel);
      if (sha256(next) !== entry.patched) throw new Error(`补丁载荷哈希不符：${rel}`);
      writeFileSync(join(pkgDir, ...rel.split('/')), next);
    }
    const after = inspect(pkgDir, manifest);
    if (after.state !== 'applied') throw new Error('应用后的哈希校验失败');
    return { changed: true, state: 'applied' };
  } catch (error) {
    for (const item of backedUp) {
      try { writeFileSync(item.dest, item.original); } catch {}
    }
    try { rmSync(backupDir, { recursive: true, force: true }); } catch {}
    return { changed: false, state: 'failed', error: String(error?.message || error) };
  }
}

export function revert(pkgDir, manifest = MANIFEST) {
  const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'));
  if (pkg.name !== PKG_NAME || pkg.version !== PKG_VERSION) return { changed: false, state: 'unsupported-version' };
  const backupDir = join(pkgDir, manifest.backupDir);
  if (!existsSync(backupDir)) return { changed: false, state: 'no-backup' };
  for (const entry of manifest.files) {
    const rel = safeRel(entry.path);
    const backup = join(backupDir, ...rel.split('/'));
    if (!existsSync(backup) || sha256File(backup) !== entry.baseline) return { changed: false, state: 'backup-mismatch', path: rel };
  }
  const current = inspect(pkgDir, manifest);
  if (current.state !== 'applied') return { changed: false, state: current.state === 'baseline' ? 'baseline' : 'mixed-or-modified' };
  for (const entry of manifest.files) {
    const rel = safeRel(entry.path);
    writeFileSync(join(pkgDir, ...rel.split('/')), readFileSync(join(backupDir, ...rel.split('/'))));
  }
  const after = inspect(pkgDir, manifest);
  if (after.state !== 'baseline') return { changed: false, state: 'revert-verification-failed' };
  rmSync(backupDir, { recursive: true, force: true });
  return { changed: true, state: 'baseline' };
}

function usage() {
  return [
    '用法：',
    '  node apply.mjs --package "<@takboo/dsh-coopanion 0.4.27 定制副本目录>" --check   # 默认，只读',
    '  node apply.mjs --package "<...>" --apply    # 校验基线 → 备份 → 写入防误触补丁',
    '  node apply.mjs --package "<...>" --revert   # 从包内备份恢复原文件',
  ].join('\n');
}

function main(argv) {
  let mode = 'check';
  let pkgDir = '';
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') mode = 'check';
    else if (arg === '--apply') mode = 'apply';
    else if (arg === '--revert') mode = 'revert';
    else if (arg === '--package') pkgDir = argv[++i] || '';
    else if (arg === '--help' || arg === '-h') { console.log(usage()); return 0; }
    else { console.error(`未知参数：${arg}`); console.error(usage()); return 2; }
  }
  if (!pkgDir) { console.error('缺少 --package <目录>'); console.error(usage()); return 2; }
  pkgDir = resolve(pkgDir);
  const result = mode === 'apply' ? apply(pkgDir) : mode === 'revert' ? revert(pkgDir) : inspect(pkgDir);
  console.log(JSON.stringify({ mode, ...result }, (k, v) => (k === 'entries' && mode === 'check' ? undefined : v), 2));
  if (mode === 'check') return result.state === 'baseline' || result.state === 'applied' ? 0 : 1;
  return result.state === 'applied' || result.state === 'baseline' && result.changed ? 0 : (mode === 'revert' && result.state === 'baseline' ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
