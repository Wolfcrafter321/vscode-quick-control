'use strict';
// src/configLoader.js のうち、OS のファイル画面とワークスペース用コンフィグを扱う部分を確かめる。
// 'vscode' は実際のファイルを読み書きする偽物に差し替える（パスに空白を含めて試す）。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');

const ROOT = path.join(__dirname, '..');

function makeFake({ configFile, folders = [], answer, revealFails = false }) {
  const calls = { commands: [], info: [], shown: [], clipboard: [] };
  const toUri = p => ({ fsPath: p, toString: () => 'file://' + p });
  const notFound = e => { const err = new Error(e.message); err.code = 'FileNotFound'; return err; };
  const vscode = {
    Uri: { file: toUri, joinPath: (u, ...parts) => toUri(path.join(u.fsPath, ...parts)) },
    FileType: { File: 1, Directory: 2 },
    workspace: {
      isTrusted: true,
      workspaceFolders: folders.map(f => ({ name: path.basename(f), uri: toUri(f) })),
      getConfiguration: () => ({ get: k => (k === 'configFile' ? configFile : undefined) }),
      fs: {
        readFile: async uri => { try { return fs.readFileSync(uri.fsPath); } catch (e) { throw notFound(e); } },
        writeFile: async (uri, data) => fs.writeFileSync(uri.fsPath, data),
        createDirectory: async uri => fs.mkdirSync(uri.fsPath, { recursive: true }),
        readDirectory: async uri => {
          try {
            return fs.readdirSync(uri.fsPath, { withFileTypes: true }).map(d => [d.name, d.isDirectory() ? 2 : 1]);
          } catch (e) { throw notFound(e); }
        }
      }
    },
    window: {
      showInformationMessage: async (message, ...rest) => { calls.info.push({ message, rest }); return answer; },
      showTextDocument: async uri => { calls.shown.push(uri.fsPath); }
    },
    env: { clipboard: { writeText: async t => { calls.clipboard.push(t); } } },
    commands: {
      executeCommand: async (...args) => {
        calls.commands.push(args);
        if (revealFails) throw new Error("command 'revealFileInOS' not found");
      }
    }
  };
  return { vscode, calls };
}

function loadWith(fake) {
  const original = Module._load;
  Module._load = function (request, ...rest) { return request === 'vscode' ? fake : original.call(this, request, ...rest); };
  try {
    for (const k of Object.keys(require.cache)) if (k.includes(`${path.sep}src${path.sep}`)) delete require.cache[k];
    return require('../src/configLoader');
  } finally {
    Module._load = original;
  }
}

function tempDir() {
  // Mac の「Wolfy2027 Homepage」のように、空白を含む場所で試す
  return fs.mkdtempSync(path.join(os.tmpdir(), 'qc loader '));
}

test('フォルダを開くは、コンフィグを選んだ状態で OS のファイル画面に出す（隠しフォルダでも中が見える）', async () => {
  const dir = path.join(tempDir(), '.vscode-quick-control');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'quick-control.jsonc');
  fs.writeFileSync(file, '{}');
  const { vscode, calls } = makeFake({ configFile: file });
  const loader = loadWith(vscode);
  assert.equal(await loader.openBackupFolder(), true);
  assert.equal(calls.commands.length, 1);
  assert.equal(calls.commands[0][0], 'revealFileInOS');
  assert.equal(calls.commands[0][1].fsPath, file);
});

test('コンフィグが無ければ、いちばん新しいバックアップを選ぶ。それも無ければフォルダ', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'quick-control.jsonc');
  const { vscode } = makeFake({ configFile: file });
  const loader = loadWith(vscode);
  assert.equal((await loader.revealTarget()).fsPath, dir);
  fs.writeFileSync(path.join(dir, 'quick-control.backup-20261217-072800.jsonc'), '{}');
  fs.writeFileSync(path.join(dir, 'quick-control.backup-20261219-101500.jsonc'), '{}');
  fs.writeFileSync(path.join(dir, 'memo.txt'), '');
  assert.equal((await loader.revealTarget()).fsPath, path.join(dir, 'quick-control.backup-20261219-101500.jsonc'));
});

test('フォルダがまだ無いときは開かずに案内する', async () => {
  const file = path.join(tempDir(), 'nothing-here', 'quick-control.jsonc');
  const { vscode, calls } = makeFake({ configFile: file });
  const loader = loadWith(vscode);
  assert.equal(await loader.openBackupFolder(), false);
  assert.equal(calls.commands.length, 0);
  assert.match(calls.info[0].message, /まだフォルダがありません/);
});

test('ファイル画面を開けない環境では、場所を見せてコピーできる', async () => {
  const dir = tempDir();
  const file = path.join(dir, 'quick-control.jsonc');
  fs.writeFileSync(file, '{}');
  const { vscode, calls } = makeFake({ configFile: file, revealFails: true, answer: '場所をコピー' });
  const loader = loadWith(vscode);
  assert.equal(await loader.openBackupFolder(), false);
  assert.ok(calls.info[0].message.includes(dir));
  assert.deepEqual(calls.clipboard, [dir]);
});

