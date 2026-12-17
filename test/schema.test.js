'use strict';
// schemas/quick-control.schema.json（エディタでの入力補完と警告に使う）と
// src/kinds（拡張が実際に使う検査）がずれていないかを確かめる。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { kinds, types } = require('../src/kinds');
const { LIST_FIELDS } = require('../src/config');

const schema = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'schemas', 'quick-control.schema.json'), 'utf8'));
const COMMON = ['type', 'id', 'label', 'category', 'description', 'enabled'];

test('スキーマの種類一覧が src/kinds と同じ', () => {
  assert.deepEqual(schema.properties.items.items.properties.type.enum, types);
  assert.deepEqual(Object.keys(schema.definitions).filter(k => k !== 'list').sort(), [...types].sort());
});

for (const kind of kinds) {
  test(`スキーマの "${kind.type}" のフィールドが src/kinds/${kind.type}.js と同じ`, () => {
    const def = schema.definitions[kind.type];
    assert.ok(def, 'definitions にありません');
    assert.deepEqual(Object.keys(def.properties).sort(), [...COMMON, ...kind.fields].sort());
  });
}

test('スキーマのリストのフィールドが src/config.js と同じ', () => {
  assert.deepEqual(Object.keys(schema.definitions.list.properties).sort(), [...LIST_FIELDS].sort());
});

test('package.json の jsonValidation がスキーマを指している', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  const entry = pkg.contributes.jsonValidation.find(j => j.fileMatch === 'quick-control.jsonc');
  assert.ok(entry);
  assert.ok(fs.existsSync(path.join(__dirname, '..', entry.url)));
});
