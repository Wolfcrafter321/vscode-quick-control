'use strict';
// VS Code を起動せずに、拡張側（src/panel.js）のやり取りを確かめる。
// 'vscode' モジュールは必要な部分だけを持つ偽物に差し替える。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

function makeFakeVscode(configFile) {
  const store = { global: {}, workspace: {} };
  const defaults = { 'editor.inlayHints.enabled': 'on', 'editor.fontSize': 14 };
  const calls = { update: [], commands: [] };
  const toUri = p => ({ fsPath: p, toString: () => 'file://' + p });
  const vscode = {
    Uri: { file: toUri, joinPath: (u, ...parts) => toUri(path.join(u.fsPath, ...parts)) },
    ConfigurationTarget: { Global: 1, Workspace: 2 },
    workspace: {
      isTrusted: true,
      workspaceFolders: undefined,
      fs: {
        readFile: async uri => {
          try { return fs.readFileSync(uri.fsPath); } catch (e) { const err = new Error(e.message); err.code = 'FileNotFound'; throw err; }
        }
      },
      getConfiguration(section) {
        if (section === 'quickControl') return { get: k => (k === 'configFile' ? configFile : undefined) };
        return {
          inspect: key => (key in defaults ? { key, defaultValue: defaults[key], globalValue: store.global[key], workspaceValue: store.workspace[key] } : { key }),
          get: key => store.workspace[key] ?? store.global[key] ?? defaults[key],
          update: async (key, value, target, lang) => {
            calls.update.push({ key, value, target, lang });
            const s = target === 2 ? store.workspace : store.global;
            if (value === undefined) delete s[key]; else s[key] = value;
          }
        };
      }
    },
    window: { activeTextEditor: undefined, showWarningMessage: async () => '実行' },
    languages: { getLanguages: async () => ['python', 'javascript'] },
    commands: { executeCommand: async (...args) => { calls.commands.push(args); } }
  };
  return { vscode, store, calls };
}

function loadPanelWith(fake) {
  const original = Module._load;
  Module._load = function (request, ...rest) {
    if (request === 'vscode') return fake;
    return original.call(this, request, ...rest);
  };
  try {
    for (const k of Object.keys(require.cache)) if (k.includes(`${path.sep}src${path.sep}`)) delete require.cache[k];
    return require('../src/panel').QuickControlPanel;
  } finally {
    Module._load = original;
  }
}

async function setup(configText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-'));
  const file = path.join(dir, 'quick-control.jsonc');
  if (configText !== null) fs.writeFileSync(file, configText);
  const fake = makeFakeVscode(file);
  const QuickControlPanel = loadPanelWith(fake.vscode);
  const memento = new Map();
  const globalState = { get: (k, d) => (memento.has(k) ? memento.get(k) : d), update: async (k, v) => { memento.set(k, v); } };
  const panel = new QuickControlPanel({ extensionUri: fake.vscode.Uri.file(path.join(__dirname, '..')), globalState });
  const posted = [];
  panel.view = { webview: { postMessage: async m => { posted.push(m); } } };
  await panel.onMessage({ type: 'ready' });
  const last = type => [...posted].reverse().find(m => m.type === type);
  return { panel, fake, posted, last, memento };
}

const CONFIG = `{
  // テスト用
  "items": [
    { "id": "hints", "type": "toggle", "setting": "editor.inlayHints.enabled", "on": "on", "off": "off" },
    { "id": "size", "type": "number", "setting": "editor.fontSize", "min": 8, "max": 40 },
    { "id": "ghost", "type": "toggle", "setting": "no.such.setting" },
    { "id": "fmt", "type": "command", "command": "editor.action.formatDocument", "args": [1] },
  ],
  "lists": [ { "id": "small", "label": "少なめ", "items": ["fmt", "hints"] } ],
}`;

test('コンフィグの項目と実効値を画面に送る', async () => {
  const { last } = await setup(CONFIG);
  const state = last('state');
  assert.equal(state.usingExample, false);
  assert.deepEqual(state.items.map(i => i.id), ['hints', 'size', 'ghost', 'fmt']);
  const hints = state.items[0];
  assert.equal(hints.effective, 'on');
  assert.equal(hints.ownSet, false);
  assert.equal(state.items[2].unknownSetting, true);
  assert.deepEqual(state.languages, ['javascript', 'python']);
});

test('許された値だけ書き込み、それ以外はエラーを返す', async () => {
  const { panel, fake, last } = await setup(CONFIG);
  await panel.onMessage({ type: 'set', id: 'hints', value: 'off', target: 'global', language: '' });
  assert.deepEqual(fake.calls.update.at(-1), { key: 'editor.inlayHints.enabled', value: 'off', target: 1, lang: false });
  assert.equal(last('state').items[0].own, 'off');

  await panel.onMessage({ type: 'set', id: 'size', value: 99, target: 'global', language: '' });
  assert.equal(fake.calls.update.length, 1);
  assert.match(last('error').message, /設定できません/);

  await panel.onMessage({ type: 'set', id: 'hints', reset: true, target: 'global', language: '' });
  assert.equal(fake.calls.update.at(-1).value, undefined);
});

test('画面の保存先・言語が古いときは書き込まない', async () => {
  const { panel, fake } = await setup(CONFIG);
  await panel.onMessage({ type: 'set', id: 'hints', value: 'off', target: 'global', language: 'python' });
  assert.equal(fake.calls.update.length, 0);
});

