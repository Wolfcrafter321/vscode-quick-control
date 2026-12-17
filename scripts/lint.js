#!/usr/bin/env node
'use strict';
// 依存なしの簡易チェック: すべての .js の文法と、JSON ファイルが読めるかを確かめる。
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const skip = new Set(['node_modules', '.git', 'dist']);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else files.push(p);
  }
})(root);

let failed = false;
for (const f of files) {
  const rel = path.relative(root, f);
  try {
    if (f.endsWith('.js')) execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    else if (f.endsWith('.json')) JSON.parse(fs.readFileSync(f, 'utf8'));
    else continue;
  } catch (e) {
    failed = true;
    console.error(`✗ ${rel}\n${String(e.stderr || e.message)}`);
  }
}
console.log(failed ? '問題があります。' : `✓ ${files.filter(f => /\.(js|json)$/.test(f)).length} ファイル OK`);
process.exit(failed ? 1 : 0);
