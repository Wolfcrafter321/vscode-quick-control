'use strict';
// toggle: 設定を2つの値で切り替えるスイッチ。
// 例: { "id": "minimap", "type": "toggle", "label": "ミニマップ", "setting": "editor.minimap.enabled" }
//     on/off を省くと true/false。列挙値なら "on": "on", "off": "off" のように書く。
const { checkSettingKey, isJsonValue, sameValue } = require('./util');

module.exports = {
  type: 'toggle',
  writesSetting: true,
  fields: ['setting', 'on', 'off'],
  validate(item) {
    const errors = [];
    checkSettingKey(item, errors);
    for (const f of ['on', 'off']) {
      if (f in item && !isJsonValue(item[f])) errors.push(`"${f}" には JSON の値を書いてください。`);
    }
    const on = 'on' in item ? item.on : true;
    const off = 'off' in item ? item.off : false;
    if (sameValue(on, off)) errors.push('"on" と "off" が同じ値です。別の値にしてください。');
    return errors;
  },
  normalize(item) {
    return { ...item, on: 'on' in item ? item.on : true, off: 'off' in item ? item.off : false };
  },
  acceptValue(item, value) {
    return sameValue(value, item.on) || sameValue(value, item.off);
  }
};
