'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { byType } = require('../src/kinds');
const { validateConfig } = require('../src/config');

const one = raw => validateConfig({ items: [raw] }, 'test');
const item = raw => one(raw).items[0];

test('toggle: on/off の値だけ受け付ける', () => {
  const t = item({ id: 'a', type: 'toggle', setting: 'x.y', on: 'on', off: 'off' });
  const k = byType.get('toggle');
  assert.equal(k.acceptValue(t, 'on'), true);
  assert.equal(k.acceptValue(t, 'off'), true);
  assert.equal(k.acceptValue(t, 'onUnlessPressed'), false);
  assert.equal(one({ id: 'a', type: 'toggle', setting: 'x.y', on: 1, off: 1 }).items.length, 0);
});

test('select: 選択肢の値だけ受け付ける。オブジェクトの値も比べられる', () => {
  const s = item({ id: 'a', type: 'select', setting: 'x.y', options: ['a', { value: { k: 1, j: 2 }, label: 'obj' }] });
  const k = byType.get('select');
  assert.deepEqual(s.options[0], { value: 'a', label: 'a' });
  assert.equal(k.acceptValue(s, 'a'), true);
  assert.equal(k.acceptValue(s, { j: 2, k: 1 }), true);
  assert.equal(k.acceptValue(s, 'b'), false);
  assert.equal(one({ id: 'a', type: 'select', setting: 'x.y', options: ['a', 'a'] }).items.length, 0);
});

test('number: 範囲の中の数だけ受け付ける', () => {
  const n = item({ id: 'a', type: 'number', setting: 'x.y', min: 1, max: 3 });
  const k = byType.get('number');
  assert.equal(k.acceptValue(n, 2), true);
  assert.equal(k.acceptValue(n, 4), false);
  assert.equal(k.acceptValue(n, '2'), false);
  assert.equal(k.acceptValue(n, NaN), false);
  assert.equal(one({ id: 'a', type: 'number', setting: 'x.y', min: 5, max: 1 }).items.length, 0);
  assert.equal(one({ id: 'a', type: 'number', setting: 'x.y', step: 0 }).items.length, 0);
});

test('text: 文字列だけ受け付ける', () => {
  const t = item({ id: 'a', type: 'text', setting: 'x.y' });
  assert.equal(byType.get('text').acceptValue(t, 'abc'), true);
  assert.equal(byType.get('text').acceptValue(t, 1), false);
});

test('command: 設定は書かず、args は配列', () => {
  const c = item({ id: 'a', type: 'command', command: 'x.y' });
  assert.deepEqual(c.args, []);
  assert.equal(byType.get('command').writesSetting, false);
  assert.equal(one({ id: 'a', type: 'command', command: 'x', args: 'no' }).items.length, 0);
  assert.equal(one({ id: 'a', type: 'command' }).items.length, 0);
});

test('setting が無い・形が違うとエラー', () => {
  assert.equal(one({ id: 'a', type: 'text' }).items.length, 0);
  assert.equal(one({ id: 'a', type: 'text', setting: 'has space' }).items.length, 0);
});

test('splitter: 設定は書かず、label と category を省くと空のまま（線だけ・置いた場所）', () => {
  const s = item({ id: 'sep', type: 'splitter' });
  assert.equal(s.label, '');
  assert.equal(s.category, '');
  assert.equal(byType.get('splitter').writesSetting, false);
  assert.equal(byType.get('splitter').acceptValue(s, true), false);
  const labeled = item({ id: 'sep2', type: 'splitter', label: 'ファイル', category: 'エディタ' });
  assert.equal(labeled.label, 'ファイル');
  assert.equal(labeled.category, 'エディタ');
  assert.equal(one({ id: 'sep3', type: 'splitter', setting: 'x.y' }).problems.filter(p => p.level === 'warning').length, 1);
});

test('spacer: 設定は書かず、size は small / medium / large（省くと medium）', () => {
  const s = item({ id: 'gap', type: 'spacer' });
  assert.equal(s.size, 'medium');
  assert.equal(s.label, '');
  assert.equal(s.category, '');
  assert.equal(byType.get('spacer').writesSetting, false);
  assert.equal(byType.get('spacer').acceptValue(s, true), false);
  assert.equal(item({ id: 'gap2', type: 'spacer', size: 'large' }).size, 'large');
  assert.ok(one({ id: 'gap3', type: 'spacer', size: 'huge' }).problems.length >= 1);
});
