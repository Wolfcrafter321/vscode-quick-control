'use strict';
// activate() が VS Code の API を正しく登録できるかを、偽の vscode モジュールで確かめる。
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const Module = require('node:module');

test('activate でパネルと4つのコマンドを登録し、package.json と一致する', () => {
  const registered = { commands: [], views: [] };
  const event = () => () => ({ dispose() {} });
  const watcher = () => ({ onDidCreate: event(), onDidChange: event(), onDidDelete: event(), dispose() {} });
  const fake = {
    Uri: { file: p => ({ fsPath: p }), joinPath: (u, ...p) => ({ fsPath: path.join(u.fsPath, ...p) }) },
    RelativePattern: class { constructor(base, pattern) { this.base = base; this.pattern = pattern; } },
    window: {
      registerWebviewViewProvider: (id) => { registered.views.push(id); return { dispose() {} }; },
      onDidChangeActiveTextEditor: event()
    },
    commands: { registerCommand: (id) => { registered.commands.push(id); return { dispose() {} }; } },
    workspace: {
      getConfiguration: () => ({ get: () => '' }),
      createFileSystemWatcher: watcher,
      onDidSaveTextDocument: event(),
      onDidChangeConfiguration: event(),
      onDidChangeWorkspaceFolders: event(),
      onDidGrantWorkspaceTrust: event(),
      isTrusted: true,
      fs: { readFile: async () => { const e = new Error('x'); e.code = 'FileNotFound'; throw e; } }
    },
    languages: { getLanguages: async () => [] }
  };
  const original = Module._load;
  Module._load = function (request, ...rest) { return request === 'vscode' ? fake : original.call(this, request, ...rest); };
  try {
    for (const k of Object.keys(require.cache)) if (k.includes(`${path.sep}src${path.sep}`)) delete require.cache[k];
    const ext = require('../src/extension');
    const context = { extensionUri: fake.Uri.file(path.join(__dirname, '..')), subscriptions: [] };
    ext.activate(context);
    context.subscriptions.forEach(s => s.dispose && s.dispose());
  } finally {
    Module._load = original;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.deepEqual(registered.views, pkg.contributes.views.quickControl.map(v => v.id));
  assert.deepEqual([...registered.commands].sort(), pkg.contributes.commands.map(c => c.command).sort());
});
