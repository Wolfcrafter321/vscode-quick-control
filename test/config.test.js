'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadConfigText, validateConfig, mergeConfigs, applyList } = require('../src/config');

const errorsOf = r => r.problems.filter(p => p.level === 'error').map(p => p.message);

test('同梱の初期コンフィグに問題がない', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'defaults', 'quick-control.jsonc'), 'utf8');
  const r = loadConfigText(text, 'example');
  assert.deepEqual(r.problems, []);
  assert.ok(r.items.length >= 5);
  assert.deepEqual([...new Set(r.items.map(i => i.type))].sort(), ['command', 'number', 'select', 'spacer', 'splitter', 'text', 'toggle']);
  assert.ok(r.lists.length >= 1);
  assert.deepEqual(mergeConfigs([r]).problems, []);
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

const cmd = id => ({ id, type: 'command', command: 'x.' + id });

test('リスト: 書いた順に項目を並べ、選ばなければ全項目', () => {
  const r = validateConfig({
    items: [cmd('a'), cmd('b'), cmd('c')],
    lists: [{ id: 'p', label: 'P', items: ['c', 'a'] }]
  }, 'user');
  const merged = mergeConfigs([r]);
  assert.deepEqual(applyList(merged.items, merged.lists, 'p').items.map(i => i.id), ['c', 'a']);
  assert.deepEqual(applyList(merged.items, merged.lists, '').items.map(i => i.id), ['a', 'b', 'c']);
});

test('リスト: 消えたリストを選んでいたら全項目に戻る', () => {
  const merged = mergeConfigs([validateConfig({ items: [cmd('a')] }, 'user')]);
  assert.deepEqual(applyList(merged.items, merged.lists, 'gone'), { items: merged.items, listId: '' });
});

test('リスト: 存在しない項目は注意を出して外し、隠した項目は黙って外す', () => {
  const user = validateConfig({ items: [cmd('a'), cmd('b')], lists: [{ id: 'p', items: ['a', 'b', 'zzz'] }] }, 'user');
  const ws = validateConfig({ items: [{ ...cmd('b'), enabled: false }] }, 'workspace:w');
  const merged = mergeConfigs([user, ws]);
  assert.deepEqual(merged.lists[0].items, ['a']);
  assert.deepEqual(merged.problems.map(p => p.message), ['項目 "zzz" が見つかりません（"items" にその id のブロックがありません）。']);
});

test('リスト: ワークスペースが同じ id のリストを上書きでき、enabled:false で隠せる', () => {
  const user = validateConfig({ items: [cmd('a'), cmd('b')], lists: [{ id: 'p', items: ['a'] }, { id: 'q', items: ['b'] }] }, 'user');
  const ws = validateConfig({ items: [], lists: [{ id: 'p', items: ['b', 'a'] }, { id: 'q', items: ['b'], enabled: false }] }, 'workspace:w');
  const merged = mergeConfigs([user, ws]);
  assert.deepEqual(merged.lists.map(l => [l.id, l.items]), [['p', ['b', 'a']]]);
});

test('リスト: 書き方の間違いを見つける', () => {
  const errs = raw => validateConfig({ items: [], lists: raw }, 'user').problems.filter(p => p.level === 'error').length;
  assert.equal(errs('no'), 1);
  assert.equal(errs([{ id: 'p' }]), 1);
  assert.equal(errs([{ id: 'p', items: [1] }]), 1);
  assert.equal(errs([{ id: 'p', items: [] }, { id: 'p', items: [] }]), 1);
  const r = validateConfig({ items: [cmd('a')], lists: [{ id: 'p', items: ['a', 'a'], itmes: [] }] }, 'user');
  assert.equal(r.problems.filter(p => p.level === 'warning').length, 2);
  assert.deepEqual(r.lists[0].items, ['a']);
});

test('初期コンフィグ: 「何もなし」と、全項目を並べた「いろいろセット」が先頭にある', () => {
  const text = fs.readFileSync(path.join(__dirname, '..', 'defaults', 'quick-control.jsonc'), 'utf8');
  const merged = mergeConfigs([loadConfigText(text, 'default')]);
  assert.deepEqual(merged.lists.slice(0, 2).map(l => l.label), ['何もなし', 'いろいろセット']);
  assert.deepEqual(applyList(merged.items, merged.lists, 'nothing'), { items: [], listId: 'nothing' });
  assert.deepEqual(merged.lists[1].items, merged.items.map(i => i.id));
});
