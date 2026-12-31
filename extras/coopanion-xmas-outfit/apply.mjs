#!/usr/bin/env node
// Optional Christmas outfit patch for a user-owned @takboo/dsh-coopanion copy.
// AGPL-3.0-or-later (this helper); the whale art / upstream code keep their own notices.
// Source of the outfit: Pal-AI-Lab/Coopanion v0.2.31, commit 69cf192e01925ef830343c55ac7a77dcc3aee13b.
// This file is NOT part of the npm tarball of dsh-companion-suite.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const UPSTREAM = Object.freeze({
  repo: 'Pal-AI-Lab/Coopanion',
  tag: 'v0.2.31',
  commit: '69cf192e01925ef830343c55ac7a77dcc3aee13b',
  path: 'packages/cortico-world-desktop-pet/web/whale',
});

export const PACKAGE_NAME = '@takboo/dsh-coopanion';
export const PACKAGE_VERSION = '0.4.27';
export const BACKUP_DIR_NAME = '.dsh-coopanion-xmas-backup';
export const ADDED_PATHS = Object.freeze(['outfits/xmas', 'thumbs/xmas.png', 'thumbs/xmasnose.png']);

// SHA-256 of the three whale-core files in @takboo/dsh-coopanion@0.4.27 (upstream 0.2.30 pack).
export const BASELINE_SHA256 = Object.freeze({
  'figure.js': '1b21d94afbd586f49b7495c126f18efb3224c5f13d463e4aad92552f1154ec32',
  'figure.json': 'dd638a1c4df383292008932f043f4bd27bdc7374e4c127001279e1bdd22d1716',
  'model.json': '8f17f8cd2d9830a07952b985a780dacc545fb83c68cab30a38d0ec013c8dc511',
});
// SHA-256 of the three files after this patch (Pal-AI-Lab/Coopanion v0.2.31 whale pack).
export const PATCHED_SHA256 = Object.freeze({
  'figure.js': '5da37dedae40e22b0e823dff3f09b340f044d3908c0d8309bdba957b3e5c480e',
  'figure.json': '12ea37bdf3d14426995559f9129e1988285f94f85c22d59153bf3a453a44cfb7',
  'model.json': 'b5ef7ab02d2268ec03ba186e73831cfbd31f1d4d2032038310c59c146ec01a66',
});

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
export const DEFAULT_PAYLOAD_DIR = join(SCRIPT_DIR, 'payload');

function sha256File(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

function safeRel(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\0')) throw new Error(`不安全路径: ${rel}`);
  const norm = rel.replaceAll('\\', '/');
  if (isAbsolute(norm) || /^[A-Za-z]:/.test(norm) || norm.split('/').includes('..')) throw new Error(`不安全路径: ${rel}`);
  return norm;
}

function whaleDirOf(packageDir) {
  return join(packageDir, 'web', 'upstream', 'whale');
}

function readPackageMeta(packageDir, expected) {
  const metaFile = join(packageDir, 'package.json');
  if (!existsSync(metaFile)) throw new Error(`找不到 ${metaFile}`);
  let meta;
  try { meta = JSON.parse(readFileSync(metaFile, 'utf8')); } catch { throw new Error(`无法解析 ${metaFile}`); }
  if (expected.name && meta.name !== expected.name) throw new Error(`包名不匹配：期望 ${expected.name}，实际 ${meta.name}`);
  if (expected.version && meta.version !== expected.version) throw new Error(`版本不匹配：此补丁只支持 ${expected.name}@${expected.version}，实际是 ${meta.version}`);
  return meta;
}

function listFiles(root, rel = '') {
  const out = [];
  for (const entry of readdirSync(join(root, rel), { withFileTypes: true })) {
    const child = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listFiles(root, child));
    else if (entry.isFile()) out.push(child);
  }
  return out.sort();
}

/** Inspect the whale pack without modifying anything. Returns state: baseline | applied | unknown. */
export function inspect({ packageDir, expected = { name: PACKAGE_NAME, version: PACKAGE_VERSION }, baseline = BASELINE_SHA256, patched = PATCHED_SHA256, addedPaths = ADDED_PATHS } = {}) {
  if (!packageDir) throw new Error('缺少 packageDir');
  const packageDirAbs = resolve(packageDir);
  const meta = readPackageMeta(packageDirAbs, expected);
  const whaleDir = whaleDirOf(packageDirAbs);
  if (!existsSync(whaleDir) || !statSync(whaleDir).isDirectory()) throw new Error(`找不到鲸鱼形象目录 ${whaleDir}`);
  const keys = Object.keys(baseline);
  let baselineOk = true;
  let patchedOk = true;
  for (const key of keys) {
    const file = join(whaleDir, safeRel(key));
    if (!existsSync(file) || !statSync(file).isFile()) { baselineOk = false; patchedOk = false; continue; }
    const h = sha256File(file);
    if (h !== baseline[key]) baselineOk = false;
    if (h !== patched[key]) patchedOk = false;
  }
  const addedPresent = addedPaths.filter((rel) => existsSync(join(whaleDir, safeRel(rel))));
  const allAddedPresent = addedPresent.length === addedPaths.length;
  let state;
  if (baselineOk && addedPresent.length === 0) state = 'baseline';
  else if (patchedOk && allAddedPresent) state = 'applied';
  else state = 'unknown';
  return { state, packageDir: packageDirAbs, whaleDir, version: meta.version, addedPresent: allAddedPresent, addedLeft: addedPresent, baselineOk, patchedOk };
}

