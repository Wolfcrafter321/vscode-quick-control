'use strict';
// spacer: 項目のあいだに空けるすき間。設定は書き換えない。
// 例: { "id": "gap", "type": "spacer" } / { "id": "gap-big", "type": "spacer", "size": "large" }
// "size" は small / medium / large（省くと medium）。"category" を省くと、置いた場所に出る。
const SIZES = ['small', 'medium', 'large'];

module.exports = {
  type: 'spacer',
  writesSetting: false,
  decoration: true,
  fields: ['size'],
  sizes: SIZES,
  validate(item) {
    if ('size' in item && !SIZES.includes(item.size)) return ['"size" は "small" / "medium" / "large" のどれかにしてください。'];
    return [];
  },
  normalize(item) {
    return { ...item, size: SIZES.includes(item.size) ? item.size : 'medium' };
  },
  acceptValue() {
    return false;
  }
};
