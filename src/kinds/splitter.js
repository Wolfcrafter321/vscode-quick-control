'use strict';
// splitter: 項目のあいだに引く区切り線。設定は書き換えない。
// 例: { "id": "sep-files", "type": "splitter" }
//     { "id": "sep-files", "type": "splitter", "label": "ファイル" }   … 線の中に小さな見出しを出す
// "label" を省くと線だけ。"category" を省くと、直前の項目と同じ見出しの中（置いた場所）に出る。
module.exports = {
  type: 'splitter',
  writesSetting: false,
  // 見た目のための項目。件数に数えず、label と category を補わない
  decoration: true,
  fields: [],
  validate() {
    return [];
  },
  normalize(item) {
    return { ...item };
  },
  acceptValue() {
    return false;
  }
};