function validatePayload({ payloadDir, patched, addedPaths }) {
  const payloadDirAbs = resolve(payloadDir);
  if (!existsSync(payloadDirAbs) || !statSync(payloadDirAbs).isDirectory()) throw new Error(`找不到补丁载荷目录 ${payloadDirAbs}`);
  const files = listFiles(payloadDirAbs);
  if (files.length === 0) throw new Error('补丁载荷目录为空');
  const rels = files.map(safeRel);
  for (const key of Object.keys(patched)) {
    if (!rels.includes(key)) throw new Error(`补丁载荷缺少 ${key}`);
    const h = sha256File(join(payloadDirAbs, key));
    if (h !== patched[key]) throw new Error(`补丁载荷 ${key} 的 SHA-256 不匹配（期望 ${patched[key]}，实际 ${h}）`);
  }
  for (const rel of addedPaths) {
    if (!rels.some((f) => f === rel || f.startsWith(`${rel}/`))) throw new Error(`补丁载荷缺少新增路径 ${rel}`);
  }
  return { payloadDirAbs, rels };
}

function removeEmptyDirs(startDir, stopAt) {
  let cur = resolve(startDir);
  const stop = resolve(stopAt);
  while (cur.startsWith(stop + sep) && cur !== stop) {
    try { if (readdirSync(cur).length > 0) break; rmdirSync(cur); } catch { break; }
    cur = dirname(cur);
  }
}

