'use strict';
// コンフィグファイルの場所を決めて読み込む（VS Code の API を使う部分）。
const vscode = require('vscode');
const os = require('node:os');
const path = require('node:path');
const { loadConfigText, mergeConfigs } = require('./config');

const FILE_NAME = 'quick-control.jsonc';
const DEFAULT_DIR = '.vscode-quick-control';

/** 拡張に同梱した初期コンフィグ */
const defaultConfigUri = extensionUri => vscode.Uri.joinPath(extensionUri, 'defaults', FILE_NAME);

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
  for (const { folder, uri } of workspaceConfigEntries()) {
    await readOne(uri, `workspace:${folder.name}`, `ワークスペース（${folder.name}）`);
  }

  // ユーザー用コンフィグが無いときは初期コンフィグを土台にする。
  // ワークスペース用コンフィグはその上に重ねる（空のワークスペース用だけで画面が空にならないように）。
  let usingExample = false;
  if (!userExists) {
    const text = await readText(defaultConfigUri(extensionUri));
    if (text !== null) {
      results.unshift(loadConfigText(text, 'default'));
      usingExample = true;
    }
  }

  const merged = mergeConfigs(results);
  return { ...merged, files, usingExample, untrusted: !vscode.workspace.isTrusted, userUri };
}

async function writeDefault(extensionUri, uri) {
  const text = await vscode.workspace.fs.readFile(defaultConfigUri(extensionUri));
  await vscode.workspace.fs.createDirectory(vscode.Uri.file(path.dirname(uri.fsPath)));
  await vscode.workspace.fs.writeFile(uri, text);
}

/**
 * ユーザー用コンフィグが無ければ初期コンフィグから作る。
 * @returns {Promise<{uri: vscode.Uri, created: boolean}>}
 */
async function ensureUserConfig(extensionUri) {
  const uri = userConfigUri();
  if ((await readText(uri)) !== null) return { uri, created: false };
  await writeDefault(extensionUri, uri);
  return { uri, created: true };
}

/** ユーザー用コンフィグを開く。無ければ初期コンフィグから作る。 */
async function openUserConfig(extensionUri) {
  const { uri } = await ensureUserConfig(extensionUri);
  await vscode.window.showTextDocument(uri);
}

