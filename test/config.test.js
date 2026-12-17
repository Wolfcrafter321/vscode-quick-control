'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadConfigText, validateConfig, mergeConfigs } = require('../src/config');

const errorsOf = r => r.problems.filter(p => p.level === 'error').map(p => p.message);

test('同梱の例のコンフィグに問題がない', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'examples', 'quick-control.jsonc'), 'utf8');
  const r = loadConfigText(text, 'example');
  assert.deepEqual(r.problems, []);
  assert.ok(r.items.length >= 5);
  assert.deepEqual([...new Set(r.items.map(i => i.type))].sort(), ['command', 'number', 'select', 'text', 'toggle']);
});

test('label と category を省くと補われる', () => {
  const r = validateConfig({ items: [{ id: 'a', type: 'toggle', setting: 'editor.minimap.enabled' }] }, 'user');
  assert.equal(r.items[0].label, 'a');
  assert.equal(r.items[0].category, '一般');
  assert.equal(r.items[0].on, true);
  assert.equal(r.items[0].off, false);
});

test('壊れたブロックは他のブロックを巻き込まない', () => {
  const r = validateConfig({ items: [
    { id: 'ok', type: 'command', command: 'x.y' },
    { id: 'bad', type: 'select', setting: 'a.b', options: [] },
    { id: 'bad2', type: 'nope' },
    'string'
  ] }, 'user');
  assert.deepEqual(r.items.map(i => i.id), ['ok']);
  assert.equal(errorsOf(r).length, 3);
});

test('id の重複はエラー', () => {
  const r = validateConfig({ items: [
    { id: 'a', type: 'command', command: 'x' },
    { id: 'a', type: 'command', command: 'y' }
  ] }, 'user');
  assert.equal(r.items.length, 1);
  assert.match(errorsOf(r)[0], /重複/);
});

test('知らないフィールドは注意として出る', () => {
  const r = validateConfig({ items: [{ id: 'a', type: 'text', setting: 'a.b', optoins: [] }] }, 'user');
  assert.equal(r.items.length, 1);
  assert.match(r.problems[0].message, /optoins/);
  assert.equal(r.problems[0].level, 'warning');
});

test('"//" で始まるキーはメモとして無視される', () => {
  const r = validateConfig({ items: [{ id: 'a', type: 'text', setting: 'a.b', '//': 'メモ' }] }, 'user');
  assert.deepEqual(r.problems, []);
});

test('ファイル全体の形が違うとエラー', () => {
  assert.equal(errorsOf(validateConfig([], 'user')).length, 1);
  assert.equal(errorsOf(validateConfig({}, 'user')).length, 1);
});

test('ワークスペースが同じ id を上書きし、enabled:false で隠せる', () => {
  const user = validateConfig({ items: [
    { id: 'a', type: 'command', command: 'one', label: 'A' },
    { id: 'b', type: 'command', command: 'two' }
  ] }, 'user');
  const ws = validateConfig({ items: [
    { id: 'a', type: 'command', command: 'three', label: 'A2' },
    { id: 'b', type: 'command', command: 'two', enabled: false },
    { id: 'c', type: 'command', command: 'four' }
  ] }, 'workspace:x');
  const merged = mergeConfigs([user, ws]);
  assert.deepEqual(merged.items.map(i => [i.id, i.label]), [['a', 'A2'], ['c', 'c']]);
});
