'use strict';
// command: VS Code のコマンドを実行するボタン。設定は書き換えない。
// 例: { "id": "format", "type": "command", "label": "整形", "command": "editor.action.formatDocument" }
//     "args" でコマンドに渡す引数（配列）、"confirm" で実行前の確認文を指定できる。
const { isJsonValue } = require('./util');

module.exports = {
  type: 'command',
  writesSetting: false,
  fields: ['command', 'args', 'confirm'],
  validate(item) {
    const errors = [];
    if (typeof item.command !== 'string' || !item.command.trim()) {
      errors.push('"command" に実行する VS Code のコマンドID（例: "editor.action.formatDocument"）を書いてください。');
    }
    if ('args' in item && (!Array.isArray(item.args) || !isJsonValue(item.args))) errors.push('"args" は配列で書いてください。');
    if ('confirm' in item && typeof item.confirm !== 'string') errors.push('"confirm" は確認に出す文を文字列で書いてください。');
    return errors;
  },
  normalize(item) {
    return { ...item, args: Array.isArray(item.args) ? item.args : [] };
  },
  acceptValue() {
    return false;
  }
};
