'use strict';
// コンフィグの中身を検査し、パネルに渡せる形にそろえる。VS Code の API は使わない
// （そのため node --test と scripts/check-config.js からもそのまま使える）。
const { parseJsonc } = require('./jsonc');
const { byType, types } = require('./kinds');
const { isPlainObject } = require('./kinds/util');

const COMMON_FIELDS = ['id', 'type', 'label', 'category', 'description', 'enabled'];
const TOP_FIELDS = ['$schema', 'items', 'lists'];
const LIST_FIELDS = ['id', 'label', 'description', 'items', 'enabled'];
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
 * リスト（プリセット）のブロックを1つ検査する。
 * リスト = サイドバーに並べる項目の id の並び。切り替えると表示する項目と順番が変わる。
 * @param {any} raw
 * @param {number} index
 */
function validateList(raw, index) {
  const errors = [];
  const warnings = [];
  const where = isPlainObject(raw) && typeof raw.id === 'string' ? `リスト ${raw.id}` : `lists[${index}]`;
  if (!isPlainObject(raw)) return { id: where, errors: ['リストは { ... } のオブジェクトで書いてください。'], warnings };
  if (typeof raw.id !== 'string' || !ID_PATTERN.test(raw.id)) {
    errors.push('"id" に英数字・ハイフン・ドット・下線だけの名前を書いてください（例: "python"）。');
  }
  for (const f of ['label', 'description']) {
    if (f in raw && typeof raw[f] !== 'string') errors.push(`"${f}" は文字列で書いてください。`);
  }
  if ('enabled' in raw && typeof raw.enabled !== 'boolean') errors.push('"enabled" は true か false で書いてください。');
  if (!Array.isArray(raw.items) || raw.items.some(x => typeof x !== 'string')) {
    errors.push('"items" に表示する項目の id を文字列の配列で書いてください（例: ["minimap", "font-size"]）。');
  } else {
    const seen = new Set();
    for (const x of raw.items) {
      if (seen.has(x)) warnings.push(`"${x}" が2回書かれています（1回だけ表示します）。`);
      seen.add(x);
    }
  }
  for (const key of Object.keys(raw)) {
    if (!LIST_FIELDS.includes(key) && !key.startsWith('//')) warnings.push(`"${key}" はリストでは使われません（書き間違いかもしれません）。`);
  }
  if (errors.length) return { id: where, errors, warnings };
  const list = {
    id: raw.id,
    label: typeof raw.label === 'string' && raw.label.trim() ? raw.label : raw.id,
    description: raw.description,
    items: [...new Set(raw.items)],
    enabled: raw.enabled !== false
  };
  return { id: where, list, errors, warnings };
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
    return { items, lists: [], problems };
  }
  for (const key of Object.keys(value)) {
    if (!TOP_FIELDS.includes(key)) problems.push({ id: '(ファイル全体)', level: 'warning', message: `"${key}" は使われません。項目は "items" の中に書いてください。`, source });
  }
  if (!Array.isArray(value.items)) {
    problems.push({ id: '(ファイル全体)', level: 'error', message: '"items" を配列で書いてください（例: "items": []）。', source });
    return { items, lists: [], problems };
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

  const lists = [];
  if ('lists' in value && !Array.isArray(value.lists)) {
    problems.push({ id: '(ファイル全体)', level: 'error', message: '"lists" は配列で書いてください（例: "lists": []）。', source });
  } else if (Array.isArray(value.lists)) {
    const listIds = new Set();
    value.lists.forEach((raw, index) => {
      const r = validateList(raw, index);
      r.errors.forEach(message => problems.push({ id: r.id, level: 'error', message, source }));
      r.warnings.forEach(message => problems.push({ id: r.id, level: 'warning', message, source }));
      if (!r.list) return;
      if (listIds.has(r.list.id)) {
        problems.push({ id: r.id, level: 'error', message: 'リストの "id" が同じファイルの中で重複しています。', source });
        return;
      }
      listIds.add(r.list.id);
      lists.push({ ...r.list, source });
    });
  }
  return { items, lists, problems };
}

/**
 * JSONC の文字列を読んで検査する。
 * @param {string} text
 * @param {string} source
 */
function loadConfigText(text, source) {
  const parsed = parseJsonc(text);
  if (!parsed.ok) return { items: [], lists: [], problems: [{ id: '(ファイル全体)', level: 'error', message: parsed.error, source }] };
  return validateConfig(parsed.value, source);
}

/**
 * 複数のコンフィグを合わせる。後のもの（ワークスペース）が同じ id の項目・リストを上書きする。
 * enabled: false の項目・リストは除く。リストの中の id は、どこにもない項目なら注意を出して外す。
 * @param {Array<{items: object[], lists?: object[], problems: object[]}>} results
 */
function mergeConfigs(results) {
  const merge = key => {
    const order = [];
    const map = new Map();
    for (const r of results) {
      for (const x of r[key] || []) {
        if (!map.has(x.id)) order.push(x.id);
        map.set(x.id, x);
      }
    }
    return { all: map, enabled: order.map(id => map.get(id)).filter(x => x.enabled) };
  };
  const problems = results.flatMap(r => r.problems);
  const items = merge('items');
  const lists = merge('lists');
  const enabledIds = new Set(items.enabled.map(i => i.id));
  const resolvedLists = lists.enabled.map(list => {
    for (const id of list.items) {
      if (!items.all.has(id)) problems.push({ id: `リスト ${list.id}`, level: 'warning', message: `項目 "${id}" が見つかりません（"items" にその id のブロックがありません）。`, source: list.source });
    }
    return { ...list, items: list.items.filter(id => enabledIds.has(id)) };
  });
  return { items: items.enabled, lists: resolvedLists, problems };
}

/**
 * 選んだリストに合わせて、表示する項目と順番を決める。
 * listId が空、または見つからないときは全項目（コンフィグの順）。
 * @param {object[]} items
 * @param {Array<{id: string, items: string[]}>} lists
 * @param {string} listId
 * @returns {{items: object[], listId: string}}
 */
/** 最初から用意しているプリセット「何もなし」の id。ユーザーの id には ':' を使えないので重ならない */
const NONE_LIST = ':none';

function applyList(items, lists, listId) {
  if (listId === NONE_LIST) return { items: [], listId };
  const list = listId ? lists.find(l => l.id === listId) : undefined;
  if (!list) return { items, listId: '' };
  const byId = new Map(items.map(i => [i.id, i]));
  return { items: list.items.map(id => byId.get(id)).filter(Boolean), listId: list.id };
}

module.exports = { NONE_LIST, LIST_FIELDS, validateItem, validateList, validateConfig, loadConfigText, mergeConfigs, applyList, DEFAULT_CATEGORY };
