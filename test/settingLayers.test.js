'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { winningLayer, ownField } = require('../src/settingLayers');

test('一番優先度の高い階層を返す', () => {
  assert.equal(winningLayer({ defaultValue: 1 }).field, 'defaultValue');
  assert.equal(winningLayer({ defaultValue: 1, globalValue: 2, workspaceValue: 3 }).field, 'workspaceValue');
});

test('言語別の値は、範囲の狭い言語なしの値より優先される', () => {
  assert.equal(winningLayer({ workspaceFolderValue: 1, globalLanguageValue: 2 }).field, 'globalLanguageValue');
});

test('inspect の結果がなければ null', () => {
  assert.equal(winningLayer(undefined), null);
  assert.equal(winningLayer({}), null);
});

test('保存先と言語から inspect のフィールド名を決める', () => {
  assert.equal(ownField('global', false), 'globalValue');
  assert.equal(ownField('workspace', true), 'workspaceLanguageValue');
});
