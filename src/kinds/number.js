'use strict';
// number: 数値を入れる欄。min / max / step は省略できる。
// 例: { "id": "font-size", "type": "number", "label": "文字サイズ", "setting": "editor.fontSize", "min": 8, "max": 40 }
const { checkSettingKey } = require('./util');

const isNum = v => typeof v === 'number' && Number.isFinite(v);

module.exports = {
  type: 'number',
  writesSetting: true,
  fields: ['setting', 'min', 'max', 'step'],
  validate(item) {
    const errors = [];
    checkSettingKey(item, errors);
    for (const f of ['min', 'max', 'step']) {
      if (f in item && !isNum(item[f])) errors.push(`"${f}" は数値で書いてください。`);
    }
    if (isNum(item.min) && isNum(item.max) && item.min > item.max) errors.push('"min" が "max" より大きくなっています。');
    if (isNum(item.step) && item.step <= 0) errors.push('"step" は0より大きい数にしてください。');
    return errors;
  },
  normalize(item) {
    return { ...item };
  },
  acceptValue(item, value) {
    if (!isNum(value)) return false;
    if (isNum(item.min) && value < item.min) return false;
    if (isNum(item.max) && value > item.max) return false;
    return true;
  }
};
