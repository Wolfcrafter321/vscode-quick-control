'use strict';
// select: 決まった選択肢から1つ選ぶドロップダウン。
// 例: { "id": "word-wrap", "type": "select", "label": "折り返し", "setting": "editor.wordWrap",
//       "options": ["off", "on", { "value": "bounded", "label": "幅で折り返し" }] }
const { checkSettingKey, isJsonValue, isPlainObject, sameValue } = require('./util');

function toOption(o) {
  return isPlainObject(o) && 'value' in o
    ? { value: o.value, label: typeof o.label === 'string' ? o.label : JSON.stringify(o.value) }
    : { value: o, label: typeof o === 'string' ? o : JSON.stringify(o) };
}

module.exports = {
  type: 'select',
  writesSetting: true,
  fields: ['setting', 'options'],
  validate(item) {
    const errors = [];
    checkSettingKey(item, errors);
    if (!Array.isArray(item.options) || item.options.length === 0) {
      errors.push('"options" に選択肢を1つ以上の配列で書いてください（例: ["off", "on"]）。');
      return errors;
    }
    const seen = [];
    item.options.forEach((o, i) => {
      if (isPlainObject(o) && !('value' in o)) { errors.push(`options[${i}] に "value" がありません。`); return; }
      const { value } = toOption(o);
      if (!isJsonValue(value)) errors.push(`options[${i}] の値が JSON の値ではありません。`);
      if (seen.some(v => sameValue(v, value))) errors.push(`options[${i}] の値 ${JSON.stringify(value)} が重複しています。`);
      seen.push(value);
    });
    return errors;
  },
  normalize(item) {
    return { ...item, options: item.options.map(toOption) };
  },
  acceptValue(item, value) {
    return item.options.some(o => sameValue(o.value, value));
  }
};
