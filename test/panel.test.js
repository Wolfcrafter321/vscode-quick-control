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
  const panel = new QuickControlPanel({ extensionUri: fake.vscode.Uri.file(path.join(__dirname, '..')) });
  const posted = [];
  panel.view = { webview: { postMessage: async m => { posted.push(m); } } };
  await panel.onMessage({ type: 'ready' });
  const last = type => [...posted].reverse().find(m => m.type === type);
  return { panel, fake, posted, last };
}

const CONFIG = `{
  // テスト用
  "items": [
    { "id": "hints", "type": "toggle", "setting": "editor.inlayHints.enabled", "on": "on", "off": "off" },
    { "id": "size", "type": "number", "setting": "editor.fontSize", "min": 8, "max": 40 },
    { "id": "ghost", "type": "toggle", "setting": "no.such.setting" },
    { "id": "fmt", "type": "command", "command": "editor.action.formatDocument", "args": [1] },
  ],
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