/** バックアップのファイル名。例: quick-control.backup-20261217-072800.jsonc */
function backupName(fileName = FILE_NAME, date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`;
  const ext = path.extname(fileName) || '.jsonc';
  return `${path.basename(fileName, ext)}.backup-${stamp}${ext}`;
}

/**
 * ユーザー用コンフィグを初期状態に戻す。今のファイルは同じフォルダにバックアップとして残す。
 * @returns {Promise<string|null|undefined>} バックアップの場所（元のファイルが無かったときは null、やめたときは undefined）
 */
async function resetUserConfig(extensionUri) {
  const uri = userConfigUri();
  const current = await readText(uri);
  let backup = null;
  if (current !== null) {
    const name = backupName(path.basename(uri.fsPath));
    const ok = await vscode.window.showWarningMessage(
      '今のコンフィグをバックアップに残して、初期のコンフィグに置き換えますか？',
      { modal: true, detail: `バックアップ先: ${path.join(path.dirname(uri.fsPath), name)}` },
      '置き換える');
    if (ok !== '置き換える') return undefined;
    const backupUri = vscode.Uri.file(path.join(path.dirname(uri.fsPath), name));
    await vscode.workspace.fs.copy(uri, backupUri, { overwrite: false });
    backup = backupUri.fsPath;
  }
  await writeDefault(extensionUri, uri);
  await vscode.window.showTextDocument(uri);
  return backup;
}

/**
 * OS のファイル画面（Finder／エクスプローラーなど）で見せるもの。
 * フォルダそのものを渡すと、Mac では親フォルダ（ホーム）が開き、隠しフォルダ .vscode-quick-control が見えない。
 * そこで中のファイルを選んだ状態で開く: コンフィグ → いちばん新しいバックアップ → フォルダ の順。
 * @returns {Promise<vscode.Uri|null>} フォルダが無ければ null
 */
async function revealTarget() {
  const uri = userConfigUri();
  const dir = vscode.Uri.file(path.dirname(uri.fsPath));
  let entries;
  try {
    entries = await vscode.workspace.fs.readDirectory(dir);
  } catch {
    return null;
  }
  const names = entries.filter(([, type]) => type === vscode.FileType.File).map(([name]) => name);
  if (names.includes(path.basename(uri.fsPath))) return uri;
  const ext = path.extname(uri.fsPath) || '.jsonc';
  const prefix = `${path.basename(uri.fsPath, ext)}.backup-`;
  const backups = names.filter(n => n.startsWith(prefix) && n.endsWith(ext)).sort();
  if (backups.length) return vscode.Uri.file(path.join(dir.fsPath, backups[backups.length - 1]));
  return dir;
}

/** コンフィグとバックアップのフォルダを OS のファイル画面で開く */
async function openBackupFolder() {
  const target = await revealTarget();
  if (!target) {
    vscode.window.showInformationMessage('まだフォルダがありません。「コンフィグを開く」か「コンフィグを初期状態に戻す」で作られます。');
    return false;
  }
  const dir = target.fsPath === path.dirname(userConfigUri().fsPath) ? target.fsPath : path.dirname(target.fsPath);
  try {
    await vscode.commands.executeCommand('revealFileInOS', target);
    return true;
  } catch {
    // リモート接続中や Web 版など、ファイル画面を開けない環境では場所を伝える
    const copy = await vscode.window.showInformationMessage(`ファイル画面を開けませんでした。フォルダの場所: ${dir}`, '場所をコピー');
    if (copy === '場所をコピー') await vscode.env.clipboard.writeText(dir);
    return false;
  }
}

const WORKSPACE_TEMPLATE = `// このフォルダだけで使う Quick Control の項目です（ふだん使うのはユーザー用コンフィグ）。
// ユーザー用コンフィグと同じ書き方です。同じ "id" を書くとユーザー用の項目を上書きし、
// "enabled": false を書くとその項目をこのワークスペースでは隠します。
// 書き方: https://github.com/Wolfcrafter321/vscode-quick-control/blob/main/docs/AI_GUIDE.md
{
  "items": [
  ]
}
`;

/**
 * このフォルダ専用のコンフィグ（.vscode/quick-control.jsonc）を開く。
 * 無いときは、場所を見せて確かめてから空のひな形を作る（ユーザー用と取り違えて作らないように）。
 * @param {vscode.Uri} [extensionUri] 「ユーザー用を開く」を選んだときに使う
 */
async function openWorkspaceConfig(extensionUri) {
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
    const create = 'このフォルダ用に作る';
    const openUser = 'ユーザー用コンフィグを開く';
    const answer = await vscode.window.showInformationMessage(
      `「${entry.folder.name}」専用のコンフィグはまだありません。作りますか？`,
      {
        modal: true,
        detail: `作る場所: ${entry.uri.fsPath}\n\nふだん項目を足し引きするのはユーザー用コンフィグ（${userConfigUri().fsPath}）です。フォルダ専用のコンフィグは、このフォルダを開いたときだけ項目を足したり隠したりしたいときに使います。`
      },
      create, openUser);
    if (answer === openUser && extensionUri) {
      await openUserConfig(extensionUri);
      return 'user';
    }
    if (answer !== create) return undefined;
    await vscode.workspace.fs.createDirectory(vscode.Uri.joinPath(entry.folder.uri, '.vscode'));
    await vscode.workspace.fs.writeFile(entry.uri, new TextEncoder().encode(WORKSPACE_TEMPLATE));
  }
  await vscode.window.showTextDocument(entry.uri);
  return 'workspace';
}

module.exports = { FILE_NAME, backupName, revealTarget, resetUserConfig, openBackupFolder, userConfigUri, workspaceConfigEntries, loadAll, ensureUserConfig, openUserConfig, openWorkspaceConfig, readText };
