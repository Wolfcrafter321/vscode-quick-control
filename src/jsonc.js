'use strict';
// JSONC（コメントと末尾カンマ付きJSON）を読むための小さなパーサ。
// 外部依存を持たないため自前で実装している。VS Code の API は使わない。

/**
 * コメントと末尾カンマを空白に置き換える。文字位置と改行は保つので、
 * JSON.parse のエラー位置をそのまま元の行・列に対応させられる。
 * @param {string} text
 * @returns {string}
 */
function stripJsonc(text) {
  const out = text.split('');
  let i = 0;
  let inString = false;
  let lastSignificant = -1; // 文字列外で最後に見た意味のある文字の位置
  while (i < out.length) {
    const ch = out[i];
    if (inString) {
      if (ch === '\\') { i += 2; continue; }
      if (ch === '"') { inString = false; lastSignificant = i; }
      i++;
      continue;
    }
    if (ch === '"') { inString = true; i++; continue; }
    if (ch === '/' && out[i + 1] === '/') {
      while (i < out.length && out[i] !== '\n') { out[i] = ' '; i++; }
      continue;
    }
    if (ch === '/' && out[i + 1] === '*') {
      out[i] = ' '; out[i + 1] = ' '; i += 2;
      while (i < out.length && !(out[i] === '*' && out[i + 1] === '/')) {
        if (out[i] !== '\n' && out[i] !== '\r') out[i] = ' ';
        i++;
      }
      if (i < out.length) { out[i] = ' '; out[i + 1] = ' '; i += 2; }
      continue;
    }
    if (ch === '}' || ch === ']') {
      if (lastSignificant >= 0 && out[lastSignificant] === ',') out[lastSignificant] = ' ';
    }
    if (!/\s/.test(ch)) lastSignificant = i;
    i++;
  }
  return out.join('');
}

/**
 * 位置（0始まり）を行・列（1始まり）に変換する。
 * @param {string} text
 * @param {number} position
 */
function lineColumn(text, position) {
  const before = text.slice(0, Math.max(0, position));
  const lines = before.split('\n');
  return { line: lines.length, column: lines[lines.length - 1].length + 1 };
}

/**
 * JSONC を読む。失敗しても例外は投げず、行・列つきのエラーを返す。
 * @param {string} text
 * @returns {{ok: true, value: any} | {ok: false, error: string, line?: number, column?: number}}
 */
function parseJsonc(text) {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const stripped = stripJsonc(source);
  if (!stripped.trim()) return { ok: false, error: 'ファイルが空です。' };
  try {
    return { ok: true, value: JSON.parse(stripped) };
  } catch (e) {
    const message = String((e && e.message) || e);
    const m = /position (\d+)/.exec(message);
    if (m) {
      const { line, column } = lineColumn(stripped, Number(m[1]));
      return { ok: false, error: `JSON の書き方が正しくありません（${line}行 ${column}列付近）: ${message}`, line, column };
    }
    return { ok: false, error: `JSON の書き方が正しくありません: ${message}` };
  }
}

module.exports = { stripJsonc, parseJsonc, lineColumn };
