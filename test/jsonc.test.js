'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseJsonc } = require('../src/jsonc');

test('コメントと末尾カンマを読める', () => {
  const r = parseJsonc('// 先頭\n{ /* a */ "a": "x // y", "b": [1, 2,], }\n');
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { a: 'x // y', b: [1, 2] });
});

test('文字列の中のエスケープと記号を壊さない', () => {
  const r = parseJsonc('{"a": "\\"/* no */\\"", "b": "],"}');
  assert.deepEqual(r.value, { a: '"/* no */"', b: '],' });
});

test('BOM 付きでも読める', () => {
  assert.equal(parseJsonc('\ufeff{"items": []}').ok, true);
});

test('壊れた JSON は行と列つきのエラーになる', () => {
  const r = parseJsonc('{\n  "a": 1\n  "b": 2\n}');
  assert.equal(r.ok, false);
  assert.equal(r.line, 3);
});

test('空ファイルはエラー', () => {
  assert.equal(parseJsonc('  // だけ\n').ok, false);
});
