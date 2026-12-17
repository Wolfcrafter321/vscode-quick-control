'use strict';
// 項目の種類（kind）の一覧。新しい種類を足すときは:
//   1. このフォルダに <種類>.js を作り、toggle.js などと同じ形で export する
//   2. 下の配列に追加する
//   3. media/main.js の renderers に表示方法を追加する
//   4. schemas/quick-control.schema.json に定義を追加する（test がずれを検出します）
const kinds = [
  require('./toggle'),
  require('./select'),
  require('./number'),
  require('./text'),
  require('./command'),
  require('./splitter'),
  require('./spacer')
];

const byType = new Map(kinds.map(k => [k.type, k]));

/** 件数に数える項目か（区切り線やすき間のような見た目だけの項目は数えない） */
const counts = item => !(byType.get(item.type) || {}).decoration;

module.exports = { kinds, byType, types: kinds.map(k => k.type), counts };