/** Apply the optional outfit. Idempotent: an already-applied copy is left untouched. */
export function apply({ packageDir, payloadDir = DEFAULT_PAYLOAD_DIR, expected = { name: PACKAGE_NAME, version: PACKAGE_VERSION }, baseline = BASELINE_SHA256, patched = PATCHED_SHA256, addedPaths = ADDED_PATHS, backupDirName = BACKUP_DIR_NAME } = {}) {
  const info = inspect({ packageDir, expected, baseline, patched, addedPaths });
  if (info.state === 'applied') return { ok: true, changed: false, state: 'applied', message: '圣诞装补丁已经装好，无需重复应用' };
  if (info.state !== 'baseline') throw new Error('鲸鱼包不是受支持的原始 0.4.27 状态（文件哈希或目录与基线不一致），拒绝修改；未改动任何文件');
  const { payloadDirAbs, rels } = validatePayload({ payloadDir, patched, addedPaths });
  const { whaleDir } = info;
  const backupDir = join(info.packageDir, backupDirName);
  if (existsSync(backupDir)) throw new Error(`备份目录已存在 ${backupDir}；为安全起见请先检查上次残留`);
  mkdirSync(backupDir, { recursive: true });
  const saved = [];
  const created = [];
  try {
    for (const key of Object.keys(baseline)) {
      const src = join(whaleDir, safeRel(key));
      const dst = join(backupDir, 'original', safeRel(key));
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(src, dst);
      if (sha256File(dst) !== baseline[key]) throw new Error(`备份校验失败: ${key}`);
      saved.push(key);
    }
    const meta = { package: expected.name, version: info.version, upstream: UPSTREAM, savedAt: new Date().toISOString(), originalSha256: baseline, patchedSha256: patched, created };
    writeFileSync(join(backupDir, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
    for (const rel of rels) {
      const dst = join(whaleDir, safeRel(rel));
      mkdirSync(dirname(dst), { recursive: true });
      copyFileSync(join(payloadDirAbs, rel), dst);
      if (!baseline[rel]) created.push(rel);
    }
    const after = inspect({ packageDir, expected, baseline, patched, addedPaths });
    if (after.state !== 'applied') throw new Error('应用后自检失败');
    for (const rel of rels) {
      if (sha256File(join(whaleDir, safeRel(rel))) !== sha256File(join(payloadDirAbs, rel))) throw new Error(`复制结果校验失败: ${rel}`);
    }
    // Record the complete created list now that everything succeeded.
    meta.created = created;
    writeFileSync(join(backupDir, 'metadata.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');
    return { ok: true, changed: true, state: 'applied', filesCopied: rels.length, backupDir };
  } catch (error) {
    // Best-effort rollback of this incomplete attempt.
    try {
      for (const rel of created) {
        const file = join(whaleDir, safeRel(rel));
        if (existsSync(file)) rmSync(file, { force: true });
        removeEmptyDirs(dirname(file), whaleDir);
      }
      for (const key of saved) {
        const from = join(backupDir, 'original', safeRel(key));
        const to = join(whaleDir, safeRel(key));
        if (existsSync(from)) copyFileSync(from, to);
      }
      if (existsSync(backupDir)) rmSync(backupDir, { recursive: true, force: true });
    } catch { /* keep the original error */ }
    throw error;
  }
}

/** Revert a previous apply using the package-local backup. */
export function revert({ packageDir, baseline = BASELINE_SHA256, patched = PATCHED_SHA256, addedPaths = ADDED_PATHS, expected = { name: PACKAGE_NAME, version: PACKAGE_VERSION }, backupDirName = BACKUP_DIR_NAME } = {}) {
  if (!packageDir) throw new Error('缺少 packageDir');
  const packageDirAbs = resolve(packageDir);
  readPackageMeta(packageDirAbs, expected);
  const whaleDir = whaleDirOf(packageDirAbs);
  const backupDir = join(packageDirAbs, backupDirName);
  if (!existsSync(backupDir)) return { ok: true, changed: false, state: 'no-backup', message: '没有可回滚的备份；没有改动任何文件' };
  const metaFile = join(backupDir, 'metadata.json');
  if (!existsSync(metaFile)) throw new Error(`备份缺少 metadata.json：${backupDir}`);
  const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
  const created = Array.isArray(meta.created) ? meta.created : [];
  for (const key of Object.keys(baseline)) {
    const from = join(backupDir, 'original', safeRel(key));
    if (!existsSync(from)) throw new Error(`备份不完整，缺少 ${key}`);
    if (sha256File(from) !== baseline[key]) throw new Error(`备份文件校验失败 ${key}`);
  }
  for (const rel of created) {
    const file = join(whaleDir, safeRel(rel));
    if (existsSync(file)) rmSync(file, { force: true });
    removeEmptyDirs(dirname(file), whaleDir);
  }
  for (const key of Object.keys(baseline)) {
    const to = join(whaleDir, safeRel(key));
    copyFileSync(join(backupDir, 'original', safeRel(key)), to);
    if (sha256File(to) !== baseline[key]) throw new Error(`恢复结果校验失败 ${key}`);
  }
  rmSync(backupDir, { recursive: true, force: true });
  const after = inspect({ packageDir: packageDirAbs, expected, baseline, patched, addedPaths });
  if (after.state !== 'baseline') throw new Error(`回滚后自检失败: ${JSON.stringify(after)}`);
  return { ok: true, changed: true, state: 'baseline' };
}

export function formatReport(result) {
  return JSON.stringify(result, null, 2);
}

function parseArgs(argv) {
  const opts = { mode: 'check', packageDir: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') opts.mode = 'check';
    else if (arg === '--apply') opts.mode = 'apply';
    else if (arg === '--revert') opts.mode = 'revert';
    else if (arg === '--package') { opts.packageDir = argv[i + 1] ?? null; i += 1; }
    else if (arg === '--help' || arg === '-h') opts.mode = 'help';
    else throw new Error(`未知参数: ${arg}`);
  }
  return opts;
}

function usage() {
  return [
    'dsh-coopanion-xmas-outfit — 可选圣诞装补丁（独立附件，不随 npm 套件分发）',
    '',
    '用法：',
    '  node apply.mjs --package "<某个 @takboo/dsh-coopanion@0.4.27 目录>" --check   # 默认，只检查',
    '  node apply.mjs --package "<...>" --apply    # 校验基线 → 备份 → 写入圣诞装',
    '  node apply.mjs --package "<...>" --revert   # 从包内备份还原',
    '',
    `上游来源：${UPSTREAM.repo} ${UPSTREAM.tag} (${UPSTREAM.commit}) ${UPSTREAM.path}`,
    '权利说明见同目录 THIRD_PARTY_NOTICES.upstream.md 与 README.md；鲸鱼贴图不在 AGPL 授权范围内。',
  ].join('\n');
}

function main(argv) {
  let opts;
  try { opts = parseArgs(argv); } catch (error) { console.error(String(error.message || error)); console.error(usage()); return 2; }
  if (opts.mode === 'help') { console.log(usage()); return 0; }
  if (!opts.packageDir) { console.error('缺少 --package <目录>'); console.error(usage()); return 2; }
  try {
    if (opts.mode === 'check') {
      const info = inspect({ packageDir: opts.packageDir });
      console.log(formatReport({ ...info, upstream: UPSTREAM }));
      if (info.state === 'unknown') { console.error('状态未知：这个鲸鱼包既不是受支持的原始 0.4.27，也不是已打补丁的状态；未改动文件。'); return 1; }
      return 0;
    }
    if (opts.mode === 'apply') { console.log(formatReport(apply({ packageDir: opts.packageDir }))); return 0; }
    if (opts.mode === 'revert') { console.log(formatReport(revert({ packageDir: opts.packageDir }))); return 0; }
    return 2;
  } catch (error) {
    console.error(String(error.message || error));
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  process.exitCode = main(process.argv.slice(2));
}
