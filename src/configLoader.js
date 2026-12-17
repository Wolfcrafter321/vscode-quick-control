'use strict';
// コンフィグファイルの場所を決めて読み込む（VS Code の API を使う部分）。
const vscode = require('vscode');
const os = require('node:os');
const path = require('node:path');
const { loadConfigText, mergeConfigs } = require('./config');

const FILE_NAME = 'quick-control.jsonc';
const DEFAULT_DIR = '.vscode-quick-control';

/** ユーザー用コンフィグの場所（設定 quickControl.configFile で変えられる） */
function userConfigUri() {
  const configured = String(vscode.workspace.getConfiguration('quickControl').get('configFile') || '').trim();
  const home = os.homedir();
  if (!configured) return vscode.Uri.file(path.join(home, DEFAULT_DIR, FILE_NAME));
  let p = configured.replace(/^\$\{userHome\}/, home).replace(/^~(?=$|[\\/])/, home);
  if (!path.isAbsolute(p)) p = path.join(home, p);
  return vscode.Uri.file(p);
}

/** ワークスペース用コンフィグ（信頼されたワークスペースのみ） */
function workspaceConfigEntries() {
  if (!vscode.workspace.isTrusted) return [];
  return (vscode.workspace.workspaceFolders || []).map(folder => ({
    folder,
    uri: vscode.Uri.joinPath(folder.uri, '.vscode', FILE_NAME)
  }));
}

async function readText(uri) {
  try {
    return new TextDecoder().decode(await vscode.workspace.fs.readFile(uri));
  } catch (e) {
    if (e && (e.code === 'FileNotFound' || e.code === 'ENOENT')) return null;
    throw e;
  }
}

/**
 * すべてのコンフィグを読み、合わせた結果を返す。
 * @param {vscode.Uri} extensionUri
 */
async function loadAll(extensionUri) {
  const results = [];
  const files = [];
  const userUri = userConfigUri();
  const readOne = async (uri, source, label) => {
    let text = null;
    try {
      text = await readText(uri);
    } catch (e) {
      results.push({ items: [], problems: [{ id: '(ファイル全体)', level: 'error', message: `読み込めませんでした: ${e.message || e}`, source }] });
      files.push({ label, path: uri.fsPath, exists: true, source });
      return true;
    }
    files.push({ label, path: uri.fsPath, exists: text !== null, source });
    if (text === null) return false;
    results.push(loadConfigText(text, source));
    return true;
  };

  const userExists = await readOne(userUri, 'user', 'ユーザー');
  let workspaceExists = false;
  for (const { folder, uri } of workspaceConfigEntries()) {
    if (await readOne(uri, `workspace:${folder.name}`, `ワークスペース（${folder.name}）`)) workspaceExists = true;
  }

  let usingExample = false;
  if (!userExists && !workspaceExists) {
    const exampleUri = vscode.Uri.joinPath(extensionUri, 'examples', FILE_NAME);
    const text = await readText(exampleUri);
    if (text !== null) {
      results.push(loadConfigText(text, 'example'));
      usingExample = true;
    }
  }

  const merged = mergeConfigs(results);
  return { ...merged, files, usingExample, untrusted: !vscode.workspace.isTrusted, userUri };
}

/** ユーザー用コンフィグを開く。無ければ例をもとに作る。 */
async function openUserConfig(extensionUri) {
  const uri = userConfigUri();
  if ((await readText(uri)) === null) {
    const example = await vscode.workspace.fs.readFile(vscode.Uri.joinPath(extensionUri, 'examples', FILE_NAME));
    await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(uri.fsPath)));
    await vscode.workspace.fs.writeFile(uri, example);
  }
  await vscode.window.showTextDocument(uri);
}

const WORKSPACE_TEMPLATE = `// このワークスペースだけで使う Quick Control の項目です。
// ユーザー用コンフィグと同じ書き方です。同じ "id" を書くとユーザー用の項目を上書きし、
// "enabled": false を書くとその項目をこのワークスペースでは隠します。
// 書き方: https://github.com/Wolfcrafter321/vscode-quick-control/blob/main/docs/AI_GUIDE.md
{
  "items": [
  ]
}
`;

/** ワークスペース用コンフィグを開く。無ければ空のひな形を作る。 */
async function openWorkspaceConfig() {
  if (!vscode.workspace.isTrusted) {
    vscode.window.showWarningMessage('このワークスペースは信頼されていないため、ワークスペース用コンフィグは使えません。');
    return;
  }
  const entries = workspaceConfigEntries();
  if (!entries.length) {
    vscode.window.showInformationMessage('フォルダを開いてから使ってください。');
    return;
  }
  let entry = entries[0];
  if (entries.length > 1) {
    const pick = await vscode.window.showQuickPick(entries.map(e => ({ label: e.folder.name, entry: e })), { placeHolder: 'どのフォルダのコンフィグを開きますか' });
    if (!pick) return;
    entry = pick.entry;
  }
  if ((await readText(entry.uri)) === null) {
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(entry.folder.uri, '.vscode'));
    await vscode.workspace.fs.writeFile(entry.uri, new TextEncoder().encode(WORKSPACE_TEMPLATE));
  }
  await vscode.window.showTextDocument(entry.uri);
}

module.exports = { FILE_NAME, userConfigUri, workspaceConfigEntries, loadAll, openUserConfig, openWorkspaceConfig, readText };
