'use strict';
// コンフィグの中身を検査し、パネルに渡せる形にそろえる。VS Code の API は使わない
// （そのため node --test と scripts/check-config.js からもそのまま使える）。
const { parseJsonc } = require('./jsonc');
const { byType, types } = require('./kinds');
const { isPlainObject } = require('./kinds/util');

const COMMON_FIELDS = ['id', 'type', 'label', 'category', 'description', 'enabled'];
const TOP_FIELDS = ['$schema', 'items'];
const DEFAULT_CATEGORY = '一般';
const ID_PATTERN = /^[A-Za-z0-9_.-]+$/;

/**
 * 1ブロック（1機能）を検査する。
 * @param {any} raw
 * @param {number} index
 * @returns {{item?: object, errors: string[], warnings: string[], id: string}}
 */
function validateItem(raw, index) {
  const errors = [];
  const warnings = [];
  const where = isPlainObject(raw) && typeof raw.id === 'string' ? raw.id : `items[${index}]`;
  if (!isPlainObject(raw)) return { id: where, errors: ['ブロックは { ... } のオブジェクトで書いてください。'], warnings };

  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    errors.push('"id" に英数字・ハイフン・ドット・下線だけの名前を書いてください（例: "font-size"）。');
  }
  const kind = byType.get(raw.type);
  if (!kind) {
    errors.push(`"type" は ${types.map(t => `"${t}"`).join(' / ')} のどれかにしてください。`);
    return { id: where, errors, warnings };
  }
  for (const f of ['label', 'category', 'description']) {
    if (f in raw && typeof raw[f] !== 'string') errors.push(`"${f}" は文字列で書いてください。`);
  }
  if ('enabled' in raw && typeof raw.enabled !== 'boolean') errors.push('"enabled" は true か false で書いてください。');
  errors.push(...kind.validate(raw));

  const known = new Set([...COMMON_FIELDS, ...kind.fields]);
  for (const key of Object.keys(raw)) {
    if (!known.has(key) && !key.startsWith('//')) warnings.push(`"${key}" は "${raw.type}" では使われません（書き間違いかもしれません）。`);
  }
  if (errors.length) return { id: where, errors, warnings };

  const item = kind.normalize({
    ...raw,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : raw.id,
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category : DEFAULT_CATEGORY,
    enabled: raw.enabled !== false
  });
  return { id: where, item, errors, warnings };
}

/**
 * コンフィグ全体（読み込み済みの値）を検査する。
 * @param {any} value
 * @param {string} source 出どころ（'user' / 'workspace:<フォルダ名>' / 'example' など）
 */
function validateConfig(value, source) {
  const problems = []; // { id, level: 'error'|'warning', message, source }
  const items = [];
  if (!isPlainObject(value)) {
    problems.push({ id: '(ファイル全体)', level: 'error', message: 'ファイル全体を { "items": [ ... ] } の形にしてください。', source });
    return { items, problems };
  }
  for (const key of Object.keys(value)) {
    if (!TOP_FIELDS.includes(key)) problems.push({ id: '(ファイル全体)', level: 'warning', message: `"${key}" は使われません。項目は "items" の中に書いてください。`, source });
  }
  if (!Array.isArray(value.items)) {
    problems.push({ id: '(ファイル全体)', level: 'error', message: '"items" を配列で書いてください（例: "items": []）。', source });
    return { items, problems };
  }
  const ids = new Set();
  value.items.forEach((raw, index) => {
    const r = validateItem(raw, index);
    r.errors.forEach(message => problems.push({ id: r.id, level: 'error', message, source }));
    r.warnings.forEach(message => problems.push({ id: r.id, level: 'warning', message, source }));
    if (!r.item) return;
    if (ids.has(r.item.id)) {
      problems.push({ id: r.item.id, level: 'error', message: `"id" が同じファイルの中で重複しています。`, source });
      return;
    }
    ids.add(r.item.id);
    items.push({ ...r.item, source });
  });
  return { items, problems };
}

/**
 * JSONC の文字列を読んで検査する。
 * @param {string} text
 * @param {string} source
 */
function loadConfigText(text, source) {
  const parsed = parseJsonc(text);
  if (!parsed.ok) return { items: [], problems: [{ id: '(ファイル全体)', level: 'error', message: parsed.error, source }] };
  return validateConfig(parsed.value, source);
}

/**
 * 複数のコンフィグを合わせる。後のもの（ワークスペース）が同じ id の項目を上書きする。
 * enabled: false の項目は除く。
 * @param {Array<{items: object[], problems: object[]}>} results
 */
function mergeConfigs(results) {
  const order = [];
  const map = new Map();
  const problems = [];
  for (const r of results) {
    problems.push(...r.problems);
    for (const item of r.items) {
      if (!map.has(item.id)) order.push(item.id);
      map.set(item.id, item);
    }
  }
  return { items: order.map(id => map.get(id)).filter(i => i.enabled), problems };
}

module.exports = { validateItem, validateConfig, loadConfigText, mergeConfigs, DEFAULT_CATEGORY };
