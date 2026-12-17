#!/usr/bin/env node
'use strict';
// コンフィグを検査するコマンド。AI や人がコンフィグを直したあとに使う。
//   node scripts/check-config.js                       … 例とユーザー用コンフィグを検査
//   node scripts/check-config.js path/to/quick-control.jsonc …  指定したファイルを検査
// 問題（error）があれば終了コード 1 を返す。
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { loadConfigText, mergeConfigs } = require('../src/config');

const args = process.argv.slice(2);
const files = args.length
  ? args
  : [path.join(__dirname, '..', 'defaults', 'quick-control.jsonc'), path.join(os.homedir(), '.vscode-quick-control', 'quick-control.jsonc')].filter(f => fs.existsSync(f));

let failed = false;
for (const file of files) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    console.error(`✗ ${file}: 読み込めません (${e.message})`);
    failed = true;
    continue;
  }
  // mergeConfigs まで通すと、リストの中の存在しない id も見つかる
  const { items, lists, problems } = mergeConfigs([loadConfigText(text, path.basename(file))]);
  const errors = problems.filter(p => p.level === 'error');
  const warnings = problems.filter(p => p.level !== 'error');
  console.log(`${errors.length ? '✗' : '✓'} ${file}: 項目 ${items.length} 件、リスト ${lists.length} 件、エラー ${errors.length} 件、注意 ${warnings.length} 件`);
  for (const p of problems) console.log(`   ${p.level === 'error' ? 'エラー' : '注意  '} ${p.id}: ${p.message}`);
  if (errors.length) failed = true;
}
if (!files.length) console.log('検査するファイルがありません。');
process.exit(failed ? 1 : 0);
