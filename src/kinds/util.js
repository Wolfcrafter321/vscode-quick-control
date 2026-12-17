'use strict';
// 種類（kind）モジュールが共通で使う小さな道具。VS Code の API は使わない。

function isPlainObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** JSON として同じ値か（キーの順番は問わない） */
function sameValue(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => Object.prototype.hasOwnProperty.call(b, k) && sameValue(a[k], b[k]));
}

/** 設定キー（例: editor.fontSize）の形を確かめる */
function checkSettingKey(item, errors) {
  if (typeof item.setting !== 'string' || !item.setting.trim()) {
    errors.push('"setting" に VS Code の設定キー（例: "editor.fontSize"）を書いてください。');
  } else if (!/^[A-Za-z0-9_$@\-\[\].]+$/.test(item.setting)) {
    errors.push(`"setting" の値 "${item.setting}" は設定キーの形ではありません。`);
  }
}

function isJsonValue(v) {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (typeof v === 'number') return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(isJsonValue);
  if (isPlainObject(v)) return Object.values(v).every(isJsonValue);
  return false;
}

module.exports = { isPlainObject, sameValue, checkSettingKey, isJsonValue };