test('フォルダ専用のコンフィグは、確かめてから作る。やめたら何も作らない', async () => {
  const folder = path.join(tempDir(), 'Wolfy2027 Homepage');
  fs.mkdirSync(folder);
  const user = path.join(tempDir(), 'quick-control.jsonc');
  const target = path.join(folder, '.vscode', 'quick-control.jsonc');

  let fake = makeFake({ configFile: user, folders: [folder], answer: undefined });
  let loader = loadWith(fake.vscode);
  assert.equal(await loader.openWorkspaceConfig(fake.vscode.Uri.file(ROOT)), undefined);
  assert.equal(fs.existsSync(target), false);
  assert.equal(fake.calls.info[0].rest[0].modal, true);
  assert.ok(fake.calls.info[0].rest[0].detail.includes(target));

  fake = makeFake({ configFile: user, folders: [folder], answer: 'このフォルダ用に作る' });
  loader = loadWith(fake.vscode);
  assert.equal(await loader.openWorkspaceConfig(fake.vscode.Uri.file(ROOT)), 'workspace');
  assert.equal(fs.existsSync(target), true);
  assert.deepEqual(fake.calls.shown, [target]);

  // もうあるときは聞かずに開く
  fake = makeFake({ configFile: user, folders: [folder], answer: undefined });
  loader = loadWith(fake.vscode);
  assert.equal(await loader.openWorkspaceConfig(fake.vscode.Uri.file(ROOT)), 'workspace');
  assert.equal(fake.calls.info.length, 0);
});

test('確かめる画面で「ユーザー用コンフィグを開く」を選ぶと、フォルダには作らずユーザー用を開く', async () => {
  const folder = tempDir();
  const user = path.join(tempDir(), 'sub', 'quick-control.jsonc');
  const { vscode, calls } = makeFake({ configFile: user, folders: [folder], answer: 'ユーザー用コンフィグを開く' });
  const loader = loadWith(vscode);
  assert.equal(await loader.openWorkspaceConfig(vscode.Uri.file(ROOT)), 'user');
  assert.equal(fs.existsSync(path.join(folder, '.vscode')), false);
  assert.equal(fs.existsSync(user), true);
  assert.deepEqual(calls.shown, [user]);
});

test('ユーザー用が無く、空のフォルダ専用コンフィグだけがあっても、初期コンフィグの項目を出す', async () => {
  const folder = tempDir();
  fs.mkdirSync(path.join(folder, '.vscode'));
  fs.writeFileSync(path.join(folder, '.vscode', 'quick-control.jsonc'), '{ "items": [] }');
  const user = path.join(tempDir(), 'quick-control.jsonc');
  const { vscode } = makeFake({ configFile: user, folders: [folder] });
  const loader = loadWith(vscode);
  const loaded = await loader.loadAll(vscode.Uri.file(ROOT));
  assert.equal(loaded.usingExample, true);
  assert.ok(loaded.items.length > 0);
  assert.equal(loaded.problems.length, 0);
});

test('フォルダ専用コンフィグは初期コンフィグの上に重なる（同じ id で隠せる）', async () => {
  const folder = tempDir();
  fs.mkdirSync(path.join(folder, '.vscode'));
  fs.writeFileSync(path.join(folder, '.vscode', 'quick-control.jsonc'),
    '{ "items": [ { "id": "zen-mode", "type": "command", "command": "workbench.action.toggleZenMode", "enabled": false } ] }');
  const user = path.join(tempDir(), 'quick-control.jsonc');
  const { vscode } = makeFake({ configFile: user, folders: [folder] });
  const loader = loadWith(vscode);
  const loaded = await loader.loadAll(vscode.Uri.file(ROOT));
  assert.equal(loaded.items.some(i => i.id === 'zen-mode'), false);
  assert.ok(loaded.items.length > 0);
});

test('AI 用の説明の前に、ユーザー用コンフィグが無ければ初期コンフィグから作る', async () => {
  const user = path.join(tempDir(), '.vscode-quick-control', 'quick-control.jsonc');
  const { vscode } = makeFake({ configFile: user });
  const loader = loadWith(vscode);
  let r = await loader.ensureUserConfig(vscode.Uri.file(ROOT));
  assert.equal(r.created, true);
  assert.equal(fs.readFileSync(user, 'utf8'), fs.readFileSync(path.join(ROOT, 'defaults', 'quick-control.jsonc'), 'utf8'));
  fs.writeFileSync(user, '{ "items": [] }');
  r = await loader.ensureUserConfig(vscode.Uri.file(ROOT));
  assert.equal(r.created, false);
  assert.equal(fs.readFileSync(user, 'utf8'), '{ "items": [] }');
});

test('AI 用の説明の頭は、編集するファイルを1つ示し、フォルダ専用を勝手に作らないよう伝える', () => {
  const { vscode } = makeFake({ configFile: '' });
  const original = Module._load;
  Module._load = function (request, ...rest) { return request === 'vscode' ? vscode : original.call(this, request, ...rest); };
  let ext;
  try {
    for (const k of Object.keys(require.cache)) if (k.includes(`${path.sep}src${path.sep}`)) delete require.cache[k];
    ext = require('../src/extension');
  } finally {
    Module._load = original;
  }
  const header = ext.aiGuideHeader('/Users/someone/.vscode-quick-control/quick-control.jsonc');
  assert.match(header, /編集するファイル: \/Users\/someone\/\.vscode-quick-control\/quick-control\.jsonc/);
  assert.match(header, /もうあります/);
  assert.match(header, /\.vscode\/quick-control\.jsonc は、わたしが頼んだとき以外は作らないで/);
});