test('ワークスペースの値が優先されていると知らせる', async () => {
  const { panel, fake, last } = await setup(CONFIG);
  fake.store.workspace['editor.fontSize'] = 20;
  await panel.sync();
  const size = last('state').items.find(i => i.id === 'size');
  assert.equal(size.effective, 20);
  assert.equal(size.winner, 'ワークスペース');
});

test('コマンド項目を引数つきで実行する', async () => {
  const { panel, fake } = await setup(CONFIG);
  await panel.onMessage({ type: 'run', id: 'fmt' });
  assert.deepEqual(fake.calls.commands.at(-1), ['editor.action.formatDocument', 1]);
});

test('知らないメッセージや許可していないコマンドは無視する', async () => {
  const { panel, fake } = await setup(CONFIG);
  await panel.onMessage({ type: 'command', command: 'workbench.action.terminal.new' });
  await panel.onMessage({ type: 'whatever' });
  await panel.onMessage(null);
  assert.equal(fake.calls.commands.length, 0);
});

test('コンフィグが無ければ例を表示する', async () => {
  const { last } = await setup(null);
  const state = last('state');
  assert.equal(state.usingExample, true);
  assert.ok(state.items.length > 0);
});

test('壊れたコンフィグは問題として表示し、例は出さない', async () => {
  const { last } = await setup('{ "items": [ { "id": "a" "type": "x" } ] }');
  const state = last('state');
  assert.equal(state.usingExample, false);
  assert.equal(state.items.length, 0);
  assert.match(state.problems[0].message, /JSON の書き方/);
});

test('リストを切り替えると表示する項目と順番が変わり、選択を覚える', async () => {
  const { panel, last, memento } = await setup(CONFIG);
  assert.deepEqual(last('state').lists, [{ id: 'small', label: '少なめ', description: undefined, count: 2 }]);
  await panel.onMessage({ type: 'list', id: 'small' });
  let state = last('state');
  assert.equal(state.list, 'small');
  assert.deepEqual(state.items.map(i => i.id), ['fmt', 'hints']);
  assert.equal(state.totalItems, 4);
  assert.equal(memento.get('quickControl.list'), 'small');

  await panel.onMessage({ type: 'list', id: 'nope' });
  assert.equal(last('state').list, 'small');

  await panel.onMessage({ type: 'list', id: '' });
  state = last('state');
  assert.equal(state.list, '');
  assert.equal(state.items.length, 4);
});

test('リストに無い項目でも、コンフィグにあれば書き込める', async () => {
  const { panel, fake } = await setup(CONFIG);
  await panel.onMessage({ type: 'list', id: 'small' });
  await panel.onMessage({ type: 'set', id: 'size', value: 12, target: 'global', language: '' });
  assert.equal(fake.calls.update.at(-1).value, 12);
});

test('コンフィグを初期状態に戻すと、前のファイルはバックアップに残る', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qc-reset-'));
  const file = path.join(dir, 'quick-control.jsonc');
  fs.writeFileSync(file, '{ "items": [] } // 自分の設定');
  const { vscode } = makeFakeVscode(file);
  Object.assign(vscode.workspace.fs, {
    createDirectory: async uri => fs.mkdirSync(uri.fsPath, { recursive: true }),
    writeFile: async (uri, data) => fs.writeFileSync(uri.fsPath, data),
    copy: async (from, to) => fs.copyFileSync(from.fsPath, to.fsPath, fs.constants.COPYFILE_EXCL)
  });
  vscode.window.showWarningMessage = async () => '置き換える';
  vscode.window.showTextDocument = async () => {};
  loadPanelWith(vscode);
  const original = Module._load;
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : original.call(this, request, ...rest); };
  try {
    const { resetUserConfig, backupName } = require('../src/configLoader');
    assert.equal(backupName('quick-control.jsonc', new Date(2026, 11, 17, 7, 5, 9)), 'quick-control.backup-20261217-070509.jsonc');
    const backup = await resetUserConfig({ fsPath: path.join(__dirname, '..') });
    assert.equal(fs.readFileSync(backup, 'utf8'), '{ "items": [] } // 自分の設定');
    assert.equal(fs.readFileSync(file, 'utf8'), fs.readFileSync(path.join(__dirname, '..', 'defaults', 'quick-control.jsonc'), 'utf8'));
  } finally {
    Module._load = original;
  }
});

test('区切り線は件数に数えず、値の書き込みや実行もしない', async () => {
  const { panel, last, fake } = await setup(`{
    "items": [
      { "id": "hints", "type": "toggle", "setting": "editor.inlayHints.enabled", "on": "on", "off": "off" },
      { "id": "sep", "type": "splitter", "label": "操作" },
      { "id": "fmt", "type": "command", "command": "editor.action.formatDocument" }
    ],
    "lists": [ { "id": "two", "items": ["sep", "fmt"] } ]
  }`);
  const state = last('state');
  assert.deepEqual(state.items.map(i => i.id), ['hints', 'sep', 'fmt']);
  assert.equal(state.totalItems, 2);
  assert.equal(state.lists[0].count, 1);
  await panel.onMessage({ type: 'set', id: 'sep', value: true, target: 'global', language: '' });
  await panel.onMessage({ type: 'run', id: 'sep' });
  assert.equal(fake.calls.update.length, 0);
  assert.equal(fake.calls.commands.length, 0);
});
