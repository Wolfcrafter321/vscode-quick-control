'use strict';
// text: 文字列を入れる欄。
// 例: { "id": "font", "type": "text", "label": "フォント", "setting": "editor.fontFamily", "placeholder": "Consolas, monospace" }
const { checkSettingKey } = require('./util');

module.exports = {
  type: 'text',
  writesSetting: true,
  fields: ['setting', 'placeholder'],
  validate(item) {
    const errors = [];
    checkSettingKey(item, errors);
    if ('placeholder' in item && typeof item.placeholder !== 'string') errors.push('"placeholder" は文字列で書いてください。');
    return errors;
  },
  normalize(item) {
    return { ...item };
  },
  acceptValue(item, value) {
    return typeof value === 'string';
  }
};
